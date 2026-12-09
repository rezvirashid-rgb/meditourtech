import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Payment, Prisma } from '@prisma/client';
import { assertTransition, PaymentStatus, PaymentStatusT, toBdtMinor } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { IntegrationHub } from '../../core/integrations';
import { NotificationsService } from '../../core/notifications.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow, ref } from '../../core/util';
import { CasesService } from '../tourism/cases.service';
import { LedgerService } from './ledger.service';

export const PAYMENT_PURPOSES = ['consultation', 'diagnostic_test', 'treatment_deposit', 'treatment_balance', 'insurance_premium'] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];

/** Platform fee in basis points of the collected amount (configurable per purpose). */
const PLATFORM_FEE_BPS: Record<PaymentPurpose, number> = { consultation: 1000, diagnostic_test: 800, treatment_deposit: 600, treatment_balance: 600, insurance_premium: 0 };
/** Revenue event type used by the commission engine for each payment purpose. */
export const QUALIFYING_EVENT_FOR: Record<PaymentPurpose, string> = {
  consultation: 'consultation',
  diagnostic_test: 'diagnostic_test',
  treatment_deposit: 'treatment_booking',
  treatment_balance: 'treatment_booking',
  insurance_premium: 'insurance_policy',
};
const DEPOSIT_BPS = 2000; // 20% deposit milestone

interface Resolved {
  amountMinor: number;
  payeeOrgId: string | null;
  hospitalId: string | null;
  country: string | null;
  description: string;
}

