import { BadRequestException, ForbiddenException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { createHmac, randomBytes } from 'crypto';
import { DOMAIN_EVENTS } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';

const MAX_ATTEMPTS = 6;
const backoffMs = (attempt: number) => Math.min(60 * 60_000, 2 ** attempt * 10_000);

/**
 * Outbound webhooks. Orgs subscribe to domain events; each delivery is signed with HMAC-SHA256
 * (`X-MedTour-Signature: t=<unix>,v1=<hex>` over `<t>.<body>`), retried with exponential backoff,
 * logged, and replayable. Payloads carry ids and statuses only — never medical content.
 * An org only receives events about entities it is party to.
 */
@Injectable()
export class WebhooksService implements OnModuleInit {
  private log = new Logger('Webhooks');
  private running = false;

  constructor(private prisma: PrismaService, private events: EventsService, private audit: AuditService) {}

  onModuleInit() {
    this.events.on('*', async (payload: Record<string, unknown>, eventId: string) => {
      const ev = await this.prisma.outboxEvent.findUnique({ where: { id: eventId } });
      if (!ev) return;
      const subs = await this.prisma.webhookSubscription.findMany({ where: { active: true, OR: [{ events: { has: ev.type } }, { events: { has: '*' } }] } });
      if (!subs.length) return;
      const parties = await this.partiesOf(payload);
      const platformOrgs = new Set((await this.prisma.organization.findMany({ where: { type: 'platform' }, select: { id: true } })).map((o) => o.id));
      for (const s of subs) {
        if (!parties.has(s.orgId) && !platformOrgs.has(s.orgId)) continue;
        const exists = await this.prisma.webhookDelivery.findFirst({ where: { subscriptionId: s.id, eventId } });
        if (exists) continue;
        await this.prisma.webhookDelivery.create({ data: { subscriptionId: s.id, eventId, eventType: ev.type, payload: { id: eventId, type: ev.type, createdAt: ev.createdAt.toISOString(), data: payload } as object } });
      }
    });
  }

  /** Orgs that are a party to the entity an event is about. */
  private async partiesOf(p: Record<string, unknown>): Promise<Set<string>> {
    const out = new Set<string>();
    const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : undefined);
    for (const k of ['orgId', 'agencyOrgId']) if (str(k)) out.add(str(k)!);
    if (str('hospitalId')) {
      const h = await this.prisma.hospital.findUnique({ where: { id: str('hospitalId') }, select: { orgId: true } });
      if (h) out.add(h.orgId);
    }
    if (str('caseId')) {
      const c = await this.prisma.medicalTourismCase.findUnique({ where: { id: str('caseId') }, select: { agencyOrgId: true, quotations: { select: { hospital: { select: { orgId: true } } } } } });
      if (c?.agencyOrgId) out.add(c.agencyOrgId);
      c?.quotations.forEach((q) => out.add(q.hospital.orgId));
    }
    if (str('leadId')) {
      const l = await this.prisma.lead.findUnique({ where: { id: str('leadId') }, select: { agencyOrgId: true } });
      if (l?.agencyOrgId) out.add(l.agencyOrgId);
    }
    return out;
  }

  static sign(secret: string, body: string, t = Math.floor(Date.now() / 1000)) {
    return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
  }

  @Interval(5000)
  async tick() {
    if (process.env.OUTBOX_DISPATCH === 'false') return;
    await this.deliverDue();
  }

  async deliverDue(limit = 50) {
    if (this.running) return 0;
    this.running = true;
    let n = 0;
    try {
      const due = await this.prisma.webhookDelivery.findMany({ where: { status: 'pending', attempts: { lt: MAX_ATTEMPTS } }, include: { subscription: true }, orderBy: { createdAt: 'asc' }, take: limit });
      for (const d of due) {
        if (d.attempts > 0 && d.updatedAt.getTime() + backoffMs(d.attempts) > Date.now()) continue;
        await this.attempt(d.id);
        n++;
      }
    } finally {
      this.running = false;
    }
    return n;
  }

  private async attempt(deliveryId: string) {
    const d = await this.prisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId }, include: { subscription: true } });
    const body = JSON.stringify(d.payload);
    let code: number | null = null;
    let error: string | null = null;
    try {
      const res = await fetch(d.subscription.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'MedTour-Webhooks/1.0', 'x-medtour-event': d.eventType, 'x-medtour-delivery': d.id, 'x-medtour-signature': WebhooksService.sign(d.subscription.secret, body) },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      code = res.status;
      if (!res.ok) error = `HTTP ${res.status}`;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const attempts = d.attempts + 1;
    await this.prisma.webhookDelivery.update({
      where: { id: d.id },
      data: { attempts, responseCode: code, lastError: error, status: error ? (attempts >= MAX_ATTEMPTS ? 'failed' : 'pending') : 'delivered' },
    });
    if (error) this.log.warn(`delivery ${d.id} to ${d.subscription.url} failed (${attempts}/${MAX_ATTEMPTS}): ${error}`);
  }

  // ───────── management ─────────

  private orgOf(user: AuthUser, orgId?: string) {
    const id = orgId ?? user.orgIds[0];
    if (!id || (!user.orgIds.includes(id) && !user.roles.includes('super_admin'))) throw new ForbiddenException('Not a member of this organisation');
    return id;
  }

  async subscribe(user: AuthUser, input: { url: string; events: string[]; orgId?: string }) {
    const orgId = this.orgOf(user, input.orgId);
    const bad = input.events.filter((e) => e !== '*' && !(DOMAIN_EVENTS as readonly string[]).includes(e));
    if (bad.length) throw new BadRequestException(`Unknown events: ${bad.join(', ')}`);
    if (process.env.NODE_ENV === 'production' && !input.url.startsWith('https://')) throw new BadRequestException('Webhook URLs must use HTTPS');
    const secret = `whsec_${randomBytes(24).toString('hex')}`;
    const s = await this.prisma.webhookSubscription.create({ data: { orgId, url: input.url, events: input.events, secret } });
    await this.audit.log(user.id, 'webhook.subscribed', 'WebhookSubscription', s.id, { url: input.url, events: input.events });
    return { ...s, secret, note: 'Store this signing secret now; it will not be shown again.' };
  }

  async list(user: AuthUser) {
    const subs = await this.prisma.webhookSubscription.findMany({ where: user.roles.includes('super_admin') ? {} : { orgId: { in: user.orgIds } }, include: { _count: { select: { deliveries: true } } } });
    return subs.map(({ secret, ...s }) => ({ ...s, secretHint: `${secret.slice(0, 10)}…` }));
  }

  async deliveries(user: AuthUser, subscriptionId: string) {
    const s = orThrow(await this.prisma.webhookSubscription.findUnique({ where: { id: subscriptionId } }), 'Subscription');
    this.orgOf(user, s.orgId);
    return this.prisma.webhookDelivery.findMany({ where: { subscriptionId }, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  async replay(user: AuthUser, deliveryId: string) {
    const d = orThrow(await this.prisma.webhookDelivery.findUnique({ where: { id: deliveryId }, include: { subscription: true } }), 'Delivery');
    this.orgOf(user, d.subscription.orgId);
    await this.prisma.webhookDelivery.update({ where: { id: d.id }, data: { status: 'pending', attempts: 0, lastError: null } });
    await this.attempt(d.id);
    return this.prisma.webhookDelivery.findUniqueOrThrow({ where: { id: d.id } });
  }

  async remove(user: AuthUser, id: string) {
    const s = orThrow(await this.prisma.webhookSubscription.findUnique({ where: { id } }), 'Subscription');
    this.orgOf(user, s.orgId);
    await this.prisma.webhookSubscription.update({ where: { id }, data: { active: false } });
    return { ok: true };
  }
}
