import { BadRequestException, ForbiddenException, Injectable, OnModuleInit } from '@nestjs/common';
import * as QRCode from 'qrcode';
import { assertTransition, can, LeadStatus, LeadStatusT } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { CryptoService } from '../../core/crypto.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../core/auth.decorators';
import { normalizePhone, orThrow } from '../../core/util';

const DEDUPE_WINDOW_DAYS = 90;

export interface LeadInput {
  fullName: string;
  phone: string;
  email?: string;
  interest: string;
  notes?: string;
  affiliateCode?: string;
  source?: string;
}

@Injectable()
export class PartnersService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private events: EventsService,
    private notifications: NotificationsService,
    private audit: AuditService,
  ) {}

  onModuleInit() {
    // Attribution: a new patient who registered via a referral code, or whose phone matches an open lead.
    this.events.on('user.registered', async (p: { userId: string; role: string; referralCode?: string }) => {
      if (p.role !== 'patient') return;
      await this.attributeNewPatient(p.userId, p.referralCode);
    });
  }

  private hash(phone: string) {
    return this.crypto.sha256(normalizePhone(phone));
  }

  // ───────── affiliate self-service ─────────

  async myAffiliate(user: AuthUser) {
    return orThrow(await this.prisma.affiliate.findUnique({ where: { userId: user.id } }), 'Affiliate profile');
  }

  async me(user: AuthUser) {
    const a = await this.myAffiliate(user);
    const base = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',')[0];
    const link = `${base}/r/${a.code}`;
    const [clicks, leads, parent] = await Promise.all([
      this.prisma.referralClick.count({ where: { affiliateId: a.id } }),
      this.prisma.lead.groupBy({ by: ['status'], where: { affiliateId: a.id }, _count: { _all: true } }),
      this.prisma.referralRelationship.findUnique({ where: { childId: a.id }, include: { parent: { select: { code: true, user: { select: { fullName: true } } } } } }),
    ]);
    return {
      ...a,
      link,
      qrDataUrl: await QRCode.toDataURL(`${link}?ch=qr`, { margin: 1, width: 320, color: { dark: '#0B2545', light: '#FFFFFF' } }),
      clicks,
      leadsByStatus: Object.fromEntries(leads.map((l) => [l.status, l._count._all])),
      parent: parent ? { code: parent.parent.code, name: parent.parent.user.fullName, approved: !!parent.approvedAt } : null,
      policy: 'Commission is earned only on completed, paid services by referred patients. Recruiting other affiliates never earns commission by itself.',
    };
  }

  async click(code: string, channel = 'link', landingPath?: string) {
    const a = await this.prisma.affiliate.findUnique({ where: { code } });
    if (!a || a.status !== 'active') return { ok: false };
    await this.prisma.referralClick.create({ data: { affiliateId: a.id, channel, landingPath } });
    return { ok: true, code };
  }

  /** Approved down-line, view-only. Shows partner names and activity counts, never patients or medical data. */
  async network(user: AuthUser) {
    const root = await this.myAffiliate(user);
    const build = async (id: string, depth: number): Promise<unknown[]> => {
      if (depth > 3) return [];
      const kids = await this.prisma.referralRelationship.findMany({ where: { parentId: id }, include: { child: { select: { id: true, code: true, category: true, status: true, user: { select: { fullName: true } } } } } });
      return Promise.all(
        kids.map(async (k) => ({
          code: k.child.code,
          name: k.child.user.fullName,
          category: k.child.category,
          approved: !!k.approvedAt,
          level: depth,
          convertedLeads: await this.prisma.lead.count({ where: { affiliateId: k.child.id, status: 'converted' } }),
          children: k.approvedAt ? await build(k.child.id, depth + 1) : [],
        })),
      );
    };
    return { code: root.code, children: await build(root.id, 1) };
  }

  /** Approved upline chain used by the commission engine: level 0 = direct referrer. */
  async chain(affiliateId: string, maxLevels = 5) {
    const out: { partnerId: string; category: string; level: number; userId: string; status: string }[] = [];
    let current = await this.prisma.affiliate.findUnique({ where: { id: affiliateId } });
    for (let level = 0; current && level < maxLevels; level++) {
      out.push({ partnerId: current.id, category: current.category, level, userId: current.userId, status: current.status });
      const rel = await this.prisma.referralRelationship.findUnique({ where: { childId: current.id } });
      if (!rel?.approvedAt) break; // unapproved links never pay upline
      current = await this.prisma.affiliate.findUnique({ where: { id: rel.parentId } });
    }
    return out;
  }

  pendingRelationships() {
    return this.prisma.referralRelationship.findMany({ where: { approvedAt: null }, include: { parent: { include: { user: { select: { fullName: true } } } }, child: { include: { user: { select: { fullName: true } } } } } });
  }

  async approveRelationship(user: AuthUser, id: string, approve: boolean) {
    const rel = orThrow(await this.prisma.referralRelationship.findUnique({ where: { id } }), 'Relationship');
    if (rel.approvedAt) throw new BadRequestException('Already approved');
    const out = approve ? await this.prisma.referralRelationship.update({ where: { id }, data: { approvedAt: new Date(), approvedBy: user.id } }) : await this.prisma.referralRelationship.delete({ where: { id } });
    await this.audit.log(user.id, approve ? 'referral_link.approved' : 'referral_link.rejected', 'ReferralRelationship', id);
    return out;
  }

  // ───────── leads ─────────

  async createLead(actor: AuthUser | null, input: LeadInput) {
    const phone = normalizePhone(input.phone);
    const dedupeHash = this.hash(phone);
    let affiliate = input.affiliateCode ? await this.prisma.affiliate.findUnique({ where: { code: input.affiliateCode }, include: { user: { select: { phone: true, id: true } } } }) : null;
    if (!affiliate && actor && !actor.apiKeyOrgId) affiliate = await this.prisma.affiliate.findUnique({ where: { userId: actor.id }, include: { user: { select: { phone: true, id: true } } } });
    const agent = actor && !actor.apiKeyOrgId ? await this.prisma.agentProfile.findUnique({ where: { userId: actor.id } }) : null;
    const agencyOrgId = agent?.agencyOrgId ?? actor?.apiKeyOrgId ?? (actor?.roles.includes('agency_owner') ? actor.orgIds[0] : undefined);

    // Fraud & quality signals (flags only — humans decide).
    const flags: string[] = [];
    let score = 0;
    if (affiliate?.user.phone && normalizePhone(affiliate.user.phone) === phone) {
      flags.push('self_referral');
      score += 70;
    }
    const existingUser = await this.prisma.user.findFirst({ where: { phone } });
    if (existingUser) {
      flags.push('existing_customer');
      score += 40;
    }
    if (affiliate) {
      const recent = await this.prisma.lead.count({ where: { affiliateId: affiliate.id, createdAt: { gt: new Date(Date.now() - 3600_000) } } });
      if (recent >= 10) {
        flags.push('lead_burst');
        score += 30;
      }
    }
    const dup = await this.prisma.lead.findFirst({ where: { dedupeHash, status: { not: 'duplicate' }, createdAt: { gt: new Date(Date.now() - DEDUPE_WINDOW_DAYS * 86400_000) } }, orderBy: { createdAt: 'asc' } });
    if (dup) flags.push('duplicate');

    const lead = await this.prisma.$transaction(async (tx) => {
      const l = await tx.lead.create({
        data: {
          affiliateId: affiliate?.id,
          agencyOrgId,
          createdById: actor && !actor.apiKeyOrgId ? actor.id : undefined,
          source: input.source ?? (actor?.apiKeyOrgId ? 'partner_api' : agent ? 'agent' : affiliate ? 'affiliate_link' : 'web_form'),
          fullName: input.fullName,
          phone,
          email: input.email,
          interest: input.interest,
          notes: input.notes,
          status: dup ? 'duplicate' : 'new',
          duplicateOfId: dup?.id,
          dedupeHash,
          fraudScore: Math.min(100, score),
          fraudFlags: flags,
        },
      });
      await this.events.emit('lead.created', { leadId: l.id, affiliateId: l.affiliateId, agencyOrgId: l.agencyOrgId, source: l.source, duplicate: !!dup }, tx);
      return l;
    });
    if (affiliate && !dup) await this.notifications.notify(affiliate.user.id, { type: 'lead', title: 'New lead recorded', body: `${input.fullName} — ${input.interest}`, link: '/app/affiliate/leads' });
    // Do not echo PII back to anonymous/public callers.
    return actor ? lead : { id: lead.id, status: lead.status };
  }

  async listLeads(user: AuthUser, q: { status?: string }) {
    const where = can(user.roles, 'leads.read.all')
      ? {}
      : {
          OR: [
            { affiliate: { userId: user.id } },
            { createdById: user.id },
            { assignedToId: user.id },
            ...(user.roles.includes('agency_owner') && user.orgIds.length ? [{ agencyOrgId: { in: user.orgIds } }] : []),
            ...(user.apiKeyOrgId ? [{ agencyOrgId: user.apiKeyOrgId }] : []),
          ],
        };
    return this.prisma.lead.findMany({ where: { ...where, ...(q.status ? { status: q.status } : {}) }, orderBy: { createdAt: 'desc' }, take: 300 });
  }

  async updateLead(user: AuthUser, id: string, patch: { status?: LeadStatusT; assignedToId?: string; notes?: string }) {
    const l = orThrow(await this.prisma.lead.findUnique({ where: { id }, include: { affiliate: true } }), 'Lead');
    const own = l.affiliate?.userId === user.id || l.createdById === user.id || l.assignedToId === user.id || (l.agencyOrgId && user.roles.includes('agency_owner') && user.orgIds.includes(l.agencyOrgId));
    if (!own && !can(user.roles, 'leads.read.all')) throw new ForbiddenException();
    if (patch.status) {
      if (patch.status === 'converted') throw new BadRequestException('Leads convert automatically when the patient registers or books');
      assertTransition(LeadStatus, l.status as LeadStatusT, patch.status);
    }
    if (patch.assignedToId && l.agencyOrgId) {
      const m = await this.prisma.membership.findFirst({ where: { userId: patch.assignedToId, orgId: l.agencyOrgId } });
      if (!m) throw new BadRequestException('Assignee is not in this agency');
    }
    return this.prisma.lead.update({ where: { id }, data: patch });
  }

  private async attributeNewPatient(userId: string, referralCode?: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const hash = u.phone ? this.hash(u.phone) : null;
    let lead = hash ? await this.prisma.lead.findFirst({ where: { dedupeHash: hash, status: { in: ['new', 'contacted', 'qualified'] }, patientUserId: null }, orderBy: { createdAt: 'asc' } }) : null;
    if (!lead && referralCode) {
      const a = await this.prisma.affiliate.findUnique({ where: { code: referralCode } });
      if (a && a.userId !== userId) {
        lead = await this.prisma.lead.create({ data: { affiliateId: a.id, source: 'affiliate_link', fullName: u.fullName, phone: u.phone ?? '-', email: u.email, interest: 'registration', status: 'new', dedupeHash: hash ?? this.crypto.sha256(userId) } });
      }
    }
    if (!lead) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.lead.update({ where: { id: lead!.id }, data: { status: 'converted', patientUserId: userId } });
      await this.events.emit('lead.converted', { leadId: lead!.id, patientUserId: userId, affiliateId: lead!.affiliateId }, tx);
    });
  }

  /** Latest converted lead for a payer within the attribution window → direct referrer. */
  async attributionFor(payerUserId: string, windowDays = 365) {
    return this.prisma.lead.findFirst({
      where: { patientUserId: payerUserId, status: 'converted', affiliateId: { not: null }, createdAt: { gt: new Date(Date.now() - windowDays * 86400_000) } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ───────── agency ─────────

  async agencyOverview(user: AuthUser) {
    const orgId = user.orgIds.find(Boolean);
    const agency = orgId ? await this.prisma.agency.findFirst({ where: { orgId: { in: user.orgIds } }, include: { org: true } }) : null;
    if (!agency) throw new ForbiddenException('Not an agency member');
    const [team, leads, cases] = await Promise.all([
      this.prisma.membership.findMany({ where: { orgId: agency.orgId }, include: { user: { select: { id: true, fullName: true, email: true, roles: true } } } }),
      this.prisma.lead.groupBy({ by: ['status'], where: { agencyOrgId: agency.orgId }, _count: { _all: true } }),
      this.prisma.medicalTourismCase.groupBy({ by: ['status'], where: { agencyOrgId: agency.orgId }, _count: { _all: true } }),
    ]);
    return {
      agency: { id: agency.id, orgId: agency.orgId, name: agency.org.name, licenseNo: agency.licenseNo, verification: agency.org.verificationStatus },
      team: team.map((m) => ({ ...m.user, title: m.title, orgRole: m.role })),
      pipeline: { leads: Object.fromEntries(leads.map((l) => [l.status, l._count._all])), cases: Object.fromEntries(cases.map((c) => [c.status, c._count._all])) },
    };
  }
}
