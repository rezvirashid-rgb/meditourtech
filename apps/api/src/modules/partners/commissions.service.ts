import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import {
  assertTransition,
  CommissionRuleInput,
  CommissionStatus,
  CommissionStatusT,
  computeCommission,
  Participant,
  PartnerCategory,
  PayoutStatus,
  PayoutStatusT,
  validateRule,
} from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow, ref } from '../../core/util';
import { LedgerService } from '../finance/ledger.service';
import { PartnersService } from './partners.service';

const WITHHOLDING_BPS = Number(process.env.COMMISSION_WITHHOLDING_BPS ?? 1000); // 10% tax withheld at payout
const HOLD_DAYS = Number(process.env.COMMISSION_HOLD_DAYS ?? 7); // refund window before earned
const MIN_PAYOUT_MINOR = Number(process.env.MIN_PAYOUT_MINOR ?? 50000); // 500 BDT

interface PaymentSucceeded {
  paymentId: string;
  payerUserId: string;
  eventType: string;
  amountMinor: number;
  currency: string;
  hospitalId: string | null;
  country: string | null;
}

/**
 * Commission lifecycle: pending (on paid revenue) → approved (finance) → earned (after the refund hold)
 * → paid (payout). Refunds reverse unpaid commission. Only qualifying revenue events pay; signing up
 * affiliates never does.
 */
@Injectable()
export class CommissionsService implements OnModuleInit {
  private log = new Logger('Commissions');

  constructor(
    private prisma: PrismaService,
    private ledger: LedgerService,
    private partners: PartnersService,
    private events: EventsService,
    private notifications: NotificationsService,
    private audit: AuditService,
  ) {}

  onModuleInit() {
    this.events.on('payment.succeeded', (p: PaymentSucceeded) => this.onRevenue({ ...p, sourceType: 'payment', sourceId: p.paymentId }));
    this.events.on('loan.application_decided', async (p: { applicationId: string; status: string; patientUserId: string; amountMinor: number }) => {
      if (p.status !== 'disbursed') return;
      await this.onRevenue({ sourceType: 'loan', sourceId: p.applicationId, payerUserId: p.patientUserId, eventType: 'loan_disbursement', amountMinor: p.amountMinor, currency: 'BDT', hospitalId: null, country: 'BD' });
    });
    this.events.on('payment.refunded', (p: { paymentId: string; amountMinor: number; originalMinor: number; full: boolean }) => this.onRefund(p));
  }

  private async rules(): Promise<CommissionRuleInput[]> {
    const rows = await this.prisma.commissionRule.findMany({ where: { active: true } });
    return rows.map((r) => ({ ...r, eventType: r.eventType as CommissionRuleInput['eventType'], partnerCategory: r.partnerCategory as PartnerCategory | null, basis: r.basis as 'percent' | 'flat' }));
  }

