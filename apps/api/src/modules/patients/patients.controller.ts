import { Body, Controller, Delete, Get, Param, Patch, Post, Res, UploadedFile, UseInterceptors, Query, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { PatientsService } from './patients.service';

const Profile = z.object({
  fullName: z.string().min(2).optional(),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.string().optional(),
  bloodGroup: z.string().optional(),
  heightCm: z.number().int().positive().optional(),
  weightKg: z.number().int().positive().optional(),
  city: z.string().optional(),
  emergencyContact: z.string().optional(),
});
const Kinds = ['family', 'conditions', 'allergies', 'medications'] as const;
const ItemSchemas = {
  family: z.object({ fullName: z.string(), relation: z.string(), dateOfBirth: z.coerce.date().optional(), gender: z.string().optional(), notes: z.string().optional() }),
  conditions: z.object({ name: z.string(), status: z.string().optional(), diagnosedAt: z.coerce.date().optional(), notes: z.string().optional() }),
  allergies: z.object({ substance: z.string(), reaction: z.string().optional(), severity: z.string().optional() }),
  medications: z.object({ name: z.string(), dosage: z.string().optional(), frequency: z.string().optional(), active: z.boolean().optional() }),
};
const RecordMeta = z.object({ type: z.enum(['lab_report', 'imaging', 'prescription', 'discharge_summary', 'other']), title: z.string().min(1), recordDate: z.string().optional(), familyMemberId: z.string().optional(), patientId: z.string().optional() });
const ConsentIn = z.object({
  granteeUserId: z.string().optional(),
  granteeOrgId: z.string().optional(),
  scopes: z.array(z.string()).min(1),
  purpose: z.string().min(2),
  caseId: z.string().optional(),
  expiresInDays: z.number().int().positive().optional(),
});

@ApiTags('patients')
@Controller('patients')
export class PatientsController {
  constructor(private svc: PatientsService) {}

  @Get('me')
  @RequirePerms('profile.self.manage')
  async me(@CurrentUser() u: AuthUser) {
    return this.svc.getProfile(await this.svc.myPatientId(u));
  }

  @Patch('me')
  @RequirePerms('profile.self.manage')
  update(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Profile)) b: z.infer<typeof Profile>) {
    return this.svc.updateProfile(u, b);
  }

  @Post('me/:kind')
  @RequirePerms('profile.self.manage')
  addItem(@CurrentUser() u: AuthUser, @Param('kind') kind: (typeof Kinds)[number], @Body() body: unknown) {
    if (!Kinds.includes(kind)) throw new BadRequestException('Unknown item type');
    return this.svc.addItem(u, kind, new ZodPipe(ItemSchemas[kind] as z.ZodType<Record<string, unknown>>).transform(body));
  }

  @Delete('me/:kind/:id')
  @RequirePerms('profile.self.manage')
  removeItem(@CurrentUser() u: AuthUser, @Param('kind') kind: (typeof Kinds)[number], @Param('id') id: string) {
    if (!Kinds.includes(kind)) throw new BadRequestException('Unknown item type');
    return this.svc.removeItem(u, kind, id);
  }

  @Post('records')
  @RequirePerms('records.self.manage', 'clinical.write')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } }))
  upload(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File, @Body() body: unknown) {
    if (!file) throw new BadRequestException('file is required');
    const meta = new ZodPipe(RecordMeta).transform(body);
    return this.svc.uploadRecord(u, file, meta, meta.patientId);
  }

  @Get('me/records')
  @RequirePerms('records.self.manage')
  async myRecords(@CurrentUser() u: AuthUser) {
    return this.svc.listRecords(u, await this.svc.myPatientId(u));
  }

  @Get(':patientId/records')
  @RequirePerms('records.read.consented', 'records.self.manage')
  records(@CurrentUser() u: AuthUser, @Param('patientId') id: string) {
    return this.svc.listRecords(u, id);
  }

  @Get(':patientId/summary')
  @RequirePerms('records.read.consented', 'records.self.manage')
  summary(@CurrentUser() u: AuthUser, @Param('patientId') id: string) {
    return this.svc.summaryForCare(u, id);
  }

  @Get('records/:recordId/file')
  async file(@CurrentUser() u: AuthUser, @Param('recordId') id: string, @Res() res: Response, @Query('inline') inline?: string) {
    const f = await this.svc.downloadRecord(u, id);
    res.setHeader('Content-Type', f.mimeType);
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${f.fileName}"`);
    res.send(f.buffer);
  }

  @Get('me/consents')
  @RequirePerms('profile.self.manage')
  consents(@CurrentUser() u: AuthUser) {
    return this.svc.listConsents(u);
  }

  @Post('me/consents')
  @RequirePerms('profile.self.manage')
  grant(@CurrentUser() u: AuthUser, @Body(new ZodPipe(ConsentIn)) b: z.infer<typeof ConsentIn>) {
    return this.svc.grantConsent(u, b);
  }

  @Delete('me/consents/:id')
  @RequirePerms('profile.self.manage')
  revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.revokeConsent(u, id);
  }

  @Get('me/access-log')
  @RequirePerms('profile.self.manage')
  accessLog(@CurrentUser() u: AuthUser) {
    return this.svc.accessLog(u);
  }
}
