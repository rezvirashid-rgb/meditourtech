import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { assertTransition, QuotationStatus, QuotationStatusT, QuoteComparison, QuoteComparisonT, toBdtMinor, formatMoney } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';
import { AgentsService } from '../ai/agents.service';
import { CasesService } from './cases.service';

export interface SubmitQuoteInput {
  currency: string;
  items: { description: string; amountMinor: number }[];
  lengthOfStayDays?: number;
  inclusions: string[];
  exclusions: string[];
  doctorName?: string;
  assessment?: string;
  validDays: number;
}

const DEFAULT_TRAVEL_CHECKLIST = ['visa', 'flight', 'hotel', 'airport_transfer', 'interpreter'];

@Injectable()
export class QuotationsService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private notifications: NotificationsService,
    private audit: AuditService,
    private agents: AgentsService,
    private cases: CasesService,
  ) {}

  /**
   * Ask hospitals to quote. Called by a case manager/agent directly, or by the Case Coordinator
   * agent's `request_quotations` tool after a human approved it.
   */
  async request(actorId: string, caseId: string, hospitalIds: string[], note?: string) {
    if (!hospitalIds.length) throw new BadRequestException('Choose at least one hospital');
    const c = orThrow(await this.prisma.medicalTourismCase.findUnique({ where: { id: caseId } }), 'Case');
    const hospitals = await this.prisma.hospital.findMany({ where: { id: { in: hospitalIds }, org: { verificationStatus: 'verified' } }, include: { org: { select: { name: true } } } });
    if (hospitals.length !== new Set(hospitalIds).size) throw new BadRequestException('Unknown or unverified hospital');

    const created = await this.prisma.$transaction(async (tx) => {
      // bring the case into quotes_requested along the state machine
      if (c.status === 'submitted' || c.status === 'docs_pending') await this.cases.systemTransition(tx, c.id, 'under_review', actorId, 'Case reviewed for quotation');
      const out = [];
      for (const h of hospitals) {
        const q = await tx.quotation.upsert({
          where: { caseId_hospitalId: { caseId: c.id, hospitalId: h.id } },
          update: {},
          create: { caseId: c.id, hospitalId: h.id, requestedById: actorId, assessment: null },
        });
        out.push(q);
        if (c.shareConsentAt) await this.cases.grantHospitalConsent(tx, c, h.orgId);
        await this.events.emit('quotation.requested', { quotationId: q.id, caseId: c.id, hospitalId: h.id }, tx);
      }
      await this.cases.systemTransition(tx, c.id, 'quotes_requested', actorId, `Quotations requested from ${hospitals.map((h) => h.org.name).join(', ')}${note ? ` — ${note}` : ''}`);
      return out;
    });
    for (const h of hospitals) {
      const members = await this.prisma.membership.findMany({ where: { orgId: h.orgId }, select: { userId: true } });
      await this.notifications.notifyMany(
        members.map((m) => m.userId),
        { type: 'quotation_requested', title: `New quotation request ${c.reference}`, body: `${c.specialty}: ${c.title}`, link: `/app/hospital/cases/${c.id}`, channels: ['in_app', 'email'] },
      );
    }
    await this.audit.log(actorId, 'quotation.requested', 'MedicalTourismCase', c.id, { hospitalIds });
    return created;
  }

  async requestByUser(user: AuthUser, caseId: string, hospitalIds: string[], note?: string) {
    const { c } = await this.cases.load(user, caseId, ['staff', 'manager', 'agency']);
    return this.request(user.id, c.id, hospitalIds, note);
  }

  /** Hospital officer submits a quotation. */
  async submit(user: AuthUser, quotationId: string, input: SubmitQuoteInput) {
    const q = orThrow(await this.prisma.quotation.findUnique({ where: { id: quotationId }, include: { hospital: true, case: true } }), 'Quotation');
    if (!user.orgIds.includes(q.hospital.orgId)) throw new ForbiddenException('Not your hospital');
    assertTransition(QuotationStatus, q.status as QuotationStatusT, 'submitted');
    if (!input.items.length) throw new BadRequestException('At least one line item is required');
    const totalMinor = input.items.reduce((s, i) => s + i.amountMinor, 0);

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.quotation.update({
        where: { id: q.id },
        data: {
          status: 'submitted',
          currency: input.currency,
          items: input.items,
          totalMinor,
          lengthOfStayDays: input.lengthOfStayDays,
          inclusions: input.inclusions,
          exclusions: input.exclusions,
          doctorName: input.doctorName,
          assessment: input.assessment,
          validUntil: new Date(Date.now() + input.validDays * 86400_000),
          submittedById: user.id,
          submittedAt: new Date(),
        },
      });
      if (q.case.status === 'quotes_requested') await this.cases.systemTransition(tx, q.caseId, 'quotes_received', user.id, 'First quotation received');
      else await tx.caseEvent.create({ data: { caseId: q.caseId, actorId: user.id, type: 'quote_received', message: 'Quotation received' } });
      await this.events.emit('quotation.received', { quotationId: q.id, caseId: q.caseId, hospitalId: q.hospitalId, totalMinor, currency: input.currency }, tx);
      return u;
    });
    await this.cases.notifyParties(q.case, `New quotation for ${q.case.reference}`, `${formatMoney(totalMinor, input.currency)} — open the case to compare.`, user.id);
    return updated;
  }

  /** Normalised comparison matrix + Quotation Analyst narrative. */
  async compare(user: AuthUser, caseId: string) {
    const { c, access } = await this.cases.load(user, caseId, ['owner', 'staff', 'manager', 'agency', 'referrer']);
    const quotes = await this.prisma.quotation.findMany({
      where: { caseId: c.id, status: { in: ['submitted', 'accepted'] } },
      include: { hospital: { select: { id: true, slug: true, country: true, city: true, accreditations: true, rating: true, org: { select: { name: true } } } } },
    });
    const rows = quotes.map((q) => ({
      quotationId: q.id,
      hospital: { id: q.hospital.id, name: q.hospital.org.name, slug: q.hospital.slug, country: q.hospital.country, city: q.hospital.city, accreditations: q.hospital.accreditations, rating: q.hospital.rating },
      status: q.status,
      currency: q.currency!,
      totalMinor: q.totalMinor!,
      indicativeBdtMinor: toBdtMinor(q.totalMinor ?? 0, q.currency ?? 'BDT'),
      lengthOfStayDays: q.lengthOfStayDays,
      inclusions: q.inclusions,
      exclusions: q.exclusions,
      doctorName: q.doctorName,
      assessment: q.assessment,
      validUntil: q.validUntil,
      expired: !!q.validUntil && q.validUntil < new Date(),
      items: q.items,
    }));
    const lowest = rows.length ? Math.min(...rows.map((r) => r.indicativeBdtMinor)) : 0;
    const matrix = rows.map((r) => ({ ...r, lowestPrice: r.indicativeBdtMinor === lowest, vsLowestPct: lowest ? Math.round(((r.indicativeBdtMinor - lowest) / lowest) * 100) : 0 }));
    const allInclusions = [...new Set(rows.flatMap((r) => r.inclusions))];

    let analysis: (QuoteComparisonT & { runId: string; simulated: boolean }) | null = null;
    if (rows.length >= 2) {
      const simulate = (): QuoteComparisonT => ({
        narrative: `[SIMULATED AI] ${rows.length} quotations received. Indicative totals range from ${formatMoney(lowest)} to ${formatMoney(Math.max(...rows.map((r) => r.indicativeBdtMinor)))}. Compare what is included — a lower total can exclude items such as medicines, implants or extra hospital days.`,
        keyDifferences: allInclusions.filter((inc) => rows.some((r) => !r.inclusions.includes(inc))).map((inc) => `"${inc}" is included by ${rows.filter((r) => r.inclusions.includes(inc)).map((r) => r.hospital.name).join(', ')} only`),
        questionsToAsk: ['What happens to the price if I need to stay longer?', 'Are implants, medicines and follow-up visits included?', 'Can I have a video consultation with the treating doctor before travelling?', 'What is the refund policy if treatment is postponed?'],
      });
      const res = await this.agents.runStructured(
        'quotation_analyst',
        { trigger: 'user', actorUserId: user.id, subjectType: 'MedicalTourismCase', subjectId: c.id, inputSummary: `${rows.length} quotes` },
        { content: [{ type: 'text', text: `Treatment: ${c.title} (${c.specialty}). Quotations (indicative BDT conversions):\n${JSON.stringify(matrix.map(({ items, ...r }) => r), null, 2)}` }], schema: QuoteComparison, simulate },
      );
      analysis = { ...res.output, runId: res.runId, simulated: res.simulated };
    }
    return { caseId: c.id, reference: c.reference, access, matrix, allInclusions, analysis, fxNote: 'BDT values use indicative exchange rates for comparison only; the hospital invoice currency applies.' };
  }

  /** The patient (only) chooses a hospital. Creates a pending treatment booking. */
  async select(user: AuthUser, caseId: string, quotationId: string) {
    const { c } = await this.cases.load(user, caseId, ['owner']);
    const q = orThrow(await this.prisma.quotation.findFirst({ where: { id: quotationId, caseId: c.id } }), 'Quotation');
    assertTransition(QuotationStatus, q.status as QuotationStatusT, 'accepted');
    if (q.validUntil && q.validUntil < new Date()) throw new BadRequestException('This quotation has expired — ask for a refreshed quote');

    await this.prisma.$transaction(async (tx) => {
      await tx.quotation.update({ where: { id: q.id }, data: { status: 'accepted' } });
      await tx.quotation.updateMany({ where: { caseId: c.id, id: { not: q.id }, status: { in: ['requested', 'submitted'] } }, data: { status: 'declined' } });
      if (c.status === 'quotes_received') await this.cases.systemTransition(tx, c.id, 'patient_deciding', user.id, 'Patient reviewing quotations');
      await this.cases.systemTransition(tx, c.id, 'hospital_selected', user.id, 'Patient selected a hospital');
      await tx.medicalTourismCase.update({ where: { id: c.id }, data: { selectedQuotationId: q.id } });
      await tx.treatmentBooking.create({
        data: {
          caseId: c.id,
          quotationId: q.id,
          totalMinor: q.totalMinor ?? 0,
          currency: q.currency ?? 'BDT',
          travelItems: { create: DEFAULT_TRAVEL_CHECKLIST.map((type) => ({ type })) },
        },
      });
      await this.events.emit('quotation.accepted', { quotationId: q.id, caseId: c.id, hospitalId: q.hospitalId, totalMinor: q.totalMinor, currency: q.currency }, tx);
    });
    await this.audit.log(user.id, 'quotation.accepted', 'Quotation', q.id);
    const hospital = await this.prisma.hospital.findUniqueOrThrow({ where: { id: q.hospitalId } });
    const members = await this.prisma.membership.findMany({ where: { orgId: hospital.orgId }, select: { userId: true } });
    await this.notifications.notifyMany(members.map((m) => m.userId), { type: 'quotation_accepted', title: `Quotation accepted — ${c.reference}`, body: 'The patient selected your hospital. Coordinate admission dates with the case manager.', link: `/app/hospital/cases/${c.id}` });
    return this.cases.get(user, c.id);
  }

  async withdraw(user: AuthUser, quotationId: string) {
    const q = orThrow(await this.prisma.quotation.findUnique({ where: { id: quotationId }, include: { hospital: true } }), 'Quotation');
    if (!user.orgIds.includes(q.hospital.orgId)) throw new ForbiddenException();
    assertTransition(QuotationStatus, q.status as QuotationStatusT, 'withdrawn');
    return this.prisma.quotation.update({ where: { id: q.id }, data: { status: 'withdrawn' } });
  }

  async updateTravelItem(user: AuthUser, caseId: string, itemId: string, patch: { status?: string; details?: string; dueDate?: Date }) {
    const { c } = await this.cases.load(user, caseId, ['owner', 'staff', 'manager', 'agency']);
    const item = orThrow(await this.prisma.travelItem.findFirst({ where: { id: itemId, booking: { caseId: c.id } } }), 'Travel item');
    return this.prisma.travelItem.update({ where: { id: item.id }, data: patch });
  }
}
