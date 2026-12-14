import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CaseStatus, DESTINATIONS } from '@medtour/shared';
import { CurrentUser, Public, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { AiModule } from '../ai/ai.module';
import { HospitalsService } from './hospitals.service';
import { CasesService } from './cases.service';
import { QuotationsService } from './quotations.service';
import { CoordinatorService } from './coordinator.service';
import { CompanionsService } from './companions.service';

const HospitalSearch = z.object({ q: z.string().optional(), country: z.string().optional(), specialty: z.string().optional(), accreditation: z.string().optional(), treatment: z.string().optional() });
const HospitalPatch = z.object({
  description: z.string().optional(),
  city: z.string().optional(),
  accreditations: z.array(z.string()).optional(),
  specialties: z.array(z.string()).optional(),
  beds: z.number().int().optional(),
  languages: z.array(z.string()).optional(),
  intlServices: z.array(z.string()).optional(),
  imageUrl: z.string().url().optional(),
  responseHours: z.number().int().min(1).max(240).optional(),
});
const Department = z.object({ id: z.string().optional(), name: z.string().min(2), headDoctor: z.string().optional() });
const Package = z.object({
  id: z.string().optional(),
  treatmentSlug: z.string().optional(),
  treatmentName: z.string().optional(),
  specialty: z.string().optional(),
  name: z.string().min(2),
  priceMinMinor: z.number().int().positive(),
  priceMaxMinor: z.number().int().positive(),
  currency: z.string().length(3),
  lengthOfStayDays: z.number().int().min(0),
  inclusions: z.array(z.string()).default([]),
  exclusions: z.array(z.string()).default([]),
  active: z.boolean().optional(),
});
const CreateCase = z.object({
  patientId: z.string().optional(),
  title: z.string().min(3).max(200),
  specialty: z.string().min(2),
  treatmentId: z.string().optional(),
  summary: z.string().max(5000).optional(),
  preferredCountries: z.array(z.enum(DESTINATIONS.map((d) => d.code) as [string, ...string[]])).default([]),
  budgetMaxMinor: z.number().int().positive().optional(),
  budgetCurrency: z.string().length(3).optional(),
  recordIds: z.array(z.string()).optional(),
  shareWithHospitals: z.boolean().optional(),
  submit: z.boolean().optional(),
});
const Transition = z.object({ to: z.enum(CaseStatus.states), note: z.string().max(1000).optional() });
const RequestQuotes = z.object({ hospitalIds: z.array(z.string()).min(1).max(6), note: z.string().max(1000).optional() });
const SubmitQuote = z.object({
  currency: z.string().length(3),
  items: z.array(z.object({ description: z.string().min(1), amountMinor: z.number().int().min(0) })).min(1),
  lengthOfStayDays: z.number().int().min(0).optional(),
  inclusions: z.array(z.string()).default([]),
  exclusions: z.array(z.string()).default([]),
  doctorName: z.string().optional(),
  assessment: z.string().max(5000).optional(),
  validDays: z.number().int().min(1).max(180).default(30),
});
const TravelPatch = z.object({ status: z.enum(['todo', 'in_progress', 'done']).optional(), details: z.string().max(2000).optional(), dueDate: z.coerce.date().optional() });

@ApiTags('tourism')
@ApiBearerAuth()
@Controller()
class TourismController {
  constructor(private hospitals: HospitalsService, private cases: CasesService, private quotations: QuotationsService, private coordinator: CoordinatorService) {}

  // ── public directory ──
  @Public()
  @Get('destinations')
  destinations() {
    return DESTINATIONS;
  }

  @Public()
  @Get('hospitals')
  searchHospitals(@Query(new ZodPipe(HospitalSearch)) q: z.infer<typeof HospitalSearch>) {
    return this.hospitals.search(q);
  }

  @Public()
  @Get('treatments')
  treatments(@Query('specialty') specialty?: string) {
    return this.hospitals.treatments(specialty);
  }

  @Public()
  @Get('treatments/:slug')
  treatment(@Param('slug') slug: string) {
    return this.hospitals.treatment(slug);
  }

  // ── hospital portal ── (static routes before :slug)
  @RequirePerms('catalogue.manage.own')
  @Get('hospitals/me/profile')
  myHospital(@CurrentUser() u: AuthUser) {
    return this.hospitals.mine(u);
  }

  @RequirePerms('catalogue.manage.own')
  @Patch('hospitals/me/profile')
  updateHospital(@CurrentUser() u: AuthUser, @Body(new ZodPipe(HospitalPatch)) b: z.infer<typeof HospitalPatch>) {
    return this.hospitals.updateMine(u, b);
  }

  @RequirePerms('catalogue.manage.own')
  @Put('hospitals/me/departments')
  department(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Department)) b: z.infer<typeof Department>) {
    return this.hospitals.upsertDepartment(u, b);
  }

  @RequirePerms('catalogue.manage.own')
  @Put('hospitals/me/packages')
  pkg(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Package)) b: z.infer<typeof Package>) {
    return this.hospitals.upsertPackage(u, b);
  }

  @RequirePerms('quotations.submit')
  @Get('hospitals/me/quotations')
  hospitalInbox(@CurrentUser() u: AuthUser) {
    return this.cases.hospitalInbox(u);
  }

  @Public()
  @Get('hospitals/:slug')
  hospital(@Param('slug') slug: string) {
    return this.hospitals.bySlug(slug);
  }

  // ── cases ──
  @RequirePerms('cases.create')
  @Post('cases')
  createCase(@CurrentUser() u: AuthUser, @Body(new ZodPipe(CreateCase)) b: z.infer<typeof CreateCase>) {
    return this.cases.create(u, b);
  }

  @Get('cases')
  listCases(@CurrentUser() u: AuthUser, @Query('status') status?: string, @Query('scope') scope?: string) {
    return this.cases.list(u, { status, scope });
  }

  @Get('cases/:id')
  getCase(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.cases.get(u, id);
  }

  @Post('cases/:id/status')
  transition(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(Transition)) b: z.infer<typeof Transition>) {
    return this.cases.transition(u, id, b.to, b.note);
  }

  @Post('cases/:id/notes')
  note(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(z.object({ message: z.string().min(1).max(4000) }))) b: { message: string }) {
    return this.cases.addNote(u, id, b.message);
  }

  @Post('cases/:id/documents')
  addDoc(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(z.object({ recordId: z.string() }))) b: { recordId: string }) {
    return this.cases.addDocument(u, id, b.recordId);
  }

  @Post('cases/:id/share-consent')
  share(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(z.object({ share: z.boolean() }))) b: { share: boolean }) {
    return this.cases.setShareConsent(u, id, b.share);
  }

  @RequirePerms('ai.case_assistant', 'cases.manage.all')
  @Post('cases/:id/coordinate')
  coordinate(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.coordinator.run(u, id);
  }

  @RequirePerms('quotations.request', 'cases.manage.all')
  @Post('cases/:id/quotations')
  requestQuotes(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(RequestQuotes)) b: z.infer<typeof RequestQuotes>) {
    return this.quotations.requestByUser(u, id, b.hospitalIds, b.note);
  }

  @Get('cases/:id/quotations/compare')
  compare(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.quotations.compare(u, id);
  }

  @Post('cases/:id/quotations/:quotationId/select')
  select(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('quotationId') qid: string) {
    return this.quotations.select(u, id, qid);
  }

  @Patch('cases/:id/travel/:itemId')
  travel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('itemId') itemId: string, @Body(new ZodPipe(TravelPatch)) b: z.infer<typeof TravelPatch>) {
    return this.quotations.updateTravelItem(u, id, itemId, b);
  }

  // ── hospital quotation actions ──
  @RequirePerms('quotations.submit')
  @Post('quotations/:id/submit')
  submitQuote(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(SubmitQuote)) b: z.infer<typeof SubmitQuote>) {
    return this.quotations.submit(u, id, b);
  }

  @RequirePerms('quotations.submit')
  @Post('quotations/:id/withdraw')
  withdrawQuote(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.quotations.withdraw(u, id);
  }
}

