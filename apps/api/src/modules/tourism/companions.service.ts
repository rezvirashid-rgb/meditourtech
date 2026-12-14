import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { stageForStatus, type CaseStatusT } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { CryptoService } from '../../core/crypto.service';
import { AuditService } from '../../core/audit.service';
import { NotificationsService } from '../../core/notifications.service';
import { StorageService } from '../../core/storage.service';
import type { AuthUser } from '../../core/auth.decorators';
import { CasesService } from './cases.service';

export const COMPANION_TASKS = ['passport', 'visa', 'flight', 'stay', 'emergency_contact'] as const;
const INVITE_DAYS = 7;

/**
 * Everything an invited companion may do lives here and nowhere else.
 * They never go through CasesService.access(): status changes and case chat accept any access type.
 * A companion sees the stage, the hospital, dates and travel list; costs and documents only when the patient allows it;
 * never notes, chat, the case title, or other records.
 */
@Injectable()
export class CompanionsService {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private audit: AuditService,
    private notifications: NotificationsService,
    private storage: StorageService,
    private cases: CasesService,
  ) {}

  // ── patient side ──
  async invite(user: AuthUser, caseId: string, input: { name: string; relation: string; canSeeCosts?: boolean; canSeeDocuments?: boolean }) {
    const { c } = await this.cases.load(user, caseId, ['owner']);
    const active = await this.prisma.caseCompanion.count({ where: { caseId: c.id, status: { not: 'revoked' } } });
    if (active >= 5) throw new BadRequestException('You can invite up to 5 people on one case');
    const token = randomBytes(32).toString('base64url');
    const row = await this.prisma.caseCompanion.create({
      data: {
        caseId: c.id,
        name: input.name,
        relation: input.relation,
        canSeeCosts: !!input.canSeeCosts,
        canSeeDocuments: !!input.canSeeDocuments,
        invitedById: user.id,
        tokenHash: this.crypto.sha256(token),
        tokenExpiresAt: new Date(Date.now() + INVITE_DAYS * 86400_000),
      },
    });
    await this.audit.log(user.id, 'companion.invite', 'CaseCompanion', row.id);
    // the token is shown once; only its hash is stored
    return { ...this.publicRow(row), token, expiresInDays: INVITE_DAYS };
  }

  async list(user: AuthUser, caseId: string) {
    const { c } = await this.cases.load(user, caseId, ['owner']);
    const rows = await this.prisma.caseCompanion.findMany({ where: { caseId: c.id, status: { not: 'revoked' } }, orderBy: { createdAt: 'asc' } });
    return rows.map((r) => this.publicRow(r));
  }

  async update(user: AuthUser, caseId: string, companionId: string, patch: { canSeeCosts?: boolean; canSeeDocuments?: boolean }) {
    const { c } = await this.cases.load(user, caseId, ['owner']);
    const row = await this.prisma.caseCompanion.findFirst({ where: { id: companionId, caseId: c.id, status: { not: 'revoked' } } });
    if (!row) throw new NotFoundException('Companion not found');
    const u = await this.prisma.caseCompanion.update({ where: { id: row.id }, data: patch });
    await this.audit.log(user.id, 'companion.permissions', 'CaseCompanion', row.id, patch);
    return this.publicRow(u);
  }

  async revoke(user: AuthUser, caseId: string, companionId: string) {
    const { c } = await this.cases.load(user, caseId, ['owner']);
    const row = await this.prisma.caseCompanion.findFirst({ where: { id: companionId, caseId: c.id } });
    if (!row) throw new NotFoundException('Companion not found');
    await this.prisma.caseCompanion.update({ where: { id: row.id }, data: { status: 'revoked', revokedAt: new Date(), tokenHash: null, tokenExpiresAt: null } });
    await this.audit.log(user.id, 'companion.revoke', 'CaseCompanion', row.id);
    return { ok: true };
  }

  // ── companion side ──
  async accept(user: AuthUser, token: string) {
    const row = await this.prisma.caseCompanion.findUnique({ where: { tokenHash: this.crypto.sha256(token) }, include: { case: { include: { patient: { select: { userId: true } } } } } });
    if (!row || row.status !== 'invited' || !row.tokenExpiresAt || row.tokenExpiresAt < new Date()) throw new BadRequestException('This invitation is not valid any more. Ask for a new link.');
    if (row.case.patient.userId === user.id) throw new BadRequestException('This is your own invitation');
    // single use: the update only matches while the token is still unused
    const res = await this.prisma.caseCompanion.updateMany({
      where: { id: row.id, status: 'invited', tokenHash: row.tokenHash },
      data: { status: 'active', userId: user.id, acceptedAt: new Date(), tokenHash: null, tokenExpiresAt: null },
    });
    if (res.count !== 1) throw new BadRequestException('This invitation is not valid any more. Ask for a new link.');
    await this.prisma.companionTask.createMany({ data: COMPANION_TASKS.map((type) => ({ companionId: row.id, type })), skipDuplicates: true });
    await this.audit.log(user.id, 'companion.accept', 'CaseCompanion', row.id);
    if (row.case.patient.userId) {
      await this.notifications.notify(row.case.patient.userId, { type: 'companion_joined', title: `${row.name} joined your journey`, body: 'They can now follow your progress.', link: `/app/cases/${row.caseId}` });
    }
    return { id: row.id };
  }

  async mine(user: AuthUser) {
    const rows = await this.prisma.caseCompanion.findMany({ where: { userId: user.id, status: 'active' }, include: { case: { include: { patient: { include: { user: { select: { fullName: true } } } } } } } });
    return Promise.all(rows.map(async (r) => ({ id: r.id, patientFirstName: r.case.patient.user.fullName.split(' ')[0], relation: r.relation, ...(await this.position(r.case)) })));
  }

  private async own(user: AuthUser, companionId: string) {
    const row = await this.prisma.caseCompanion.findUnique({ where: { id: companionId } });
    if (!row || row.userId !== user.id || row.status !== 'active') throw new ForbiddenException('No access');
    return row;
  }

  private async position(c: { id: string; status: string }) {
    let before: CaseStatusT | null = null;
    if (c.status === 'on_hold') {
      const ev = await this.prisma.caseEvent.findFirst({ where: { caseId: c.id, type: 'status_changed' }, orderBy: { createdAt: 'desc' } });
      before = ((ev?.data as { from?: string } | null)?.from as CaseStatusT | undefined) ?? null;
    }
    const p = stageForStatus(c.status as CaseStatusT, before);
    return { stage: p.stage, stageIndex: p.index, paused: p.paused };
  }

  async view(user: AuthUser, companionId: string) {
    const row = await this.own(user, companionId);
    const c = await this.prisma.medicalTourismCase.findUniqueOrThrow({
      where: { id: row.caseId },
      include: { patient: { include: { user: { select: { fullName: true } } } }, booking: { include: { travelItems: true } }, documents: true },
    });
    const quote = c.selectedQuotationId ? await this.prisma.quotation.findUnique({ where: { id: c.selectedQuotationId }, include: { hospital: { select: { city: true, country: true, org: { select: { name: true } } } } } }) : null;
    const tasks = await this.prisma.companionTask.findMany({ where: { companionId: row.id }, orderBy: { type: 'asc' } });
    const docs = row.canSeeDocuments ? await this.prisma.medicalRecord.findMany({ where: { id: { in: c.documents.map((d) => d.recordId) } }, select: { id: true, title: true, type: true } }) : [];
    return {
      id: row.id,
      relation: row.relation,
      patientFirstName: c.patient.user.fullName.split(' ')[0],
      ...(await this.position(c)),
      hospital: quote ? { name: quote.hospital.org.name, city: quote.hospital.city, country: quote.hospital.country } : null,
      admissionDate: c.booking?.admissionDate ?? null,
      // only the kind, state and date of each travel item: free-text details can hold medical notes
      travel: (c.booking?.travelItems ?? []).map((t) => ({ id: t.id, type: t.type, status: t.status, dueDate: t.dueDate })),
      costs: row.canSeeCosts && c.booking ? { totalMinor: c.booking.totalMinor, currency: c.booking.currency } : null,
      documents: docs,
      permissions: { canSeeCosts: row.canSeeCosts, canSeeDocuments: row.canSeeDocuments },
      tasks: tasks.map((t) => ({ type: t.type, status: t.status, dueDate: t.dueDate })),
    };
  }

  async setTask(user: AuthUser, companionId: string, type: string, status: string) {
    const row = await this.own(user, companionId);
    if (!(COMPANION_TASKS as readonly string[]).includes(type)) throw new BadRequestException('Unknown task');
    return this.prisma.companionTask.upsert({ where: { companionId_type: { companionId: row.id, type } }, update: { status }, create: { companionId: row.id, type, status } });
  }

  async downloadDocument(user: AuthUser, companionId: string, recordId: string) {
    const row = await this.own(user, companionId);
    if (!row.canSeeDocuments) throw new ForbiddenException('The patient has not shared documents with you');
    const attached = await this.prisma.caseDocument.findFirst({ where: { caseId: row.caseId, recordId } });
    const c = await this.prisma.medicalTourismCase.findUniqueOrThrow({ where: { id: row.caseId }, select: { patientId: true } });
    const rec = attached ? await this.prisma.medicalRecord.findUnique({ where: { id: recordId }, include: { file: true } }) : null;
    await this.prisma.accessLog.create({ data: { actorId: user.id, actorType: 'companion', patientId: c.patientId, resource: `record:${recordId}`, decision: rec?.file ? 'allow' : 'deny', reason: 'companion with patient permission' } });
    if (!rec?.file) throw new NotFoundException('Document not found');
    return { buffer: await this.storage.read(rec.file.storageKey), mimeType: rec.file.mimeType, fileName: rec.file.fileName };
  }

  /** Neutral message only: the normal case text can contain medical notes. */
  async notifyCompanions(caseId: string) {
    const rows = await this.prisma.caseCompanion.findMany({ where: { caseId, status: 'active', userId: { not: null } } });
    await this.notifications.notifyMany(rows.map((r) => r.userId as string), { type: 'companion_update', title: 'There is an update on the journey', body: 'Open the app to see the next step.', link: '/app/companion' });
  }

  private publicRow(r: { id: string; name: string; relation: string; status: string; canSeeCosts: boolean; canSeeDocuments: boolean; tokenExpiresAt: Date | null; acceptedAt: Date | null; createdAt: Date }) {
    return { id: r.id, name: r.name, relation: r.relation, status: r.status, canSeeCosts: r.canSeeCosts, canSeeDocuments: r.canSeeDocuments, inviteExpiresAt: r.tokenExpiresAt, acceptedAt: r.acceptedAt, createdAt: r.createdAt };
  }
}
