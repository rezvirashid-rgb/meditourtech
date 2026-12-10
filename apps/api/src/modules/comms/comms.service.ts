import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { can, followUpOpenUntil, isFollowUpOpen } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import { RealtimeGateway } from '../../core/realtime.gateway';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';
import { CasesService } from '../tourism/cases.service';
import { AgentsService } from '../ai/agents.service';

const TicketDraft = z.object({ reply: z.string(), routeToHuman: z.boolean() });
const LOW_RISK_TICKET_CATEGORIES = ['account', 'how_to', 'appointment_status'];

/** Multi-party messaging, notifications inbox and support tickets. */
@Injectable()
export class CommsService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private notifications: NotificationsService,
    private realtime: RealtimeGateway,
    private cases: CasesService,
    private agents: AgentsService,
  ) {}

  // ───────── threads ─────────

  /** Case thread: patient, case manager, agent and the selected (or quoting) hospitals' coordinators. */
  async caseThread(user: AuthUser, caseId: string) {
    const { c, access } = await this.cases.load(user, caseId);
    let t = await this.prisma.thread.findFirst({ where: { subjectType: 'case', subjectId: c.id } });
    if (!t) t = await this.prisma.thread.create({ data: { subjectType: 'case', subjectId: c.id, title: `Case ${c.reference}: ${c.title}` } });
    const patient = await this.prisma.patientProfile.findUniqueOrThrow({ where: { id: c.patientId } });
    const hospitalOrgIds = (
      await this.prisma.quotation.findMany({ where: { caseId: c.id, ...(c.selectedQuotationId ? { id: c.selectedQuotationId } : { status: { in: ['requested', 'submitted'] } }) }, include: { hospital: { select: { orgId: true } } } })
    ).map((q) => q.hospital.orgId);
    const hospitalUsers = hospitalOrgIds.length ? (await this.prisma.membership.findMany({ where: { orgId: { in: hospitalOrgIds } }, select: { userId: true } })).map((m) => m.userId) : [];
    const ids = [patient.userId, c.caseManagerId, c.agentUserId, ...hospitalUsers, access === 'staff' ? user.id : null].filter((x): x is string => !!x);
    for (const userId of new Set(ids)) await this.prisma.threadParticipant.upsert({ where: { threadId_userId: { threadId: t.id, userId } }, update: {}, create: { threadId: t.id, userId } });
    return this.thread(user, t.id);
  }

  async directThread(user: AuthUser, otherUserId: string, title?: string) {
    if (otherUserId === user.id) throw new BadRequestException('Cannot message yourself');
    orThrow(await this.prisma.user.findUnique({ where: { id: otherUserId } }), 'User');
    const t = await this.prisma.thread.create({ data: { subjectType: 'direct', title: title ?? 'Conversation', participants: { create: [{ userId: user.id }, { userId: otherUserId }] } } });
    return this.thread(user, t.id);
  }

  private async assertParticipant(user: AuthUser, threadId: string) {
    const p = await this.prisma.threadParticipant.findUnique({ where: { threadId_userId: { threadId, userId: user.id } } });
    if (!p && !can(user.roles, 'support.tickets.manage')) throw new ForbiddenException('Not a participant');
    return p;
  }

  async threads(user: AuthUser) {
    const rows = await this.prisma.thread.findMany({
      where: { participants: { some: { userId: user.id } } },
      include: { participants: { include: { user: { select: { id: true, fullName: true } } } }, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(
      rows.map(async (t) => {
        const me = t.participants.find((p) => p.userId === user.id);
        const unread = await this.prisma.message.count({ where: { threadId: t.id, senderId: { not: user.id }, createdAt: { gt: me?.lastReadAt ?? new Date(0) } } });
        return { id: t.id, title: t.title, subjectType: t.subjectType, subjectId: t.subjectId, participants: t.participants.map((p) => p.user), lastMessage: t.messages[0] ?? null, unread };
      }),
    );
  }

  async thread(user: AuthUser, id: string) {
    await this.assertParticipant(user, id);
    const t = orThrow(
      await this.prisma.thread.findUnique({
        where: { id },
        include: { participants: { include: { user: { select: { id: true, fullName: true, roles: true } } } }, messages: { orderBy: { createdAt: 'asc' }, take: 500, include: { sender: { select: { id: true, fullName: true } } } } },
      }),
      'Thread',
    );
    await this.prisma.threadParticipant.updateMany({ where: { threadId: id, userId: user.id }, data: { lastReadAt: new Date() } });
    return t;
  }

  async post(user: AuthUser, threadId: string, body: string) {
    await this.assertParticipant(user, threadId);
    await this.assertFollowUpWindow(user, threadId);
    const msg = await this.prisma.$transaction(async (tx) => {
      const m = await tx.message.create({ data: { threadId, senderId: user.id, body }, include: { sender: { select: { id: true, fullName: true } } } });
      await this.events.emit('message.posted', { threadId, messageId: m.id, senderId: user.id }, tx);
      return m;
    });
    const parts = await this.prisma.threadParticipant.findMany({ where: { threadId, userId: { not: user.id } }, select: { userId: true } });
    const thread = await this.prisma.thread.findUniqueOrThrow({ where: { id: threadId } });
    for (const p of parts) this.realtime.toUser(p.userId, 'message', msg);
    await this.notifications.notifyMany(parts.map((p) => p.userId), { type: 'message', title: `${user.fullName} · ${thread.title}`, body: body.slice(0, 140), link: `/app/messages/${threadId}` });
    return msg;
  }

  /** Appointment follow-up threads: the patient can write until completedAt + the doctor's window; the doctor can always reply. */
  private async assertFollowUpWindow(user: AuthUser, threadId: string) {
    const t = await this.prisma.thread.findUnique({ where: { id: threadId } });
    if (t?.subjectType !== 'appointment' || !t.subjectId) return;
    const a = await this.prisma.appointment.findUnique({ where: { id: t.subjectId }, include: { doctor: true } });
    if (!a || a.doctor.userId === user.id) return;
    if (!isFollowUpOpen(a.completedAt, a.doctor.followUpWindowDays)) {
      const until = followUpOpenUntil(a.completedAt, a.doctor.followUpWindowDays);
      throw new BadRequestException(`The follow-up window for this visit ${until ? `closed on ${until.toISOString().slice(0, 10)}` : 'is not open'}. Please book a follow-up visit.`);
    }
  }

  // ───────── notifications ─────────

  notificationsFor(user: AuthUser, unreadOnly: boolean) {
    return this.prisma.notification.findMany({ where: { userId: user.id, ...(unreadOnly ? { readAt: null } : {}) }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  async markRead(user: AuthUser, id?: string) {
    const r = await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
    return { updated: r.count };
  }

  /** Simulated SMS / email / WhatsApp inbox — dev & demo only, never in production. */
  devOutbox(to?: string) {
    if (process.env.NODE_ENV === 'production') throw new ForbiddenException();
    return this.prisma.devOutbox.findMany({ where: to ? { to } : {}, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  // ───────── support ─────────

  async createTicket(user: AuthUser, input: { subject: string; category: string; body: string; priority?: string }) {
    const t = await this.prisma.$transaction(async (tx) => {
      const thread = await tx.thread.create({ data: { subjectType: 'ticket', title: `Ticket: ${input.subject}`, participants: { create: [{ userId: user.id }] }, messages: { create: { senderId: user.id, body: input.body } } } });
      const ticket = await tx.supportTicket.create({ data: { requesterId: user.id, subject: input.subject, category: input.category, priority: input.priority ?? 'normal', threadId: thread.id } });
      await tx.thread.update({ where: { id: thread.id }, data: { subjectId: ticket.id } });
      await this.events.emit('ticket.created', { ticketId: ticket.id, category: input.category }, tx);
      return ticket;
    });
    // Support Agent drafts a reply for a human; nothing is sent automatically unless low-risk.
    const draft = await this.agents
      .runStructured(
        'support_agent',
        { trigger: 'event', triggerRef: t.id, actorUserId: user.id, subjectType: 'SupportTicket', subjectId: t.id, inputSummary: input.category },
        {
          content: [{ type: 'text', text: `Ticket category: ${input.category}\nSubject: ${input.subject}\nMessage: ${input.body.slice(0, 3000)}` }],
          schema: TicketDraft,
          simulate: () => ({ reply: `[SIMULATED AI] Thank you for contacting ReVibe Care support about "${input.subject}". A team member will review this and reply shortly.`, routeToHuman: !LOW_RISK_TICKET_CATEGORIES.includes(input.category) }),
        },
      )
      .catch(() => null);
    if (draft) await this.prisma.supportTicket.update({ where: { id: t.id }, data: { aiDraft: draft.output.reply } });
    return this.prisma.supportTicket.findUniqueOrThrow({ where: { id: t.id } });
  }

  tickets(user: AuthUser, status?: string) {
    const staff = can(user.roles, 'support.tickets.manage');
    return this.prisma.supportTicket.findMany({ where: { ...(staff ? {} : { requesterId: user.id }), ...(status ? { status } : {}) }, include: { requester: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  async updateTicket(user: AuthUser, id: string, patch: { status?: string; assigneeId?: string; priority?: string }) {
    const t = orThrow(await this.prisma.supportTicket.findUnique({ where: { id } }), 'Ticket');
    const out = await this.prisma.supportTicket.update({ where: { id }, data: patch });
    if (patch.assigneeId && t.threadId) await this.prisma.threadParticipant.upsert({ where: { threadId_userId: { threadId: t.threadId, userId: patch.assigneeId } }, update: {}, create: { threadId: t.threadId, userId: patch.assigneeId } });
    if (patch.status && patch.status !== t.status) await this.notifications.notify(t.requesterId, { type: 'ticket', title: `Ticket ${patch.status}`, body: t.subject, link: `/app/support/${id}` });
    return out;
  }
}
