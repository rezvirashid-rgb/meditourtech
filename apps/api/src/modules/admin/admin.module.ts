import { BadRequestException, Body, Controller, Get, Injectable, Module, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ROLES, STAFF_ROLES } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { AuditService } from '../../core/audit.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import { CurrentUser, Public, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { orThrow } from '../../core/util';

const day = 86400_000;

@Injectable()
class AdminService {
  constructor(private prisma: PrismaService, private audit: AuditService, private events: EventsService, private notifications: NotificationsService) {}

  async verificationQueue() {
    const [orgs, doctors] = await Promise.all([
      this.prisma.organization.findMany({ where: { verificationStatus: 'pending' }, include: { memberships: { include: { user: { select: { fullName: true, email: true, phone: true } } } } }, orderBy: { createdAt: 'asc' } }),
      this.prisma.doctor.findMany({ where: { verificationStatus: 'pending' }, include: { user: { select: { fullName: true, email: true, phone: true } } }, orderBy: { createdAt: 'asc' } }),
    ]);
    return { orgs, doctors };
  }

  async decide(user: AuthUser, kind: 'org' | 'doctor', id: string, decision: 'verified' | 'rejected' | 'suspended', note?: string) {
    let notifyIds: string[] = [];
    if (kind === 'org') {
      const o = await this.prisma.organization.update({ where: { id }, data: { verificationStatus: decision, verificationNotes: note }, include: { memberships: true } });
      notifyIds = o.memberships.map((m) => m.userId);
      if (decision === 'verified') await this.prisma.user.updateMany({ where: { id: { in: notifyIds }, status: 'pending' }, data: { status: 'active' } });
    } else {
      // BMDC registration must be checked by a verification officer before a doctor is listed.
      const d = orThrow(await this.prisma.doctor.findUnique({ where: { id } }), 'Doctor');
      if (decision === 'verified' && !d.bmdcNumber) throw new BadRequestException('BMDC registration number is required before verification');
      await this.prisma.doctor.update({ where: { id }, data: { verificationStatus: decision } });
      if (decision === 'verified') await this.prisma.user.update({ where: { id: d.userId }, data: { status: 'active' } });
      notifyIds = [d.userId];
    }
    await this.events.emit('verification.decided', { kind, id, decision });
    await this.audit.log(user.id, `verification.${decision}`, kind === 'org' ? 'Organization' : 'Doctor', id, { note });
    await this.notifications.notifyMany(notifyIds, { type: 'verification', title: `Verification ${decision}`, body: note ?? 'Your account verification has been reviewed.', channels: ['in_app', 'email'] });
    return { id, decision };
  }