  async onRevenue(e: { sourceType: string; sourceId: string; payerUserId: string; eventType: string; amountMinor: number; currency: string; hospitalId: string | null; country: string | null }) {
    const lead = await this.partners.attributionFor(e.payerUserId);
    if (!lead?.affiliateId) return;
    if (lead.fraudFlags.includes('self_referral')) return this.log.warn(`skip self-referral lead ${lead.id}`);
    const chain = (await this.partners.chain(lead.affiliateId)).filter((c) => c.status === 'active' && c.userId !== e.payerUserId);
    // levels must stay contiguous from the direct referrer; a suspended link breaks the chain
    const participants: Participant[] = [];
    for (const c of chain) {
      if (c.level !== participants.length) break;
      participants.push({ partnerId: c.partnerId, category: c.category as PartnerCategory, level: c.level });
    }
    const result = computeCommission({ type: e.eventType, amountMinor: e.amountMinor, currency: e.currency, hospitalId: e.hospitalId, country: e.country, occurredAt: new Date() }, participants, await this.rules());
    if (!result.lines.length) return this.log.log(`no commission for ${e.sourceType} ${e.sourceId}: ${result.reason ?? 'empty'}`);

    await this.prisma.$transaction(async (tx) => {
      for (const line of result.lines) {
        const exists = await tx.commission.findUnique({ where: { sourceId_affiliateId_level: { sourceId: e.sourceId, affiliateId: line.partnerId, level: line.level } } });
        if (exists) continue; // idempotent on event redelivery
        const c = await tx.commission.create({ data: { affiliateId: line.partnerId, ruleId: line.ruleId, level: line.level, sourceType: e.sourceType, sourceId: e.sourceId, eventType: e.eventType, amountMinor: line.amountMinor, currency: 'BDT' } });
        await this.ledger.post(tx, {
          description: `Commission accrual L${line.level} (${e.eventType})`,
          sourceType: 'commission',
          sourceId: c.id,
          lines: [
            { accountCode: 'platform:commission_expense', debitMinor: line.amountMinor, creditMinor: 0 },
            { accountCode: `affiliate:${line.partnerId}`, debitMinor: 0, creditMinor: line.amountMinor },
          ],
        });
        await this.events.emit('commission.created', { commissionId: c.id, affiliateId: c.affiliateId, amountMinor: c.amountMinor, level: c.level }, tx);
      }
    });
    const users = await this.prisma.affiliate.findMany({ where: { id: { in: result.lines.map((l) => l.partnerId) } }, select: { userId: true } });
    await this.notifications.notifyMany(users.map((u) => u.userId), { type: 'commission', title: 'Commission pending', body: 'A referred patient completed a paid service. Your commission is pending approval.', link: '/app/affiliate/commissions' });
  }

  private async onRefund(p: { paymentId: string; amountMinor: number; originalMinor: number; full: boolean }) {
    const rows = await this.prisma.commission.findMany({ where: { sourceId: p.paymentId, status: { in: ['pending', 'approved', 'earned'] } } });
    for (const c of rows) {
      await this.prisma.$transaction(async (tx) => {
        const reduce = p.full ? c.amountMinor : Math.min(c.amountMinor, Math.floor((c.amountMinor * p.amountMinor) / p.originalMinor));
        if (reduce <= 0) return;
        if (p.full || reduce === c.amountMinor) {
          await tx.commission.update({ where: { id: c.id }, data: { status: 'reversed' } });
        } else {
          await tx.commission.update({ where: { id: c.id }, data: { amountMinor: c.amountMinor - reduce } });
        }
        await this.ledger.post(tx, {
          description: `Commission reversal (refund of payment ${p.paymentId})`,
          sourceType: 'commission_reversal',
          sourceId: c.id,
          lines: [
            { accountCode: `affiliate:${c.affiliateId}`, debitMinor: reduce, creditMinor: 0 },
            { accountCode: 'platform:commission_expense', debitMinor: 0, creditMinor: reduce },
          ],
        });
        await this.events.emit('commission.status_changed', { commissionId: c.id, to: p.full ? 'reversed' : 'adjusted', reducedMinor: reduce }, tx);
      });
    }
    const paid = await this.prisma.commission.count({ where: { sourceId: p.paymentId, status: 'paid' } });
    if (paid) this.log.warn(`payment ${p.paymentId} refunded after ${paid} commission(s) were paid — flag for finance clawback review`);
  }

  // ───────── finance workflow ─────────