const InviteCompanion = z.object({ name: z.string().trim().min(1).max(80), relation: z.string().trim().min(1).max(40), canSeeCosts: z.boolean().optional(), canSeeDocuments: z.boolean().optional() });
const CompanionPerms = z.object({ canSeeCosts: z.boolean().optional(), canSeeDocuments: z.boolean().optional() });

/** Invitations are the patient's; everything under /companion/* is the invited person's own view. */
@ApiTags('companions')
@ApiBearerAuth()
@Controller()
export class CompanionsController {
  constructor(private svc: CompanionsService) {}

  @Post('cases/:id/companions')
  invite(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(InviteCompanion)) b: z.infer<typeof InviteCompanion>) {
    return this.svc.invite(u, id, b);
  }

  @Get('cases/:id/companions')
  list(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.list(u, id);
  }

  @Patch('cases/:id/companions/:cid')
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('cid') cid: string, @Body(new ZodPipe(CompanionPerms)) b: z.infer<typeof CompanionPerms>) {
    return this.svc.update(u, id, cid, b);
  }

  @Delete('cases/:id/companions/:cid')
  revoke(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('cid') cid: string) {
    return this.svc.revoke(u, id, cid);
  }

  @Post('companion/accept')
  accept(@CurrentUser() u: AuthUser, @Body(new ZodPipe(z.object({ token: z.string().min(20).max(100) }))) b: { token: string }) {
    return this.svc.accept(u, b.token);
  }

  @Get('companion/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.mine(u);
  }

  @Get('companion/:cid')
  view(@CurrentUser() u: AuthUser, @Param('cid') cid: string) {
    return this.svc.view(u, cid);
  }

  @Patch('companion/:cid/tasks/:type')
  task(@CurrentUser() u: AuthUser, @Param('cid') cid: string, @Param('type') type: string, @Body(new ZodPipe(z.object({ status: z.enum(['todo', 'in_progress', 'done']) }))) b: { status: string }) {
    return this.svc.setTask(u, cid, type, b.status);
  }

  @Get('companion/:cid/documents/:recordId/file')
  async file(@CurrentUser() u: AuthUser, @Param('cid') cid: string, @Param('recordId') rid: string, @Res() res: Response) {
    const f = await this.svc.downloadDocument(u, cid, rid);
    res.setHeader('Content-Type', f.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${f.fileName}"`);
    res.send(f.buffer);
  }
}

@Module({
  imports: [AiModule],
  controllers: [TourismController, CompanionsController],
  providers: [HospitalsService, CasesService, QuotationsService, CoordinatorService, CompanionsService],
  exports: [CasesService, HospitalsService],
})
export class TourismModule {}