  users(q: { q?: string; role?: string; status?: string }) {
    return this.prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(q.role ? { roles: { has: q.role } } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.q ? { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }] } : {}),
      },
      select: { id: true, fullName: true, email: true, phone: true, roles: true, status: true, mfaEnabled: true, lastLoginAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async updateUser(actor: AuthUser, id: string, patch: { status?: string; roles?: string[] }) {
    if (id === actor.id && patch.status && patch.status !== 'active') throw new BadRequestException('You cannot suspend yourself');
    if (patch.roles?.some((r) => (STAFF_ROLES as string[]).includes(r)) && !actor.roles.includes('super_admin')) throw new BadRequestException('Only super admins grant staff roles');
    const u = await this.prisma.user.update({ where: { id }, data: patch, select: { id: true, status: true, roles: true } });
    if (patch.status === 'suspended') await this.prisma.session.deleteMany({ where: { userId: id } });
    await this.audit.log(actor.id, 'user.updated', 'User', id, patch);
    return u;
  }

  auditLogs(q: { entity?: string; actorId?: string; action?: string }) {
    return this.prisma.auditLog.findMany({
      where: { ...(q.entity ? { entity: q.entity } : {}), ...(q.actorId ? { actorId: q.actorId } : {}), ...(q.action ? { action: { startsWith: q.action } } : {}) },
      include: { actor: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
  }

  accessLogs(q: { patientId?: string; decision?: string }) {
    return this.prisma.accessLog.findMany({
      where: { ...(q.patientId ? { patientId: q.patientId } : {}), ...(q.decision ? { decision: q.decision } : {}) },
      include: { actor: { select: { fullName: true, roles: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
  }

  /** Aggregated, de-identified KPIs for the admin dashboard. */
  async overview() {
    const since = new Date(Date.now() - 30 * day);
    const [users, appts, cases, payments, revenue, commissions, leads, agentRuns, pendingApprovals, pendingVerif, openTickets, deniedAccess] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.appointment.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.medicalTourismCase.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.payment.aggregate({ where: { status: { in: ['succeeded', 'partially_refunded'] }, createdAt: { gte: since } }, _sum: { amountMinor: true, refundedMinor: true }, _count: { _all: true } }),
      this.prisma.journalLine.aggregate({ where: { account: { code: 'platform:revenue' } }, _sum: { creditMinor: true, debitMinor: true } }),
      this.prisma.commission.groupBy({ by: ['status'], _sum: { amountMinor: true } }),
      this.prisma.lead.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.agentRun.groupBy({ by: ['agentKey'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.agentApproval.count({ where: { status: 'pending' } }),
      Promise.all([this.prisma.organization.count({ where: { verificationStatus: 'pending' } }), this.prisma.doctor.count({ where: { verificationStatus: 'pending' } })]),
      this.prisma.supportTicket.count({ where: { status: { in: ['open', 'pending'] } } }),
      this.prisma.accessLog.count({ where: { decision: 'deny', createdAt: { gte: since } } }),
    ]);
    const daily = await this.prisma.$queryRaw<{ d: Date; n: bigint; amount: bigint }[]>`
      SELECT date_trunc('day', "createdAt") AS d, COUNT(*) AS n, COALESCE(SUM("amountMinor" - "refundedMinor"),0) AS amount
      FROM "Payment" WHERE status IN ('succeeded','partially_refunded','refunded') AND "createdAt" >= ${since} GROUP BY 1 ORDER BY 1`;
    const roleRows = await this.prisma.$queryRaw<{ role: string; n: bigint }[]>`
      SELECT r AS role, COUNT(*) AS n FROM "User", unnest(roles) AS r WHERE "deletedAt" IS NULL GROUP BY 1`;
    const toMap = <T extends { _count: { _all: number } }>(rows: T[], key: keyof T) => Object.fromEntries(rows.map((r) => [r[key] as string, r._count._all]));
    return {
      windowDays: 30,
      users,
      usersByRole: Object.fromEntries(roleRows.map((r) => [r.role, Number(r.n)])),
      appointmentsByStatus: toMap(appts, 'status'),
      casesByStatus: toMap(cases, 'status'),
      payments: { count: payments._count._all, grossMinor: payments._sum.amountMinor ?? 0, refundedMinor: payments._sum.refundedMinor ?? 0 },
      platformRevenueMinor: (revenue._sum.creditMinor ?? 0) - (revenue._sum.debitMinor ?? 0),
      commissionsByStatusMinor: Object.fromEntries(commissions.map((c) => [c.status, c._sum.amountMinor ?? 0])),
      leadsByStatus: toMap(leads, 'status'),
      agentRunsByAgent: toMap(agentRuns, 'agentKey'),
      queues: { aiApprovals: pendingApprovals, verifications: pendingVerif[0] + pendingVerif[1], openTickets, deniedAccess30d: deniedAccess },
      dailyPayments: daily.map((r) => ({ date: r.d.toISOString().slice(0, 10), count: Number(r.n), amountMinor: Number(r.amount) })),
    };
  }

  cmsList(includeDrafts: boolean) {
    return this.prisma.cmsPage.findMany({ where: includeDrafts ? {} : { published: true }, orderBy: { slug: 'asc' } });
  }

  async cmsGet(slug: string) {
    return orThrow(await this.prisma.cmsPage.findFirst({ where: { slug, published: true } }), 'Page');
  }

  async cmsSave(user: AuthUser, slug: string, input: { title: string; body: string; published: boolean }) {
    const p = await this.prisma.cmsPage.upsert({ where: { slug }, update: input, create: { slug, ...input } });
    await this.audit.log(user.id, 'cms.saved', 'CmsPage', slug, { published: input.published });
    return p;
  }
}

const Decide = z.object({ kind: z.enum(['org', 'doctor']), decision: z.enum(['verified', 'rejected', 'suspended']), note: z.string().max(1000).optional() });
const UserPatch = z.object({ status: z.enum(['active', 'suspended', 'pending']).optional(), roles: z.array(z.enum(ROLES)).min(1).optional() });
const Cms = z.object({ title: z.string().min(2), body: z.string().min(1), published: z.boolean().default(false) });

@ApiTags('admin')
@ApiBearerAuth()
@Controller()
class AdminController {
  constructor(private svc: AdminService) {}

  @RequirePerms('verifications.process')
  @Get('admin/verifications')
  queue() {
    return this.svc.verificationQueue();
  }

  @RequirePerms('verifications.process')
  @Post('admin/verifications/:id')
  decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(Decide)) b: z.infer<typeof Decide>) {
    return this.svc.decide(u, b.kind, id, b.decision, b.note);
  }

  @RequirePerms('users.manage')
  @Get('admin/users')
  users(@Query('q') q?: string, @Query('role') role?: string, @Query('status') status?: string) {
    return this.svc.users({ q, role, status });
  }

  @RequirePerms('users.manage')
  @Patch('admin/users/:id')
  updateUser(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(UserPatch)) b: z.infer<typeof UserPatch>) {
    return this.svc.updateUser(u, id, b);
  }

  @RequirePerms('audit.read')
  @Get('admin/audit-logs')
  audit(@Query('entity') entity?: string, @Query('actorId') actorId?: string, @Query('action') action?: string) {
    return this.svc.auditLogs({ entity, actorId, action });
  }

  @RequirePerms('audit.read')
  @Get('admin/access-logs')
  access(@Query('patientId') patientId?: string, @Query('decision') decision?: string) {
    return this.svc.accessLogs({ patientId, decision });
  }

  @RequirePerms('analytics.read')
  @Get('admin/overview')
  overview() {
    return this.svc.overview();
  }

  @Public()
  @Get('cms/pages')
  pages() {
    return this.svc.cmsList(false);
  }

  @Public()
  @Get('cms/pages/:slug')
  page(@Param('slug') slug: string) {
    return this.svc.cmsGet(slug);
  }

  @RequirePerms('cms.manage')
  @Get('admin/cms')
  allPages() {
    return this.svc.cmsList(true);
  }

  @RequirePerms('cms.manage')
  @Put('admin/cms/:slug')
  save(@CurrentUser() u: AuthUser, @Param('slug') slug: string, @Body(new ZodPipe(Cms)) b: z.infer<typeof Cms>) {
    return this.svc.cmsSave(u, slug, b);
  }
}

@Module({ controllers: [AdminController], providers: [AdminService] })
export class AdminModule {}