  list(filter: { status?: string; affiliateId?: string }) {
    return this.prisma.commission.findMany({
      where: { ...(filter.status ? { status: filter.status } : {}), ...(filter.affiliateId ? { affiliateId: filter.affiliateId } : {}) },
      include: { affiliate: { select: { code: true, category: true, user: { select: { fullName: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }

  async decide(user: AuthUser, ids: string[], to: 'approved' | 'rejected') {
    const rows = await this.prisma.commission.findMany({ where: { id: { in: ids } } });
    for (const c of rows) {
      assertTransition(CommissionStatus, c.status as CommissionStatusT, to);
      await this.prisma.$transaction(async (tx) => {
        await tx.commission.update({ where: { id: c.id }, data: { status: to, approvedById: user.id } });
        if (to === 'rejected') {
          await this.ledger.post(tx, {
            description: 'Commission rejected',
            sourceType: 'commission_reversal',
            sourceId: c.id,
            lines: [
              { accountCode: `affiliate:${c.affiliateId}`, debitMinor: c.amountMinor, creditMinor: 0 },
              { accountCode: 'platform:commission_expense', debitMinor: 0, creditMinor: c.amountMinor },
            ],
          });
        }
        await this.events.emit('commission.status_changed', { commissionId: c.id, to }, tx);
      });
    }
    await this.audit.log(user.id, `commission.${to}`, 'Commission', undefined, { ids });
    return { updated: rows.length };
  }

  /** approved → earned once the source payment is past the refund hold. `holdDays` override is for demos/tests. */
  async earnDue(holdDays = HOLD_DAYS) {
    const cutoff = new Date(Date.now() - holdDays * 86400_000);
    const due = await this.prisma.commission.findMany({ where: { status: 'approved', createdAt: { lte: cutoff } } });
    for (const c of due) {
      await this.prisma.$transaction(async (tx) => {
        await tx.commission.update({ where: { id: c.id }, data: { status: 'earned', earnedAt: new Date() } });
        await this.events.emit('commission.status_changed', { commissionId: c.id, to: 'earned' }, tx);
      });
    }
    return { earned: due.length };
  }

  @Interval(60 * 60 * 1000)
  async hourly() {
    if (process.env.OUTBOX_DISPATCH === 'false') return;
    await this.earnDue();
  }

  // ───────── wallet & payouts ─────────

  async wallet(user: AuthUser) {
    const a = await this.partners.myAffiliate(user);
    const by = await this.prisma.commission.groupBy({ by: ['status'], where: { affiliateId: a.id }, _sum: { amountMinor: true }, _count: { _all: true } });
    const sum = (s: string) => by.find((b) => b.status === s)?._sum.amountMinor ?? 0;
    const available = await this.prisma.commission.aggregate({ where: { affiliateId: a.id, status: 'earned', payoutId: null }, _sum: { amountMinor: true } });
    const payouts = await this.prisma.payoutRequest.findMany({ where: { affiliateId: a.id }, orderBy: { createdAt: 'desc' } });
    return {
      currency: 'BDT',
      pendingMinor: sum('pending'),
      approvedMinor: sum('approved'),
      earnedMinor: sum('earned'),
      paidMinor: sum('paid'),
      reversedMinor: sum('reversed'),
      availableToWithdrawMinor: available._sum.amountMinor ?? 0,
      ledgerBalanceMinor: await this.ledger.balance(`affiliate:${a.id}`),
      withholdingPercent: WITHHOLDING_BPS / 100,
      minimumPayoutMinor: MIN_PAYOUT_MINOR,
      payouts,
      commissions: await this.prisma.commission.findMany({ where: { affiliateId: a.id }, orderBy: { createdAt: 'desc' }, take: 100 }),
    };
  }

  async requestPayout(user: AuthUser, input: { method: 'bank' | 'bkash' | 'nagad'; destination: string }) {
    const a = await this.partners.myAffiliate(user);
    if (a.kycStatus !== 'verified') throw new BadRequestException('Complete KYC verification before withdrawing');
    const open = await this.prisma.payoutRequest.count({ where: { affiliateId: a.id, status: { in: ['requested', 'approved', 'processing'] } } });
    if (open) throw new BadRequestException('You already have a payout in progress');
    return this.prisma.$transaction(async (tx) => {
      const items = await tx.commission.findMany({ where: { affiliateId: a.id, status: 'earned', payoutId: null } });
      const gross = items.reduce((s, c) => s + c.amountMinor, 0);
      if (gross < MIN_PAYOUT_MINOR) throw new BadRequestException(`Minimum withdrawal is ${MIN_PAYOUT_MINOR / 100} BDT`);
      const withholding = Math.floor((gross * WITHHOLDING_BPS) / 10000);
      const payout = await tx.payoutRequest.create({ data: { affiliateId: a.id, amountMinor: gross, withholdingMinor: withholding, netMinor: gross - withholding, method: input.method, destination: input.destination.slice(-4).padStart(input.destination.length, '•') } });
      await tx.commission.updateMany({ where: { id: { in: items.map((c) => c.id) } }, data: { payoutId: payout.id } });
      await this.events.emit('payout.requested', { payoutId: payout.id, affiliateId: a.id, amountMinor: gross }, tx);
      return payout;
    });
  }

  payouts(status?: string) {
    return this.prisma.payoutRequest.findMany({ where: status ? { status } : {}, include: { affiliate: { select: { code: true, user: { select: { fullName: true } } } } }, orderBy: { createdAt: 'desc' } });
  }

  /** Finance moves a payout along: approved → processing → paid (simulated bank/MFS transfer) or rejected. */
  async processPayout(user: AuthUser, id: string, to: PayoutStatusT) {
    const p = orThrow(await this.prisma.payoutRequest.findUnique({ where: { id } }), 'Payout');
    assertTransition(PayoutStatus, p.status as PayoutStatusT, to);
    const out = await this.prisma.$transaction(async (tx) => {
      const u = await tx.payoutRequest.update({ where: { id }, data: { status: to, processedById: user.id, ...(to === 'paid' ? { reference: ref('TRX') } : {}) } });
      if (to === 'rejected' || to === 'failed') await tx.commission.updateMany({ where: { payoutId: id }, data: { payoutId: null } });
      if (to === 'paid') {
        await tx.commission.updateMany({ where: { payoutId: id }, data: { status: 'paid', paidAt: new Date() } });
        await this.ledger.post(tx, {
          description: `Payout ${u.reference} (${p.method})`,
          sourceType: 'payout',
          sourceId: id,
          lines: [
            { accountCode: `affiliate:${p.affiliateId}`, debitMinor: p.amountMinor, creditMinor: 0 },
            { accountCode: 'platform:tax_withheld', debitMinor: 0, creditMinor: p.withholdingMinor },
            { accountCode: 'platform:gateway_clearing', debitMinor: 0, creditMinor: p.netMinor },
          ],
        });
        await this.events.emit('payout.paid', { payoutId: id, affiliateId: p.affiliateId, netMinor: p.netMinor }, tx);
      }
      return u;
    });
    await this.audit.log(user.id, `payout.${to}`, 'PayoutRequest', id);
    const a = await this.prisma.affiliate.findUniqueOrThrow({ where: { id: p.affiliateId } });
    await this.notifications.notify(a.userId, { type: 'payout', title: `Withdrawal ${to}`, body: `Net ${(p.netMinor / 100).toLocaleString('en-BD')} BDT (tax withheld ${(p.withholdingMinor / 100).toLocaleString('en-BD')} BDT).`, channels: ['in_app', 'sms'] });
    return out;
  }

  // ───────── rule configuration ─────────

  listRules() {
    return this.prisma.commissionRule.findMany({ orderBy: [{ eventType: 'asc' }, { priority: 'desc' }] });
  }

  async upsertRule(user: AuthUser, input: Omit<CommissionRuleInput, 'id'> & { id?: string }) {
    const errors = validateRule({ ...input, id: input.id ?? 'new' });
    if (errors.length) throw new BadRequestException(errors.join('; '));
    const data = { ...input, id: undefined };
    const out = input.id ? await this.prisma.commissionRule.update({ where: { id: input.id }, data }) : await this.prisma.commissionRule.create({ data });
    await this.audit.log(user.id, 'commission_rule.saved', 'CommissionRule', out.id, input);
    return out;
  }

  /** Preview the split for a hypothetical revenue event (used by the admin rule editor). */
  async preview(input: { affiliateCode: string; eventType: string; amountMinor: number; hospitalId?: string }) {
    const a = orThrow(await this.prisma.affiliate.findUnique({ where: { code: input.affiliateCode } }), 'Affiliate');
    const chain = await this.partners.chain(a.id);
    return computeCommission({ type: input.eventType, amountMinor: input.amountMinor, currency: 'BDT', hospitalId: input.hospitalId, occurredAt: new Date() }, chain.map((c) => ({ partnerId: c.partnerId, category: c.category as PartnerCategory, level: c.level })), await this.rules());
  }
}
