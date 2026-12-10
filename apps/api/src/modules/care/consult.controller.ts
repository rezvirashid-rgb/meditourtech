import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { ConsultService } from './consult.service';

const Item = z.object({ drug: z.string().min(1).max(200), dose: z.string().max(100).optional(), frequency: z.string().max(100).optional(), duration: z.string().max(100).optional(), instructions: z.string().max(300).optional() });
const Check = z.object({ patientId: z.string(), items: z.array(z.object({ drug: z.string() })).max(30) });
const Template = z.object({ name: z.string().min(2).max(80), diagnosis: z.string().max(300).optional(), advice: z.string().max(2000).optional(), items: z.array(Item).max(30), investigations: z.array(z.string().max(120)).max(20).optional() });
const Assistant = z.object({ email: z.string().email().optional(), phone: z.string().regex(/^\+?\d{8,15}$/).optional(), fullName: z.string().min(2).max(120).optional() });
const WalkIn = z.object({ phone: z.string().regex(/^\+?\d{8,15}$/), fullName: z.string().min(2).max(120), doctorId: z.string().optional(), reason: z.string().max(500).optional() });
const Cash = z.object({ amountMinor: z.number().int().min(0).optional() });

@ApiTags('care')
@Controller()
export class ConsultController {
  constructor(private consult: ConsultService) {}

  // ── prescribing ──
  @Get('drugs')
  @RequirePerms('prescriptions.sign')
  drugs(@Query('q') q = '') {
    return this.consult.searchDrugs(q);
  }

  @Post('prescriptions/check')
  @RequirePerms('prescriptions.sign')
  check(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Check)) b: z.infer<typeof Check>) {
    return this.consult.check(u, b.patientId, b.items);
  }

  @Get('prescriptions/last')
  @RequirePerms('prescriptions.sign')
  last(@CurrentUser() u: AuthUser, @Query('patientId') patientId: string) {
    return this.consult.lastRx(u, patientId);
  }

  @Get('prescriptions/:id/test-options')
  testOptions(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.consult.testOptions(u, id);
  }

  @Get('doctors/me/rx-templates')
  @RequirePerms('prescriptions.sign')
  templates(@CurrentUser() u: AuthUser) {
    return this.consult.templates(u);
  }

  @Post('doctors/me/rx-templates')
  @RequirePerms('prescriptions.sign')
  createTemplate(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Template)) b: z.infer<typeof Template>) {
    return this.consult.saveTemplate(u, b);
  }

  @Put('doctors/me/rx-templates/:id')
  @RequirePerms('prescriptions.sign')
  updateTemplate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(Template)) b: z.infer<typeof Template>) {
    return this.consult.saveTemplate(u, { ...b, id });
  }

  @Delete('doctors/me/rx-templates/:id')
  @RequirePerms('prescriptions.sign')
  deleteTemplate(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.consult.deleteTemplate(u, id);
  }

  // ── tests ordered / follow-up ──
  @Get('appointments/:id/ordered-reports')
  @RequirePerms('clinical.write')
  orderedReports(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.consult.orderedReports(u, id);
  }

  @Post('appointments/:id/thread')
  thread(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.consult.appointmentThread(u, id);
  }

  // ── earnings & assistants ──
  @Get('doctors/me/earnings')
  @RequirePerms('clinical.write')
  earnings(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.consult.earnings(u, from, to);
  }

  @Get('doctors/me/assistants')
  @RequirePerms('clinical.write')
  assistants(@CurrentUser() u: AuthUser) {
    return this.consult.assistants(u);
  }

  @Post('doctors/me/assistants')
  @RequirePerms('clinical.write')
  addAssistant(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Assistant)) b: z.infer<typeof Assistant>) {
    return this.consult.addAssistant(u, b);
  }

  @Delete('doctors/me/assistants/:id')
  @RequirePerms('clinical.write')
  removeAssistant(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.consult.removeAssistant(u, id);
  }

  // ── front desk (assistant or doctor) ──
  @Get('front-desk/today')
  @RequirePerms('appointments.front_desk')
  day(@CurrentUser() u: AuthUser, @Query('date') date?: string, @Query('doctorId') doctorId?: string) {
    return this.consult.frontDeskDay(u, date, doctorId);
  }

  @Post('front-desk/walk-ins')
  @RequirePerms('appointments.front_desk')
  walkIn(@CurrentUser() u: AuthUser, @Body(new ZodPipe(WalkIn)) b: z.infer<typeof WalkIn>) {
    return this.consult.walkIn(u, b);
  }

  @Post('front-desk/appointments/:id/check-in')
  @RequirePerms('appointments.front_desk')
  checkIn(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.consult.checkIn(u, id);
  }

  @Post('front-desk/appointments/:id/no-show')
  @RequirePerms('appointments.front_desk')
  noShow(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.consult.markNoShow(u, id);
  }

  @Post('front-desk/appointments/:id/mark-paid-cash')
  @RequirePerms('appointments.front_desk')
  cash(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(Cash)) b: z.infer<typeof Cash>) {
    return this.consult.markPaidCash(u, id, b.amountMinor);
  }
}
