import { Body, Controller, Get, Module, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { LeadStatus, PayoutStatus, QUALIFYING_EVENT_TYPES, PARTNER_CATEGORIES } from '@medtour/shared';
import { CurrentUser, Public, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { FinanceModule } from '../finance/finance.module';
import { PartnersService } from './partners.service';
import { CommissionsService } from './commissions.service';

const LeadIn = z.object({
  fullName: z.string().min(2).max(120),
  phone: z.string().min(6).max(20),
  email: z.string().email().optional(),
  interest: z.string().min(2).max(200),
  notes: z.string().max(2000).optional(),
  affiliateCode: z.string().optional(),
});
const LeadPatch = z.object({ status: z.enum(LeadStatus.states).optional(), assignedToId: z.string().optional(), notes: z.string().max(2000).optional() });
const Click = z.object({ channel: z.enum(['link', 'qr', 'widget', 'api']).default('link'), landingPath: z.string().max(300).optional() });
const Decide = z.object({ ids: z.array(z.string()).min(1), to: z.enum(['approved', 'rejected']) });
const PayoutIn = z.object({ method: z.enum(['bank', 'bkash', 'nagad']), destination: z.string().min(6).max(40) });
const PayoutMove = z.object({ to: z.enum(PayoutStatus.states) });
const Rule = z.object({
  id: z.string().optional(),
  name: z.string().min(3),
  eventType: z.enum(QUALIFYING_EVENT_TYPES),
  hospitalId: z.string().nullable().optional(),
  partnerCategory: z.enum(PARTNER_CATEGORIES).nullable().optional(),
  country: z.string().nullable().optional(),
  validFrom: z.coerce.date().nullable().optional(),
  validTo: z.coerce.date().nullable().optional(),
  basis: z.enum(['percent', 'flat']),
  poolBps: z.number().int().nullable().optional(),
  flatMinor: z.number().int().nullable().optional(),
  capMinor: z.number().int().nullable().optional(),
  levelSplitsBps: z.array(z.number().int().min(0)).min(1).max(5),
  priority: z.number().int().default(0),
  active: z.boolean().default(true),
});
const Preview = z.object({ affiliateCode: z.string(), eventType: z.string(), amountMinor: z.number().int().positive(), hospitalId: z.string().optional() });

@ApiTags('partners')
@ApiBearerAuth()
@Controller()
class PartnersController {
  constructor(private partners: PartnersService, private commissions: CommissionsService) {}

  // ── public attribution ──
  @Public()
  @Post('r/:code/click')
  click(@Param('code') code: string, @Body(new ZodPipe(Click)) b: z.infer<typeof Click>) {
    return this.partners.click(code, b.channel, b.landingPath);
  }

  /** Public enquiry form (optionally attributed with ?ref code). */
  @Public()
  @Post('leads/public')
  publicLead(@Body(new ZodPipe(LeadIn)) b: z.infer<typeof LeadIn>) {
    return this.partners.createLead(null, { ...b, source: b.affiliateCode ? 'affiliate_link' : 'web_form' });
  }

  @RequirePerms('leads.create')
  @Post('leads')
  lead(@CurrentUser() u: AuthUser, @Body(new ZodPipe(LeadIn)) b: z.infer<typeof LeadIn>) {
    return this.partners.createLead(u, b);
  }

  @RequirePerms('leads.read.own', 'leads.read.all')
  @Get('leads')
  leads(@CurrentUser() u: AuthUser, @Query('status') status?: string) {
    return this.partners.listLeads(u, { status });
  }

  @RequirePerms('leads.read.own', 'leads.read.all')
  @Patch('leads/:id')
  updateLead(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(LeadPatch)) b: z.infer<typeof LeadPatch>) {
    return this.partners.updateLead(u, id, b);
  }

  // ── affiliate portal ──
  @RequirePerms('commissions.read.own')
  @Get('affiliates/me')
  me(@CurrentUser() u: AuthUser) {
    return this.partners.me(u);
  }

  @RequirePerms('commissions.read.own')
  @Get('affiliates/me/network')
  network(@CurrentUser() u: AuthUser) {
    return this.partners.network(u);
  }

  @RequirePerms('commissions.read.own')
  @Get('affiliates/me/wallet')
  wallet(@CurrentUser() u: AuthUser) {
    return this.commissions.wallet(u);
  }

  @RequirePerms('wallet.withdraw')
  @Post('affiliates/me/payouts')
  payout(@CurrentUser() u: AuthUser, @Body(new ZodPipe(PayoutIn)) b: z.infer<typeof PayoutIn>) {
    return this.commissions.requestPayout(u, b);
  }

  // ── agency ──
  @RequirePerms('leads.create')
  @Get('agency/overview')
  agency(@CurrentUser() u: AuthUser) {
    return this.partners.agencyOverview(u);
  }

  // ── ops & finance ──
  @RequirePerms('verifications.process')
  @Get('partners/relationships/pending')
  pending() {
    return this.partners.pendingRelationships();
  }

  @RequirePerms('verifications.process')
  @Post('partners/relationships/:id/decide')
  approveRel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(z.object({ approve: z.boolean() }))) b: { approve: boolean }) {
    return this.partners.approveRelationship(u, id, b.approve);
  }

  @RequirePerms('commissions.approve', 'ledger.read')
  @Get('commissions')
  list(@Query('status') status?: string, @Query('affiliateId') affiliateId?: string) {
    return this.commissions.list({ status, affiliateId });
  }

  @RequirePerms('commissions.approve')
  @Post('commissions/decide')
  decide(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Decide)) b: z.infer<typeof Decide>) {
    return this.commissions.decide(u, b.ids, b.to);
  }

  /** Runs the earn job now. holdDays=0 is for demos; production uses the configured refund hold. */
  @RequirePerms('commissions.approve')
  @Post('commissions/earn-due')
  earn(@Query('holdDays') holdDays?: string) {
    return this.commissions.earnDue(holdDays !== undefined ? Number(holdDays) : undefined);
  }

  @RequirePerms('commissions.configure', 'commissions.approve')
  @Get('commission-rules')
  rules() {
    return this.commissions.listRules();
  }

  @RequirePerms('commissions.configure')
  @Put('commission-rules')
  saveRule(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Rule)) b: z.infer<typeof Rule>) {
    return this.commissions.upsertRule(u, b);
  }

  @RequirePerms('commissions.configure')
  @Post('commission-rules/preview')
  preview(@Body(new ZodPipe(Preview)) b: z.infer<typeof Preview>) {
    return this.commissions.preview(b);
  }

  @RequirePerms('payouts.process')
  @Get('payouts')
  payouts(@Query('status') status?: string) {
    return this.commissions.payouts(status);
  }

  @RequirePerms('payouts.process')
  @Post('payouts/:id/status')
  move(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(PayoutMove)) b: z.infer<typeof PayoutMove>) {
    return this.commissions.processPayout(u, id, b.to);
  }
}

@Module({
  imports: [FinanceModule],
  controllers: [PartnersController],
  providers: [PartnersService, CommissionsService],
  exports: [PartnersService],
})
export class PartnersModule {}
