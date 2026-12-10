import { ForbiddenException, Injectable } from '@nestjs/common';
import { STAFF_ROLES } from '@medtour/shared';
import { PrismaService } from './prisma.service';
import type { AuthUser } from './auth.decorators';

export type AccessPurpose = 'treatment' | 'case_assessment' | 'quotation' | 'insurance' | 'financing' | 'ai_processing' | 'support';

/**
 * ABAC for medical data: ownership, care relationship, or an active consent grant.
 * Every decision is written to AccessLog. Affiliates never get medical data.
 */
@Injectable()
export class PolicyService {
  constructor(private prisma: PrismaService) {}

  async decidePatientAccess(user: AuthUser, patientId: string, resource: string, purpose: AccessPurpose, breakGlassReason?: string) {
    const decision = await this.evaluate(user, patientId, purpose, breakGlassReason);
    await this.prisma.accessLog.create({
      data: {
        actorId: user.id.includes(':') ? null : user.id,
        actorType: user.apiKeyOrgId ? 'api_key' : 'user',
        patientId,
        resource,
        decision: decision.allow ? 'allow' : 'deny',
        reason: decision.reason,
      },
    });
    return decision;
  }

  async assertPatientAccess(user: AuthUser, patientId: string, resource: string, purpose: AccessPurpose, breakGlassReason?: string) {
    const d = await this.decidePatientAccess(user, patientId, resource, purpose, breakGlassReason);
    if (!d.allow) throw new ForbiddenException(`Access to patient data denied: ${d.reason}`);
    return d;
  }

  private async evaluate(user: AuthUser, patientId: string, purpose: AccessPurpose, breakGlassReason?: string): Promise<{ allow: boolean; reason: string }> {
    const patient = await this.prisma.patientProfile.findUnique({ where: { id: patientId }, select: { userId: true } });
    if (!patient) return { allow: false, reason: 'patient_not_found' };
    if (patient.userId === user.id) return { allow: true, reason: 'owner' };
    const roles = user.roles ?? [];
    if (roles.length === 1 && roles[0] === 'affiliate') return { allow: false, reason: 'affiliates_never_access_medical_data' };

    const now = new Date();
    const consent = await this.prisma.consent.findFirst({
      where: {
        patientId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        AND: [{ OR: [{ granteeUserId: user.id }, { granteeOrgId: { in: user.orgIds?.length ? user.orgIds : ['-'] } }] }],
      },
    });
    if (consent) return { allow: true, reason: `consent:${consent.id}` };

    if (roles.includes('doctor')) {
      const doctor = await this.prisma.doctor.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (doctor) {
        const appt = await this.prisma.appointment.findFirst({
          // care relationship lasts while a visit is upcoming and for 180 days after it
          where: { doctorId: doctor.id, patientId, status: { notIn: ['cancelled', 'no_show'] }, scheduledAt: { gte: new Date(now.getTime() - 180 * 86400_000) } },
          select: { id: true },
        });
        if (appt) return { allow: true, reason: `care_relationship:appointment:${appt.id}` };
      }
    }

    if (roles.includes('case_manager') && (purpose === 'case_assessment' || purpose === 'quotation')) {
      const c = await this.prisma.medicalTourismCase.findFirst({ where: { patientId, status: { notIn: ['draft', 'cancelled', 'closed'] } }, select: { id: true } });
      if (c) return { allow: true, reason: `operational_need:case:${c.id}` };
    }

    if (roles.some((r) => STAFF_ROLES.includes(r)) && roles.includes('super_admin') && breakGlassReason) {
      return { allow: true, reason: `break_glass:${breakGlassReason.slice(0, 200)}` };
    }
    return { allow: false, reason: 'no_consent_or_care_relationship' };
  }
}
