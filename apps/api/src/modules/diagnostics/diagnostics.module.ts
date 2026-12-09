import { Body, Controller, ForbiddenException, Get, Injectable, Module, Param, Post, Query, UploadedFile, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { PrismaService } from '../../core/prisma.service';
import { StorageService } from '../../core/storage.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import { CurrentUser, Public, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { orThrow } from '../../core/util';

const BookTest = z.object({ testId: z.string(), scheduledAt: z.string(), homeCollection: z.boolean().default(false), address: z.string().optional(), referredByDoctorId: z.string().optional() });
const TestIn = z.object({ name: z.string(), category: z.string(), priceMinor: z.number().int().min(0), turnaroundHours: z.number().int().min(1).optional(), preparation: z.string().optional() });
const STATUSES = ['booked', 'sample_collected', 'processing', 'report_ready', 'cancelled'] as const;

@Injectable()
export class DiagnosticsService {
  constructor(private prisma: PrismaService, private storage: StorageService, private events: EventsService, private notify: NotificationsService) {}

  centres() {
    return this.prisma.diagnosticCentre.findMany({ where: { org: { verificationStatus: 'verified' } }, include: { org: true, tests: { where: { active: true } } } });
  }

  tests(q?: string) {
    return this.prisma.diagnosticTest.findMany({
      where: { active: true, centre: { org: { verificationStatus: 'verified' } }, ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) },
      include: { centre: { include: { org: { select: { name: true, city: true } } } } },
      orderBy: { priceMinor: 'asc' },
      take: 100,
    });
  }

  private async myCentre(user: AuthUser) {
    const c = await this.prisma.diagnosticCentre.findFirst({ where: { orgId: { in: user.orgIds } } });
    if (!c) throw new ForbiddenException('No diagnostic centre membership');
    return c;
  }

  async addTest(user: AuthUser, b: z.infer<typeof TestIn>) {
    const c = await this.myCentre(user);
    return this.prisma.diagnosticTest.create({ data: { ...b, centreId: c.id } });
  }

  async book(user: AuthUser, b: z.infer<typeof BookTest>) {
    const p = orThrow(await this.prisma.patientProfile.findUnique({ where: { userId: user.id } }), 'Patient profile');
    const t = orThrow(await this.prisma.diagnosticTest.findUnique({ where: { id: b.testId } }), 'Test');
    if (b.homeCollection && !b.address) throw new BadRequestException('Address required for home collection');
    return this.prisma.testBooking.create({ data: { ...b, scheduledAt: new Date(b.scheduledAt), patientId: p.id, centreId: t.centreId, priceMinor: t.priceMinor } });
  }

  async myBookings(user: AuthUser) {
    const p = await this.prisma.patientProfile.findUnique({ where: { userId: user.id } });
    if (!p) return [];
    return this.prisma.testBooking.findMany({ where: { patientId: p.id }, include: { test: true, centre: { include: { org: { select: { name: true } } } }, report: true }, orderBy: { scheduledAt: 'desc' } });
  }

  async centreBookings(user: AuthUser) {
    const c = await this.myCentre(user);
    return this.prisma.testBooking.findMany({
      where: { centreId: c.id },
      include: { test: true, patient: { include: { user: { select: { fullName: true, phone: true } } } }, report: true },
      orderBy: { scheduledAt: 'asc' },
    });
  }

  async centreOverview(user: AuthUser) {
    const c = await this.myCentre(user);
    return this.prisma.diagnosticCentre.findUnique({ where: { id: c.id }, include: { org: true, tests: true } });
  }

  async setStatus(user: AuthUser, id: string, status: (typeof STATUSES)[number]) {
    const c = await this.myCentre(user);
    const b = orThrow(await this.prisma.testBooking.findFirst({ where: { id, centreId: c.id } }), 'Booking');
    return this.prisma.testBooking.update({ where: { id: b.id }, data: { status } });
  }

  async uploadReport(user: AuthUser, id: string, file: Express.Multer.File, summary?: string) {
    const c = await this.myCentre(user);
    const b = orThrow(await this.prisma.testBooking.findFirst({ where: { id, centreId: c.id }, include: { test: true, patient: true } }), 'Booking');
    const fo = await this.storage.save(file, user.id);
    await this.prisma.$transaction(async (tx) => {
      await tx.diagnosticReport.upsert({ where: { bookingId: id }, create: { bookingId: id, fileId: fo.id, summary }, update: { fileId: fo.id, summary } });
      await tx.testBooking.update({ where: { id }, data: { status: 'report_ready' } });
      // Report lands in the patient's vault so their doctors (with consent) can see it.
      const rec = await tx.medicalRecord.create({ data: { patientId: b.patientId, type: 'lab_report', title: b.test.name, recordDate: new Date(), fileId: fo.id, source: 'diagnostic' } });
      await this.events.emit('record.uploaded', { recordId: rec.id, patientId: b.patientId, uploadedBy: user.id }, tx);
    });
    await this.notify.notify(b.patient.userId, { type: 'diagnostic.report_ready', title: 'Your test report is ready', body: `${b.test.name} report is now in your health records.`, link: '/app/patient/records', channels: ['in_app', 'sms'] });
    return { ok: true };
  }
}

@ApiTags('diagnostics')
@Controller('diagnostics')
export class DiagnosticsController {
  constructor(private svc: DiagnosticsService) {}

  @Public() @Get('centres') centres() { return this.svc.centres(); }
  @Public() @Get('tests') tests(@Query('q') q?: string) { return this.svc.tests(q); }

  @Post('bookings') @RequirePerms('appointments.book')
  book(@CurrentUser() u: AuthUser, @Body(new ZodPipe(BookTest)) b: z.infer<typeof BookTest>) { return this.svc.book(u, b); }

  @Get('bookings/mine') mine(@CurrentUser() u: AuthUser) { return this.svc.myBookings(u); }

  @Get('centre') @RequirePerms('diagnostic.manage.own') centre(@CurrentUser() u: AuthUser) { return this.svc.centreOverview(u); }
  @Get('centre/bookings') @RequirePerms('diagnostic.manage.own') centreBookings(@CurrentUser() u: AuthUser) { return this.svc.centreBookings(u); }
  @Post('centre/tests') @RequirePerms('diagnostic.manage.own')
  addTest(@CurrentUser() u: AuthUser, @Body(new ZodPipe(TestIn)) b: z.infer<typeof TestIn>) { return this.svc.addTest(u, b); }

  @Post('centre/bookings/:id/status') @RequirePerms('diagnostic.manage.own')
  status(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(z.object({ status: z.enum(STATUSES) }))) b: { status: (typeof STATUSES)[number] }) {
    return this.svc.setStatus(u, id, b.status);
  }

  @Post('centre/bookings/:id/report') @RequirePerms('diagnostic.manage.own')
  @UseInterceptors(FileInterceptor('file'))
  report(@CurrentUser() u: AuthUser, @Param('id') id: string, @UploadedFile() file: Express.Multer.File, @Body('summary') summary?: string) {
    if (!file) throw new BadRequestException('file is required');
    return this.svc.uploadReport(u, id, file, summary);
  }
}

@Module({ controllers: [DiagnosticsController], providers: [DiagnosticsService] })
export class DiagnosticsModule {}
