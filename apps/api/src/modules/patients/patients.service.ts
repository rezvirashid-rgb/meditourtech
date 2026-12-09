import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma.service';
import { PolicyService } from '../../core/policy.service';
import { StorageService } from '../../core/storage.service';
import { EventsService } from '../../core/events.service';
import { AuditService } from '../../core/audit.service';
import { CryptoService } from '../../core/crypto.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';

@Injectable()
export class PatientsService {
  constructor(
    private prisma: PrismaService,
    private policy: PolicyService,
    private storage: StorageService,
    private events: EventsService,
    private audit: AuditService,
    private crypto: CryptoService,
  ) {}

  async myPatientId(user: AuthUser) {
    const p = await this.prisma.patientProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!p) throw new ForbiddenException('No patient profile for this account');
    return p.id;
  }

  async getProfile(patientId: string) {
    return orThrow(
      await this.prisma.patientProfile.findUnique({
        where: { id: patientId },
        include: { user: { select: { fullName: true, phone: true, email: true } }, family: true, conditions: true, allergies: true, medications: true },
      }),
      'Patient',
    );
  }

  async updateProfile(user: AuthUser, data: Record<string, unknown>) {
    const id = await this.myPatientId(user);
    const { fullName, ...rest } = data as { fullName?: string } & Record<string, unknown>;
    if (fullName) await this.prisma.user.update({ where: { id: user.id }, data: { fullName } });
    const p = await this.prisma.patientProfile.update({ where: { id }, data: rest as object });
    await this.audit.log(user.id, 'patient.profile.update', 'PatientProfile', id);
    return p;
  }

  async addItem(user: AuthUser, kind: 'family' | 'conditions' | 'allergies' | 'medications', data: Record<string, unknown>) {
    const patientId = await this.myPatientId(user);
    const d = { ...data, patientId } as never;
    switch (kind) {
      case 'family':
        return this.prisma.familyMember.create({ data: d });
      case 'conditions':
        return this.prisma.medicalCondition.create({ data: d });
      case 'allergies':
        return this.prisma.allergy.create({ data: d });
      case 'medications':
        return this.prisma.medication.create({ data: d });
    }
  }

  async removeItem(user: AuthUser, kind: 'family' | 'conditions' | 'allergies' | 'medications', id: string) {
    const patientId = await this.myPatientId(user);
    const where = { id, patientId };
    switch (kind) {
      case 'family':
        return this.prisma.familyMember.deleteMany({ where });
      case 'conditions':
        return this.prisma.medicalCondition.deleteMany({ where });
      case 'allergies':
        return this.prisma.allergy.deleteMany({ where });
      case 'medications':
        return this.prisma.medication.deleteMany({ where });
    }
  }

  async uploadRecord(user: AuthUser, file: Express.Multer.File, meta: { type: string; title: string; recordDate?: string; familyMemberId?: string }, patientIdOverride?: string) {
    const patientId = patientIdOverride ?? (await this.myPatientId(user));
    if (patientIdOverride) await this.policy.assertPatientAccess(user, patientId, 'records.write', 'treatment');
    const fo = await this.storage.save(file, user.id);
    const rec = await this.prisma.$transaction(async (tx) => {
      const r = await tx.medicalRecord.create({
        data: {
          patientId,
          type: meta.type,
          title: meta.title,
          recordDate: meta.recordDate ? new Date(meta.recordDate) : null,
          familyMemberId: meta.familyMemberId,
          fileId: fo.id,
          source: patientIdOverride ? 'doctor' : 'patient_upload',
        },
      });
      await this.events.emit('record.uploaded', { recordId: r.id, patientId, uploadedBy: user.id }, tx);
      return r;
    });
    await this.audit.log(user.id, 'record.upload', 'MedicalRecord', rec.id);
    return rec;
  }

  async listRecords(user: AuthUser, patientId: string) {
    await this.policy.assertPatientAccess(user, patientId, 'records.list', 'treatment');
    const rows = await this.prisma.medicalRecord.findMany({ where: { patientId }, include: { file: { select: { fileName: true, mimeType: true, sizeBytes: true } } }, orderBy: { createdAt: 'desc' } });
    return rows.map(({ extractedEnc, ...r }) => ({ ...r, extracted: this.crypto.decrypt(extractedEnc) }));
  }

  async downloadRecord(user: AuthUser, recordId: string) {
    const rec = orThrow(await this.prisma.medicalRecord.findUnique({ where: { id: recordId }, include: { file: true } }), 'Record');
    await this.policy.assertPatientAccess(user, rec.patientId, `record:${rec.id}`, 'treatment');
    const f = orThrow(rec.file, 'File');
    return { buffer: await this.storage.read(f.storageKey), mimeType: f.mimeType, fileName: f.fileName };
  }

  async summaryForCare(user: AuthUser, patientId: string) {
    await this.policy.assertPatientAccess(user, patientId, 'patient.summary', 'treatment');
    const p = await this.getProfile(patientId);
    const [records, prescriptions] = await Promise.all([
      this.prisma.medicalRecord.findMany({ where: { patientId }, orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.prescription.findMany({ where: { patientId }, orderBy: { createdAt: 'desc' }, take: 10, include: { doctor: { include: { user: { select: { fullName: true } } } } } }),
    ]);
    return { profile: p, records: records.map(({ extractedEnc, ...r }) => ({ ...r, extracted: this.crypto.decrypt(extractedEnc) })), prescriptions };
  }

  // consents
  async listConsents(user: AuthUser) {
    const patientId = await this.myPatientId(user);
    const rows = await this.prisma.consent.findMany({ where: { patientId }, orderBy: { createdAt: 'desc' } });
    const orgIds = rows.map((r) => r.granteeOrgId).filter(Boolean) as string[];
    const userIds = rows.map((r) => r.granteeUserId).filter(Boolean) as string[];
    const [orgs, users] = await Promise.all([
      this.prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, name: true, type: true } }),
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } }),
    ]);
    return rows.map((r) => ({ ...r, granteeOrg: orgs.find((o) => o.id === r.granteeOrgId) ?? null, granteeUser: users.find((u) => u.id === r.granteeUserId) ?? null }));
  }

  async grantConsent(user: AuthUser, c: { granteeUserId?: string; granteeOrgId?: string; scopes: string[]; purpose: string; caseId?: string; expiresInDays?: number }) {
    const patientId = await this.myPatientId(user);
    const consent = await this.prisma.consent.create({
      data: {
        patientId,
        granteeUserId: c.granteeUserId,
        granteeOrgId: c.granteeOrgId,
        scopes: c.scopes,
        purpose: c.purpose,
        caseId: c.caseId,
        expiresAt: c.expiresInDays ? new Date(Date.now() + c.expiresInDays * 86400_000) : null,
      },
    });
    await this.audit.log(user.id, 'consent.grant', 'Consent', consent.id, c);
    return consent;
  }

  async revokeConsent(user: AuthUser, id: string) {
    const patientId = await this.myPatientId(user);
    await this.prisma.consent.updateMany({ where: { id, patientId }, data: { revokedAt: new Date() } });
    await this.audit.log(user.id, 'consent.revoke', 'Consent', id);
    return { ok: true };
  }

  async accessLog(user: AuthUser) {
    const patientId = await this.myPatientId(user);
    return this.prisma.accessLog.findMany({
      where: { patientId, NOT: { actorId: user.id } },
      include: { actor: { select: { fullName: true, roles: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