/**
 * Payments run through the IntegrationHub gateway (SIMULATED in the POC). Card data never touches
 * the platform: only the gateway token is stored. Every successful payment and refund posts a balanced
 * journal entry; production can switch to "hospital/gateway collects, platform invoices fees" by
 * changing the ledger mapping only.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private prisma: PrismaService,
    private hub: IntegrationHub,
    private ledger: LedgerService,
    private events: EventsService,
    private notifications: NotificationsService,
    private audit: AuditService,
    private cases: CasesService,
  ) {}

  private async resolve(user: AuthUser, purpose: PaymentPurpose, purposeId: string): Promise<Resolved> {
    const own = await this.prisma.patientProfile.findUnique({ where: { userId: user.id } });
    const mustOwn = (patientId: string) => {
      if (own?.id !== patientId) throw new ForbiddenException('You can only pay for your own items');
    };
    switch (purpose) {
      case 'consultation': {
        const a = orThrow(await this.prisma.appointment.findUnique({ where: { id: purposeId } }), 'Appointment');
        mustOwn(a.patientId);
        if (a.paymentStatus === 'paid') throw new BadRequestException('Already paid');
        return { amountMinor: a.feeMinor, payeeOrgId: null, hospitalId: null, country: 'BD', description: 'Doctor consultation' };
      }
      case 'diagnostic_test': {
        const b = orThrow(await this.prisma.testBooking.findUnique({ where: { id: purposeId }, include: { centre: true, test: true } }), 'Test booking');
        mustOwn(b.patientId);
        if (b.paymentStatus === 'paid') throw new BadRequestException('Already paid');
        return { amountMinor: b.priceMinor, payeeOrgId: b.centre.orgId, hospitalId: null, country: 'BD', description: `Diagnostic test: ${b.test.name}` };
      }
      case 'treatment_deposit':
      case 'treatment_balance': {
        const bk = orThrow(await this.prisma.treatmentBooking.findUnique({ where: { id: purposeId }, include: { case: true } }), 'Treatment booking');
        mustOwn(bk.case.patientId);
        const q = await this.prisma.quotation.findUniqueOrThrow({ where: { id: bk.quotationId }, include: { hospital: true } });
        const totalBdt = toBdtMinor(bk.totalMinor, bk.currency);
        const paid = await this.prisma.payment.aggregate({ where: { purposeId: bk.id, status: { in: ['succeeded', 'partially_refunded'] } }, _sum: { amountMinor: true, refundedMinor: true } });
        const paidNet = (paid._sum.amountMinor ?? 0) - (paid._sum.refundedMinor ?? 0);
        const deposit = Math.round((totalBdt * DEPOSIT_BPS) / 10000);
        const amount = purpose === 'treatment_deposit' ? deposit - paidNet : totalBdt - paidNet;
        if (amount <= 0) throw new BadRequestException(purpose === 'treatment_deposit' ? 'Deposit already paid' : 'Nothing left to pay');
        if (purpose === 'treatment_balance' && paidNet < deposit) throw new BadRequestException('Pay the deposit first');
        return { amountMinor: amount, payeeOrgId: q.hospital.orgId, hospitalId: q.hospitalId, country: q.hospital.country, description: `Treatment ${purpose === 'treatment_deposit' ? 'deposit (20%)' : 'balance'} — ${bk.case.reference}` };
      }
      case 'insurance_premium': {
        const app = orThrow(await this.prisma.insuranceApplication.findUnique({ where: { id: purposeId }, include: { product: { include: { provider: true } } } }), 'Application');
        mustOwn(app.patientId);
        if (app.status !== 'approved') throw new BadRequestException('The insurer has not approved this application yet');
        return { amountMinor: app.quotedPremiumMinor, payeeOrgId: app.product.provider.orgId, hospitalId: null, country: 'BD', description: `Insurance premium — ${app.product.name}` };
      }
    }
  }

  async createIntent(user: AuthUser, input: { purpose: PaymentPurpose; purposeId: string; method: string }, idempotencyKey?: string) {
    if (idempotencyKey) {
      const prior = await this.prisma.payment.findUnique({ where: { idempotencyKey } });
      if (prior) {
        if (prior.payerUserId !== user.id) throw new ForbiddenException();
        return { payment: prior, checkoutUrl: `/pay/${prior.reference}`, simulated: this.hub.payments.simulated, replayed: true };
      }
    }
    const r = await this.resolve(user, input.purpose, input.purposeId);
    const reference = ref('PAY');
    const intent = await this.hub.payments.createIntent({ reference, amountMinor: r.amountMinor, currency: 'BDT', method: input.method });
    const payment = await this.prisma.payment.create({
      data: { reference, payerUserId: user.id, purpose: input.purpose, purposeId: input.purposeId, amountMinor: r.amountMinor, currency: 'BDT', method: input.method, provider: this.hub.payments.provider, providerToken: intent.token, idempotencyKey, payeeOrgId: r.payeeOrgId },
    });
    return { payment, checkoutUrl: intent.checkoutUrl, description: r.description, simulated: this.hub.payments.simulated };
  }

  /**
   * Gateway callback. In the POC the simulated checkout page calls this with the chosen outcome;
   * a live adapter would verify the provider's signed IPN here instead.
   */
  async complete(user: AuthUser, reference: string, outcome: 'success' | 'fail') {
    const p = orThrow(await this.prisma.payment.findUnique({ where: { reference } }), 'Payment');
    if (p.payerUserId !== user.id) throw new ForbiddenException();
    if (p.status !== 'pending') return p; // idempotent callback
    const res = await this.hub.payments.capture(p.providerToken!, outcome);
    if (res.status === 'failed') {
      return this.prisma.payment.update({ where: { id: p.id }, data: { status: 'failed' } });
    }
    const r = await this.resolve(user, p.purpose as PaymentPurpose, p.purposeId).catch(() => null);
    const purpose = p.purpose as PaymentPurpose;
    const fee = Math.floor((p.amountMinor * PLATFORM_FEE_BPS[purpose]) / 10000);
    const updated = await this.prisma.$transaction(async (tx) => {
      assertTransition(PaymentStatus, p.status as PaymentStatusT, 'succeeded');
      const u = await tx.payment.update({ where: { id: p.id }, data: { status: 'succeeded' } });
      await this.ledger.post(tx, {
        description: `Payment ${p.reference} (${purpose})`,
        sourceType: 'payment',
        sourceId: p.id,
        lines: [
          { accountCode: 'platform:gateway_clearing', debitMinor: p.amountMinor, creditMinor: 0 },
          { accountCode: p.payeeOrgId ? `org:${p.payeeOrgId}` : 'platform:provider_payable', debitMinor: 0, creditMinor: p.amountMinor - fee },
          { accountCode: 'platform:revenue', debitMinor: 0, creditMinor: fee },
        ],
      });
      await this.applyEffects(tx, u, user.id);
      await this.events.emit(
        'payment.succeeded',
        { paymentId: p.id, payerUserId: p.payerUserId, purpose, purposeId: p.purposeId, eventType: QUALIFYING_EVENT_FOR[purpose], amountMinor: p.amountMinor, currency: p.currency, hospitalId: r?.hospitalId ?? null, country: r?.country ?? null },
        tx,
      );
      return u;
    });
    await this.notifications.notify(user.id, { type: 'payment', title: 'Payment received', body: `${(p.amountMinor / 100).toLocaleString('en-BD')} BDT — ref ${p.reference}`, link: `/app/patient/payments`, channels: ['in_app', 'sms'] });
    return updated;
  }

  /** Domain side-effects of a successful payment, in the same transaction. */
  private async applyEffects(tx: Prisma.TransactionClient, p: Payment, actorId: string) {
    switch (p.purpose as PaymentPurpose) {
      case 'consultation':
        await tx.appointment.update({ where: { id: p.purposeId }, data: { paymentStatus: 'paid' } });
        break;
      case 'diagnostic_test':
        await tx.testBooking.update({ where: { id: p.purposeId }, data: { paymentStatus: 'paid' } });
        break;
      case 'treatment_deposit': {
        const bk = await tx.treatmentBooking.update({ where: { id: p.purposeId }, data: { status: 'confirmed' } });
        const c = await tx.medicalTourismCase.findUniqueOrThrow({ where: { id: bk.caseId } });
        if (c.status === 'hospital_selected' || c.status === 'financing') await this.cases.systemTransition(tx, c.id, 'booked', actorId, 'Deposit received — treatment booked');
        break;
      }
      case 'treatment_balance':
        await tx.caseEvent.create({ data: { caseId: (await tx.treatmentBooking.findUniqueOrThrow({ where: { id: p.purposeId } })).caseId, actorId, type: 'payment', message: 'Balance paid in full' } });
        break;
      case 'insurance_premium':
        await tx.insuranceApplication.update({ where: { id: p.purposeId }, data: { status: 'issued', policyNumber: ref('POL') } });
        break;
    }
  }

  /** Finance-initiated refund (full or partial). Commission reversal follows via payment.refunded. */
  async refund(user: AuthUser, paymentId: string, amountMinor: number, reason: string) {
    const p = orThrow(await this.prisma.payment.findUnique({ where: { id: paymentId } }), 'Payment');
    const refundable = p.amountMinor - p.refundedMinor;
    if (amountMinor <= 0 || amountMinor > refundable) throw new BadRequestException(`Refundable amount is ${refundable}`);
    const to: PaymentStatusT = amountMinor === refundable ? 'refunded' : 'partially_refunded';
    assertTransition(PaymentStatus, p.status as PaymentStatusT, to);
    await this.hub.payments.refund(p.providerToken!, amountMinor);
    const feeShare = Math.floor((amountMinor * PLATFORM_FEE_BPS[p.purpose as PaymentPurpose]) / 10000);
    const out = await this.prisma.$transaction(async (tx) => {
      const refund = await tx.refund.create({ data: { paymentId: p.id, amountMinor, reason } });
      const u = await tx.payment.update({ where: { id: p.id }, data: { status: to, refundedMinor: { increment: amountMinor } } });
      await this.ledger.post(tx, {
        description: `Refund ${refund.id} of ${p.reference}`,
        sourceType: 'refund',
        sourceId: refund.id,
        lines: [
          { accountCode: p.payeeOrgId ? `org:${p.payeeOrgId}` : 'platform:provider_payable', debitMinor: amountMinor - feeShare, creditMinor: 0 },
          { accountCode: 'platform:revenue', debitMinor: feeShare, creditMinor: 0 },
          { accountCode: 'platform:gateway_clearing', debitMinor: 0, creditMinor: amountMinor },
        ],
      });
      if (to === 'refunded' && p.purpose === 'consultation') await tx.appointment.update({ where: { id: p.purposeId }, data: { paymentStatus: 'refunded' } });
      await this.events.emit('payment.refunded', { paymentId: p.id, refundId: refund.id, amountMinor, refundedTotalMinor: u.refundedMinor, originalMinor: p.amountMinor, full: to === 'refunded' }, tx);
      return { refund, payment: u };
    });
    await this.audit.log(user.id, 'payment.refunded', 'Payment', p.id, { amountMinor, reason });
    await this.notifications.notify(p.payerUserId, { type: 'refund', title: 'Refund processed', body: `${(amountMinor / 100).toLocaleString('en-BD')} BDT refunded for ${p.reference}.`, channels: ['in_app', 'sms'] });
    return out;
  }

  mine(user: AuthUser) {
    return this.prisma.payment.findMany({ where: { payerUserId: user.id }, include: { refunds: true }, orderBy: { createdAt: 'desc' } });
  }

  list(filter: { status?: string; purpose?: string }) {
    return this.prisma.payment.findMany({ where: { ...(filter.status ? { status: filter.status } : {}), ...(filter.purpose ? { purpose: filter.purpose } : {}) }, include: { refunds: true }, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  /** Reconciliation: gateway clearing must equal net collected; every payment must have exactly one journal entry. */
  async reconcile() {
    const [agg, succeeded] = await Promise.all([
      this.prisma.payment.aggregate({ where: { status: { in: ['succeeded', 'partially_refunded', 'refunded'] } }, _sum: { amountMinor: true, refundedMinor: true } }),
      this.prisma.payment.findMany({ where: { status: { in: ['succeeded', 'partially_refunded', 'refunded'] } }, select: { id: true, reference: true } }),
    ]);
    const entries = await this.prisma.journalEntry.groupBy({ by: ['sourceId'], where: { sourceType: 'payment' }, _count: { _all: true } });
    const counts = new Map(entries.map((e) => [e.sourceId, e._count._all]));
    const unposted = succeeded.filter((p) => counts.get(p.id) !== 1).map((p) => p.reference);
    const netCollected = (agg._sum.amountMinor ?? 0) - (agg._sum.refundedMinor ?? 0);
    const clearing = await this.ledger.balance('platform:gateway_clearing');
    const payoutsPaid = await this.prisma.payoutRequest.aggregate({ where: { status: 'paid' }, _sum: { netMinor: true } });
    const expectedClearing = netCollected - (payoutsPaid._sum.netMinor ?? 0);
    return { netCollectedMinor: netCollected, payoutsNetMinor: payoutsPaid._sum.netMinor ?? 0, gatewayClearingMinor: clearing, matches: clearing === expectedClearing && unposted.length === 0, unpostedPayments: unposted };
  }
}
