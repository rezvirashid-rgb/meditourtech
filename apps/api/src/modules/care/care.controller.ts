import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { AppointmentStatus } from '@medtour/shared';
import { CurrentUser, OptionalUser, Public, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { DoctorsService } from './doctors.service';
import { AppointmentsService } from './appointments.service';
import { PrescriptionsService } from './prescriptions.service';
import { ReferralsService } from './referrals.service';

const Search = z.object({
  q: z.string().optional(),
  specialty: z.string().optional(),
  city: z.string().optional(),
  language: z.string().optional(),
  mode: z.enum(['online', 'in_person']).optional(),
  minExperience: z.coerce.number().int().optional(),
  hospital: z.string().optional(),
  gender: z.enum(['female', 'male']).optional(),
  maxFee: z.coerce.number().int().positive().optional(),
  minRating: z.coerce.number().min(1).max(5).optional(),
  availableToday: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  favourites: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  sort: z.enum(['relevance', 'rating', 'fee', 'experience', 'soonest']).optional(),
  page: z.coerce.number().int().optional(),
});
const Reschedule = z.object({ scheduledAt: z.string(), mode: z.enum(['in_person', 'online']).optional() });
const Cancel = z.object({ reason: z.string().max(500).optional() });
const Intake = z.object({
  symptoms: z.string().min(3).max(2000),
  duration: z.string().max(200).optional(),
  currentMeds: z.string().max(1000).optional(),
  questions: z.string().max(1000).optional(),
  recordIds: z.array(z.string()).max(20).optional(),
});
const ReviewBody = z.object({ rating: z.number().int().min(1).max(5), text: z.string().max(1500).optional() });
const ExceptionBody = z.object({ startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().max(200).optional() });
const Pause = z.object({ hours: z.number().min(0).max(24 * 14), reason: z.string().max(200).optional() });
const DoctorProfile = z.object({
  title: z.string().optional(),
  bmdcNumber: z.string().optional(),
  specialties: z.array(z.string()).optional(),
  qualifications: z.array(z.string()).optional(),
  yearsExperience: z.number().int().min(0).optional(),
  languages: z.array(z.string()).optional(),
  bio: z.string().max(3000).optional(),
  city: z.string().optional(),
  hospitalAffiliation: z.string().optional(),
  consultationFeeMinor: z.number().int().min(0).optional(),
  onlineFeeMinor: z.number().int().min(0).optional(),
  avgConsultMinutes: z.number().int().min(5).max(120).optional(),
  followUpWindowDays: z.number().int().min(0).max(30).optional(),
});
const Schedules = z.array(
  z.object({
    weekday: z.number().int().min(0).max(6),
    startTime: z.string().regex(/^\d\d:\d\d$/),
    endTime: z.string().regex(/^\d\d:\d\d$/),
    mode: z.enum(['in_person', 'online', 'both']),
    location: z.string().optional(),
    slotMinutes: z.number().int().min(5).max(120).optional(),
    maxPatients: z.number().int().min(1).max(200).nullable().optional(),
  }),
);
const Book = z.object({
  doctorId: z.string(),
  scheduledAt: z.string(),
  mode: z.enum(['in_person', 'online']),
  reason: z.string().max(1000).optional(),
  familyMemberId: z.string().optional(),
  patientId: z.string().optional(),
  followUpOf: z.string().optional(),
});
const Note = z.object({ subjective: z.string().optional(), objective: z.string().optional(), assessment: z.string().optional(), plan: z.string().optional(), aiAssisted: z.boolean().optional() });
const Rx = z.object({
  appointmentId: z.string(),
  diagnosis: z.string().optional(),
  advice: z.string().optional(),
  followUpDate: z.string().optional(),
  items: z.array(z.object({ drug: z.string().min(1), dose: z.string().optional(), frequency: z.string().optional(), duration: z.string().optional(), instructions: z.string().optional() })),
  investigations: z.array(z.string()).optional(),
  sign: z.boolean().default(false),
  allergyOverrideReason: z.string().max(500).optional(),
});
const Referral = z.object({
  patientId: z.string(),
  type: z.enum(['specialist', 'diagnostic', 'international']),
  toSpecialty: z.string().optional(),
  toDoctorId: z.string().optional(),
  toOrgId: z.string().optional(),
  reason: z.string().min(3),
});

@ApiTags('care')
@Controller()
export class CareController {
  constructor(private doctors: DoctorsService, private appts: AppointmentsService, private rx: PrescriptionsService, private refs: ReferralsService) {}

  @Public()
  @Get('doctors')
  search(@Query(new ZodPipe(Search)) q: z.infer<typeof Search>, @OptionalUser() u?: AuthUser) {
    return this.doctors.search(q, u);
  }

  @Public()
  @Get('doctors/specialties')
  specialties() {
    return this.doctors.specialties();
  }

  @Get('doctors/me/profile')
  @RequirePerms('clinical.write')
  myDoctor(@CurrentUser() u: AuthUser) {
    return this.doctors.mine(u.id);
  }

  @Patch('doctors/me/profile')
  @RequirePerms('clinical.write')
  updateDoctor(@CurrentUser() u: AuthUser, @Body(new ZodPipe(DoctorProfile)) b: z.infer<typeof DoctorProfile>) {
    return this.doctors.updateMine(u.id, b);
  }

  @Put('doctors/me/schedules')
  @RequirePerms('clinical.write')
  schedules(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Schedules)) b: z.infer<typeof Schedules>) {
    return this.doctors.setSchedules(u.id, b);
  }

  @Get('doctors/me/reviews')
  @RequirePerms('clinical.write')
  myReviews(@CurrentUser() u: AuthUser) {
    return this.doctors.myReviews(u.id);
  }

  @Post('doctors/me/exceptions')
  @RequirePerms('clinical.write')
  addException(@CurrentUser() u: AuthUser, @Body(new ZodPipe(ExceptionBody)) b: z.infer<typeof ExceptionBody>) {
    return this.doctors.addException(u.id, b);
  }

  @Delete('doctors/me/exceptions/:id')
  @RequirePerms('clinical.write')
  removeException(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.doctors.removeException(u.id, id);
  }

  @Post('doctors/me/pause')
  @RequirePerms('clinical.write')
  pause(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Pause)) b: z.infer<typeof Pause>) {
    return this.doctors.pauseBookings(u.id, b.hours, b.reason);
  }

  @Post('reviews/:id/reply')
  @RequirePerms('clinical.write')
  reply(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(z.object({ reply: z.string().min(2).max(1000) }))) b: { reply: string }) {
    return this.doctors.replyToReview(u, id, b.reply);
  }

  @Public()
  @Get('doctors/:slug')
  doctor(@Param('slug') slug: string, @OptionalUser() u?: AuthUser) {
    return this.doctors.bySlug(slug, u);
  }

  @Public()
  @Get('doctors/:id/reviews')
  doctorReviews(@Param('id') id: string, @Query('page') page?: string) {
    return this.doctors.reviews(id, Number(page) || 1);
  }

  @Put('doctors/:id/favourite')
  favourite(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.doctors.setFavourite(u, id, true);
  }

  @Delete('doctors/:id/favourite')
  unfavourite(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.doctors.setFavourite(u, id, false);
  }

  @Public()
  @Get('doctors/:id/slots')
  slots(@Param('id') id: string, @Query('date') date: string, @Query('mode') mode?: string) {
    return this.doctors.slots(id, date ?? new Date().toISOString().slice(0, 10), mode);
  }

  @Public()
  @Get('doctors/:id/queue')
  queue(@Param('id') id: string, @Query('date') date?: string) {
    return this.appts.queue(id, date ?? new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10));
  }

  @Post('appointments')
  @RequirePerms('appointments.book', 'cases.manage.assigned')
  book(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Book)) b: z.infer<typeof Book>) {
    return this.appts.book(u, b);
  }

  @Get('appointments/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.appts.listForPatient(u);
  }

  @Get('appointments/doctor')
  @RequirePerms('appointments.manage.own')
  forDoctor(@CurrentUser() u: AuthUser, @Query('date') date?: string) {
    return this.appts.listForDoctor(u, date);
  }

  @Get('appointments/:id')
  get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.appts.get(u, id);
  }

  @Post('appointments/:id/status')
  status(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(z.object({ status: z.enum(AppointmentStatus.states) }))) b: { status: (typeof AppointmentStatus.states)[number] }) {
    return this.appts.transition(u, id, b.status);
  }

  @Post('appointments/:id/reschedule')
  reschedule(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(Reschedule)) b: z.infer<typeof Reschedule>) {
    return this.appts.reschedule(u, id, b.scheduledAt, b.mode);
  }

  @Post('appointments/:id/cancel')
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(Cancel)) b: z.infer<typeof Cancel>) {
    return this.appts.cancel(u, id, b.reason);
  }

  @Put('appointments/:id/intake')
  intake(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(Intake)) b: z.infer<typeof Intake>) {
    return this.appts.saveIntake(u, id, b);
  }

  @Post('appointments/:id/review')
  review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(ReviewBody)) b: z.infer<typeof ReviewBody>) {
    return this.doctors.createReview(u, id, b);
  }

  @Post('appointments/:id/notes')
  @RequirePerms('clinical.write')
  note(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(Note)) b: z.infer<typeof Note>) {
    const { aiAssisted, ...body } = b;
    return this.appts.addNote(u, id, body, aiAssisted ?? false);
  }

  @Post('prescriptions')
  @RequirePerms('prescriptions.sign')
  createRx(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Rx)) b: z.infer<typeof Rx>) {
    return this.rx.create(u, b);
  }

  @Post('prescriptions/:id/sign')
  @RequirePerms('prescriptions.sign')
  signRx(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(z.object({ allergyOverrideReason: z.string().max(500).optional() }))) b: { allergyOverrideReason?: string }) {
    return this.rx.sign(u, id, b.allergyOverrideReason);
  }

  @Get('prescriptions/mine')
  myRx(@CurrentUser() u: AuthUser) {
    return this.rx.listMine(u);
  }

  @Get('prescriptions/:id')
  getRx(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.rx.get(u, id);
  }

  @Get('prescriptions/:id/pdf')
  async rxPdf(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const buf = await this.rx.pdf(u, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="prescription-${id}.pdf"`);
    res.send(buf);
  }

  @Post('referrals')
  @RequirePerms('referrals.create')
  refer(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Referral)) b: z.infer<typeof Referral>) {
    return this.refs.create(u, b);
  }

  @Get('referrals/mine')
  @RequirePerms('referrals.create')
  myRefs(@CurrentUser() u: AuthUser) {
    return this.refs.mine(u);
  }
}
