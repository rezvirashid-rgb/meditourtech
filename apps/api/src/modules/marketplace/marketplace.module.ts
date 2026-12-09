import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApplicationStatus, ApplicationStatusT, assertTransition, calculateEmi, estimatePremium, indicativeEligibility, INDICATIVE_DISCLAIMER } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import { AuditService } from '../../core/audit.service';
import { CurrentUser, Public, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { orThrow } from '../../core/util';
import { CasesService } from '../tourism/cases.service';
import { TourismModule } from '../tourism/tourism.module';

const PLATFORM_ROLE_NOTE =
  'MedTour is a marketplace and facilitator only. It is not an insurer or a lender; all underwriting, approval and disbursement decisions are made by the partner.';

function age(dob?: Date | null) {
  return dob ? Math.floor((Date.now() - dob.getTime()) / (365.25 * 86400_000)) : 35;
}

@Injectable()
class MarketplaceService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private notifications: NotificationsService,
    private audit: AuditService,
    private cases: CasesService,
  ) {}

  private async me(user: AuthUser) {
    return orThrow(await this.prisma.patientProfile.findUnique({ where: { userId: user.id } }), 'Patient profile');
  }

  private async notifyOrg(orgId: string, title: string, body: string, link: string) {
    const members = await this.prisma.membership.findMany({ where: { orgId }, select: { userId: true } });
    await this.notifications.notifyMany(members.map((m) => m.userId), { type: 'marketplace', title, body, link, channels: ['in_app', 'email'] });
  }

  /** Patient consent for the partner to view their records for this application. */
  private async consentFor(tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0], patientId: string, orgId: string, purpose: 'insurance' | 'financing') {
    return tx.consent.create({ data: { patientId, granteeOrgId: orgId, scopes: ['records.read', 'profile.read'], purpose, expiresAt: new Date(Date.now() + 60 * 86400_000) } });
  }

  // ───────── insurance ─────────

  insuranceProducts(q: { type?: string; abroad?: boolean }) {
    return this.prisma.insuranceProduct.findMany({
      where: { active: true, ...(q.type ? { type: q.type } : {}), ...(q.abroad ? { coversAbroad: true } : {}) },
      include: { provider: { include: { org: { select: { name: true } } } } },
    });
  }

  async quote(productId: string, input: { age: number; members: number; coverageMinor?: number }) {
    const p = orThrow(await this.prisma.insuranceProduct.findUnique({ where: { id: productId } }), 'Product');
    if (input.age < p.minAge || input.age > p.maxAge) return { eligible: false, reason: `Age must be between ${p.minAge} and ${p.maxAge}`, note: PLATFORM_ROLE_NOTE };
    const coverage = input.coverageMinor ?? p.coverageMinor;
    return { eligible: true, productId, coverageMinor: coverage, indicativeAnnualPremiumMinor: estimatePremium({ baseAnnualMinor: p.baseAnnualPremiumMinor, age: input.age, members: input.members, coverageMinor: coverage, baseCoverageMinor: p.coverageMinor }), note: 'Indicative premium. The insurer sets the final premium after underwriting. ' + PLATFORM_ROLE_NOTE };
  }

  async applyInsurance(user: AuthUser, input: { productId: string; members: number; shareRecords: boolean }) {
    const patient = await this.me(user);
    const p = orThrow(await this.prisma.insuranceProduct.findUnique({ where: { id: input.productId }, include: { provider: true } }), 'Product');
    const q = await this.quote(p.id, { age: age(patient.dateOfBirth), members: input.members });
    if (!q.eligible) throw new BadRequestException(q.reason);
    const app = await this.prisma.$transaction(async (tx) => {
      const consent = input.shareRecords ? await this.consentFor(tx, patient.id, p.provider.orgId, 'insurance') : null;
      const a = await tx.insuranceApplication.create({ data: { productId: p.id, patientId: patient.id, members: input.members, quotedPremiumMinor: q.indicativeAnnualPremiumMinor!, status: 'submitted', consentId: consent?.id } });
      await this.events.emit('insurance.application_submitted', { applicationId: a.id, productId: p.id, orgId: p.provider.orgId }, tx);
      return a;
    });
    await this.notifyOrg(p.provider.orgId, 'New insurance application', `${p.name} — ${input.members} member(s)`, `/app/insurer/applications/${app.id}`);
    return { ...app, note: PLATFORM_ROLE_NOTE };
  }

  // ───────── financing ─────────

  loanProducts() {
    return this.prisma.loanProduct.findMany({ where: { active: true }, include: { bank: { include: { org: { select: { name: true } } } } } });
  }

  async eligibility(input: { productId: string; amountMinor: number; months: number; monthlyIncomeMinor: number; existingEmiMinor: number }) {
    const p = orThrow(await this.prisma.loanProduct.findUnique({ where: { id: input.productId } }), 'Loan product');
    const months = Math.min(Math.max(input.months, p.minMonths), p.maxMonths);
    const emi = calculateEmi(input.amountMinor, p.annualRatePercent, months);
    const elig = indicativeEligibility({ monthlyIncomeMinor: input.monthlyIncomeMinor, existingEmiMinor: input.existingEmiMinor, annualRatePercent: p.annualRatePercent, months, productMaxMinor: p.maxAmountMinor });
    return {
      productId: p.id,
      annualRatePercent: p.annualRatePercent,
      months,
      ...emi,
      ...elig,
      withinProductLimits: input.amountMinor >= p.minAmountMinor && input.amountMinor <= p.maxAmountMinor,
      likelyAffordable: input.amountMinor <= elig.indicativeMaxPrincipalMinor,
      requirements: p.requirements,
      disclaimer: INDICATIVE_DISCLAIMER,
      note: PLATFORM_ROLE_NOTE,
    };
  }

  async applyLoan(user: AuthUser, input: { productId: string; amountMinor: number; months: number; monthlyIncomeMinor: number; employer?: string; caseId?: string; shareRecords: boolean }) {
    const patient = await this.me(user);
    const p = orThrow(await this.prisma.loanProduct.findUnique({ where: { id: input.productId }, include: { bank: true } }), 'Loan product');
    if (input.amountMinor < p.minAmountMinor || input.amountMinor > p.maxAmountMinor) throw new BadRequestException('Amount outside this product’s limits');
    if (input.months < p.minMonths || input.months > p.maxMonths) throw new BadRequestException('Tenure outside this product’s limits');
    if (input.caseId) await this.cases.load(user, input.caseId, ['owner']);
    const app = await this.prisma.$transaction(async (tx) => {
      const consent = input.shareRecords ? await this.consentFor(tx, patient.id, p.bank.orgId, 'financing') : null;
      const a = await tx.loanApplication.create({ data: { productId: p.id, patientId: patient.id, caseId: input.caseId, amountMinor: input.amountMinor, months: input.months, monthlyIncomeMinor: input.monthlyIncomeMinor, employer: input.employer, status: 'submitted', consentId: consent?.id } });
      if (input.caseId) {
        const c = await tx.medicalTourismCase.findUniqueOrThrow({ where: { id: input.caseId } });
        if (c.status === 'hospital_selected') await this.cases.systemTransition(tx, c.id, 'financing', user.id, `Loan application submitted to ${p.name}`);
      }
      await this.events.emit('loan.application_submitted', { applicationId: a.id, productId: p.id, orgId: p.bank.orgId }, tx);
      return a;
    });
    await this.notifyOrg(p.bank.orgId, 'New loan application', `${p.name}: ${(input.amountMinor / 100).toLocaleString('en-BD')} BDT / ${input.months} months`, `/app/bank/applications/${app.id}`);
    return { ...app, note: PLATFORM_ROLE_NOTE };
  }

  async myApplications(user: AuthUser) {
    const patient = await this.me(user);
    const [insurance, loans] = await Promise.all([
      this.prisma.insuranceApplication.findMany({ where: { patientId: patient.id }, include: { product: { include: { provider: { include: { org: { select: { name: true } } } } } } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.loanApplication.findMany({ where: { patientId: patient.id }, include: { product: { include: { bank: { include: { org: { select: { name: true } } } } } } }, orderBy: { createdAt: 'desc' } }),
    ]);
    return { insurance, loans };
  }

  // ───────── partner (insurer / bank) side ─────────

  async partnerQueue(user: AuthUser) {
    const orgIds = user.orgIds.length ? user.orgIds : ['-'];
    const patientSel = { select: { id: true, gender: true, dateOfBirth: true, city: true, user: { select: { fullName: true } } } };
    const [insurance, loans] = await Promise.all([
      this.prisma.insuranceApplication.findMany({ where: { product: { provider: { orgId: { in: orgIds } } } }, include: { product: true, patient: patientSel }, orderBy: { createdAt: 'desc' } }),
      this.prisma.loanApplication.findMany({ where: { product: { bank: { orgId: { in: orgIds } } } }, include: { product: true, patient: patientSel }, orderBy: { createdAt: 'desc' } }),
    ]);
    return { insurance, loans };
  }

  async decideInsurance(user: AuthUser, id: string, to: ApplicationStatusT, input: { note?: string; premiumMinor?: number }) {
    const a = orThrow(await this.prisma.insuranceApplication.findUnique({ where: { id }, include: { product: { include: { provider: true } }, patient: true } }), 'Application');
    if (!user.orgIds.includes(a.product.provider.orgId)) throw new ForbiddenException('Not your product');
    if (to === 'issued') throw new BadRequestException('Policies are issued automatically after the premium is paid');
    assertTransition(ApplicationStatus, a.status as ApplicationStatusT, to);
    const out = await this.prisma.$transaction(async (tx) => {
      const u = await tx.insuranceApplication.update({ where: { id }, data: { status: to, decisionNote: input.note, ...(input.premiumMinor ? { quotedPremiumMinor: input.premiumMinor } : {}) } });
      await this.events.emit('insurance.application_decided', { applicationId: id, status: to, orgId: a.product.provider.orgId }, tx);
      return u;
    });
    await this.audit.log(user.id, `insurance.${to}`, 'InsuranceApplication', id);
    await this.notifications.notify(a.patient.userId, { type: 'insurance', title: `Insurance application: ${to.replace('_', ' ')}`, body: input.note ?? a.product.name, link: '/app/patient/insurance', channels: ['in_app', 'sms'] });
    return out;
  }

  async decideLoan(user: AuthUser, id: string, to: ApplicationStatusT, input: { note?: string; approvedAmountMinor?: number }) {
    const a = orThrow(await this.prisma.loanApplication.findUnique({ where: { id }, include: { product: { include: { bank: true } }, patient: true } }), 'Application');
    if (!user.orgIds.includes(a.product.bank.orgId)) throw new ForbiddenException('Not your product');
    assertTransition(ApplicationStatus, a.status as ApplicationStatusT, to);
    if (to === 'approved' && !input.approvedAmountMinor) throw new BadRequestException('approvedAmountMinor is required');
    const out = await this.prisma.$transaction(async (tx) => {
      const u = await tx.loanApplication.update({
        where: { id },
        data: { status: to, decisionNote: input.note, ...(to === 'approved' ? { approvedAmountMinor: input.approvedAmountMinor } : {}), ...(to === 'disbursed' ? { disbursedAt: new Date() } : {}) },
      });
      await this.events.emit('loan.application_decided', { applicationId: id, status: to, orgId: a.product.bank.orgId, patientUserId: a.patient.userId, amountMinor: u.approvedAmountMinor ?? a.amountMinor }, tx);
      return u;
    });
    await this.audit.log(user.id, `loan.${to}`, 'LoanApplication', id);
    await this.notifications.notify(a.patient.userId, { type: 'loan', title: `Loan application: ${to.replace('_', ' ')}`, body: input.note ?? a.product.name, link: '/app/patient/financing', channels: ['in_app', 'sms'] });
    return out;
  }
}

const Quote = z.object({ age: z.coerce.number().int().min(0).max(100), members: z.coerce.number().int().min(1).max(10).default(1), coverageMinor: z.coerce.number().int().positive().optional() });
const ApplyIns = z.object({ productId: z.string(), members: z.number().int().min(1).max(10).default(1), shareRecords: z.boolean().default(false) });
const Elig = z.object({ productId: z.string(), amountMinor: z.number().int().positive(), months: z.number().int().positive(), monthlyIncomeMinor: z.number().int().positive(), existingEmiMinor: z.number().int().min(0).default(0) });
const ApplyLoan = z.object({ productId: z.string(), amountMinor: z.number().int().positive(), months: z.number().int().positive(), monthlyIncomeMinor: z.number().int().positive(), employer: z.string().optional(), caseId: z.string().optional(), shareRecords: z.boolean().default(false) });
const DecideIns = z.object({ to: z.enum(ApplicationStatus.states), note: z.string().max(1000).optional(), premiumMinor: z.number().int().positive().optional() });
const DecideLoan = z.object({ to: z.enum(ApplicationStatus.states), note: z.string().max(1000).optional(), approvedAmountMinor: z.number().int().positive().optional() });

@ApiTags('marketplace')
@ApiBearerAuth()
@Controller()
class MarketplaceController {
  constructor(private svc: MarketplaceService) {}

  @Public()
  @Get('insurance/products')
  insProducts(@Query('type') type?: string, @Query('abroad') abroad?: string) {
    return this.svc.insuranceProducts({ type, abroad: abroad === 'true' });
  }

  @Public()
  @Get('insurance/products/:id/quote')
  quote(@Param('id') id: string, @Query(new ZodPipe(Quote)) q: z.infer<typeof Quote>) {
    return this.svc.quote(id, q);
  }

  @RequirePerms('insurance.apply')
  @Post('insurance/applications')
  applyIns(@CurrentUser() u: AuthUser, @Body(new ZodPipe(ApplyIns)) b: z.infer<typeof ApplyIns>) {
    return this.svc.applyInsurance(u, b);
  }

  @Public()
  @Get('financing/products')
  loanProducts() {
    return this.svc.loanProducts();
  }

  @Public()
  @Post('financing/eligibility')
  eligibility(@Body(new ZodPipe(Elig)) b: z.infer<typeof Elig>) {
    return this.svc.eligibility(b);
  }

  @RequirePerms('financing.apply')
  @Post('financing/applications')
  applyLoan(@CurrentUser() u: AuthUser, @Body(new ZodPipe(ApplyLoan)) b: z.infer<typeof ApplyLoan>) {
    return this.svc.applyLoan(u, b);
  }

  @Get('marketplace/applications/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.myApplications(u);
  }

  @RequirePerms('insurance.decide', 'financing.decide')
  @Get('marketplace/partner/applications')
  queue(@CurrentUser() u: AuthUser) {
    return this.svc.partnerQueue(u);
  }

  @RequirePerms('insurance.decide')
  @Post('insurance/applications/:id/decide')
  decideIns(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(DecideIns)) b: z.infer<typeof DecideIns>) {
    return this.svc.decideInsurance(u, id, b.to, b);
  }

  @RequirePerms('financing.decide')
  @Post('financing/applications/:id/decide')
  decideLoan(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(DecideLoan)) b: z.infer<typeof DecideLoan>) {
    return this.svc.decideLoan(u, id, b.to, b);
  }
}

@Module({ imports: [TourismModule], controllers: [MarketplaceController], providers: [MarketplaceService] })
export class MarketplaceModule {}
