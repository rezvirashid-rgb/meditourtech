import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../core/prisma.service';
import { CryptoService } from '../../core/crypto.service';
import { PolicyService } from '../../core/policy.service';
import { AuditService } from '../../core/audit.service';
import { IntegrationHub } from '../../core/integrations';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';

/** Scopes a partner API key may hold. Medical-record scopes are deliberately not grantable. */
export const PARTNER_SCOPES = ['leads.create', 'leads.read.own', 'hospitals.read', 'doctors.read'] as const;

/** Open-platform services: partner API keys, FHIR R4 export, integration registry. */
@Injectable()
export class PlatformService {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private policy: PolicyService,
    private audit: AuditService,
    private hub: IntegrationHub,
  ) {}

  // ───────── API keys ─────────

  async createKey(user: AuthUser, input: { name: string; scopes: string[]; orgId?: string }) {
    const orgId = input.orgId ?? user.orgIds[0];
    if (!orgId || !user.orgIds.includes(orgId)) throw new ForbiddenException('Not a member of this organisation');
    const m = await this.prisma.membership.findFirst({ where: { userId: user.id, orgId, role: { in: ['org_owner', 'org_admin', 'agency_owner', 'hospital_admin', 'diagnostic_admin'] } } });
    if (!m) throw new ForbiddenException('Only organisation admins can create API keys');
    const bad = input.scopes.filter((s) => !(PARTNER_SCOPES as readonly string[]).includes(s));
    if (bad.length) throw new BadRequestException(`Scopes not grantable to partner keys: ${bad.join(', ')}`);
    // AuthGuard identifies keys by their first 12 characters.
    const raw = `mtk_${randomBytes(4).toString('hex')}${randomBytes(24).toString('base64url')}`;
    const key = await this.prisma.apiKey.create({ data: { orgId, name: input.name, prefix: raw.slice(0, 12), keyHash: this.crypto.sha256(raw), scopes: input.scopes } });
    await this.audit.log(user.id, 'api_key.created', 'ApiKey', key.id, { scopes: input.scopes });
    return { id: key.id, name: key.name, prefix: key.prefix, scopes: key.scopes, apiKey: raw, note: 'Copy this key now; it will not be shown again. Send it as the X-API-Key header.' };
  }

  keys(user: AuthUser) {
    return this.prisma.apiKey.findMany({ where: { orgId: { in: user.orgIds } }, select: { id: true, name: true, prefix: true, scopes: true, lastUsedAt: true, revokedAt: true, createdAt: true, orgId: true } });
  }

  async revokeKey(user: AuthUser, id: string) {
    const k = orThrow(await this.prisma.apiKey.findUnique({ where: { id } }), 'API key');
    if (!user.orgIds.includes(k.orgId)) throw new ForbiddenException();
    await this.audit.log(user.id, 'api_key.revoked', 'ApiKey', id);
    return this.prisma.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
  }

  // ───────── FHIR R4 ─────────

  /** Patient/$everything as a FHIR R4 searchset Bundle, behind the same consent policy as the UI. */
  async fhirEverything(user: AuthUser, patientId: string) {
    await this.policy.assertPatientAccess(user, patientId, 'fhir:Patient/$everything', 'treatment');
    const p = orThrow(
      await this.prisma.patientProfile.findUnique({
        where: { id: patientId },
        include: { user: { select: { fullName: true, phone: true, email: true } }, conditions: true, allergies: true, medications: true, records: { include: { file: true } }, appointments: { include: { doctor: true } }, prescriptions: true },
      }),
      'Patient',
    );
    const ref = (type: string, id: string) => ({ reference: `${type}/${id}` });
    const subject = ref('Patient', p.id);
    const resources: Record<string, unknown>[] = [
      {
        resourceType: 'Patient',
        id: p.id,
        name: [{ text: p.user.fullName }],
        telecom: [...(p.user.phone ? [{ system: 'phone', value: p.user.phone }] : []), ...(p.user.email ? [{ system: 'email', value: p.user.email }] : [])],
        gender: p.gender ?? 'unknown',
        birthDate: p.dateOfBirth?.toISOString().slice(0, 10),
        address: [{ city: p.city ?? undefined, country: p.country }],
      },
      ...p.conditions.map((c) => ({ resourceType: 'Condition', id: c.id, subject, code: { text: c.name }, clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: c.status === 'resolved' ? 'resolved' : 'active' }] }, onsetDateTime: c.diagnosedAt?.toISOString() })),
      ...p.allergies.map((a) => ({ resourceType: 'AllergyIntolerance', id: a.id, patient: subject, code: { text: a.substance }, reaction: a.reaction ? [{ manifestation: [{ text: a.reaction }], severity: a.severity === 'severe' ? 'severe' : a.severity === 'mild' ? 'mild' : 'moderate' }] : undefined })),
      ...p.medications.map((m) => ({ resourceType: 'MedicationStatement', id: m.id, subject, status: m.active ? 'active' : 'completed', medicationCodeableConcept: { text: m.name }, dosage: [{ text: [m.dosage, m.frequency].filter(Boolean).join(' ') }] })),
      ...p.records.map((r) => ({ resourceType: 'DocumentReference', id: r.id, subject, status: 'current', type: { text: r.type }, description: r.title, date: (r.recordDate ?? r.createdAt).toISOString(), content: r.file ? [{ attachment: { contentType: r.file.mimeType, title: r.file.fileName, url: `/v1/patients/records/${r.id}/file`, hash: Buffer.from(r.file.sha256, 'hex').toString('base64') } }] : [] })),
      ...p.appointments.map((a) => ({ resourceType: 'Appointment', id: a.id, status: a.status === 'completed' ? 'fulfilled' : a.status === 'cancelled' ? 'cancelled' : a.status === 'no_show' ? 'noshow' : 'booked', start: a.scheduledAt.toISOString(), description: a.reason ?? undefined, participant: [{ actor: subject, status: 'accepted' }, { actor: ref('Practitioner', a.doctorId), status: 'accepted' }] })),
      ...p.prescriptions.flatMap((rx) =>
        (rx.items as { drug: string; dose?: string; frequency?: string; duration?: string; instructions?: string }[]).map((it, i) => ({
          resourceType: 'MedicationRequest',
          id: `${rx.id}-${i}`,
          status: rx.signedAt ? 'active' : 'draft',
          intent: 'order',
          subject,
          requester: ref('Practitioner', rx.doctorId),
          authoredOn: (rx.signedAt ?? rx.createdAt).toISOString(),
          medicationCodeableConcept: { text: it.drug },
          dosageInstruction: [{ text: [it.dose, it.frequency, it.duration, it.instructions].filter(Boolean).join(' · ') }],
        })),
      ),
    ];
    await this.audit.log(user.id, 'fhir.export', 'PatientProfile', p.id, { resources: resources.length });
    return { resourceType: 'Bundle', type: 'searchset', timestamp: new Date().toISOString(), total: resources.length, entry: resources.map((r) => ({ fullUrl: `urn:revibecare:${r.resourceType}/${r.id}`, resource: r })) };
  }

  // ───────── integrations registry ─────────

  async integrations() {
    const configs = await this.prisma.integrationConfig.findMany();
    return this.hub.status().map((s) => ({ ...s, config: configs.find((c) => c.kind === s.kind) ?? null }));
  }

  async configureIntegration(user: AuthUser, kind: string, input: { provider: string; enabled: boolean; credentialRef?: string; settings?: Record<string, unknown> }) {
    if (input.credentialRef && !/^[A-Z][A-Z0-9_]{2,63}$/.test(input.credentialRef)) throw new BadRequestException('credentialRef must be the NAME of an environment secret, never the secret value');
    const out = await this.prisma.integrationConfig.upsert({ where: { kind }, update: { ...input, settings: input.settings as object }, create: { kind, ...input, settings: input.settings as object } });
    await this.audit.log(user.id, 'integration.configured', 'IntegrationConfig', kind, { provider: input.provider, enabled: input.enabled });
    return { ...out, note: 'Live adapters activate only when implemented and credentials are present; until then the simulated adapter stays in use.' };
  }
}
