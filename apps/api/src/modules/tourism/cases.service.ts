import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { MedicalTourismCase, Prisma } from '@prisma/client';
import { assertTransition, can, CaseStatus, CaseStatusT, nextStates } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { AuditService } from '../../core/audit.service';
import { NotificationsService } from '../../core/notifications.service';
import { PolicyService } from '../../core/policy.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow, ref } from '../../core/util';

export type CaseAccess = 'owner' | 'staff' | 'manager' | 'referrer' | 'agency' | 'hospital';

export interface CreateCaseInput {
  patientId?: string;
  title: string;
  specialty: string;
  treatmentId?: string;
  summary?: string;
  preferredCountries: string[];
  budgetMaxMinor?: number;
  budgetCurrency?: string;
  recordIds?: string[];
  shareWithHospitals?: boolean;
  submit?: boolean;
}

function age(dob?: Date | null) {
  return dob ? Math.floor((Date.now() - dob.getTime()) / (365.25 * 86400_000)) : null;
}

@Injectable()
export class CasesService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private audit: AuditService,
    private notifications: NotificationsService,
    private policy: PolicyService,
  ) {}

  async create(user: AuthUser, input: CreateCaseInput) {
    const own = await this.prisma.patientProfile.findUnique({ where: { userId: user.id } });
    const patientId = input.patientId ?? own?.id;
    if (!patientId) throw new BadRequestException('patientId is required');
    const onBehalf = patientId !== own?.id;
    if (onBehalf) await this.policy.assertPatientAccess(user, patientId, 'case:create', 'case_assessment');

    const doctor = user.roles.includes('doctor') ? await this.prisma.doctor.findUnique({ where: { userId: user.id }, select: { id: true } }) : null;
    const agent = await this.prisma.agentProfile.findUnique({ where: { userId: user.id } });
    const agencyOrgId = agent?.agencyOrgId ?? (user.roles.includes('agency_owner') ? user.orgIds[0] : undefined);

    if (input.recordIds?.length) {
      const n = await this.prisma.medicalRecord.count({ where: { id: { in: input.recordIds }, patientId } });
      if (n !== input.recordIds.length) throw new BadRequestException('Some records do not belong to this patient');
    }

    const c = await this.prisma.$transaction(async (tx) => {
      const created = await tx.medicalTourismCase.create({
        data: {
          reference: ref('MTC'),
          patientId,
          title: input.title,
          specialty: input.specialty,
          treatmentId: input.treatmentId,
          summary: input.summary,
          preferredCountries: input.preferredCountries,
          budgetMaxMinor: input.budgetMaxMinor,
          budgetCurrency: input.budgetCurrency ?? 'BDT',
          referringDoctorId: onBehalf && doctor ? doctor.id : undefined,
          agencyOrgId: onBehalf ? agencyOrgId : undefined,
          agentUserId: onBehalf && (agent || agencyOrgId) ? user.id : undefined,
          // only the patient can give the sharing consent
          shareConsentAt: !onBehalf && input.shareWithHospitals ? new Date() : undefined,
          documents: input.recordIds?.length ? { create: input.recordIds.map((recordId) => ({ recordId })) } : undefined,
          events: { create: { actorId: user.id, type: 'created', message: onBehalf ? `Case created by ${user.fullName} on behalf of the patient` : 'Case created by patient' } },
        },
      });
      await this.events.emit('case.created', { caseId: created.id, patientId, createdBy: user.id }, tx);
      return created;
    });
    return input.submit ? this.transition(user, c.id, 'submitted') : this.get(user, c.id);
  }

  /** Resolve how (if at all) the user may see this case. */
  async access(user: AuthUser, c: MedicalTourismCase): Promise<CaseAccess | null> {
    const patient = await this.prisma.patientProfile.findUnique({ where: { id: c.patientId }, select: { userId: true } });
    if (patient?.userId === user.id) return 'owner';
    if (user.roles.some((r) => r === 'affiliate') && user.roles.length === 1) return null;
    if (can(user.roles, 'cases.manage.all')) return 'staff';
    if (c.caseManagerId === user.id) return 'manager';
    if (c.agentUserId === user.id || (c.agencyOrgId && user.orgIds.includes(c.agencyOrgId))) return 'agency';
    if (c.referringDoctorId) {
      const d = await this.prisma.doctor.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (d?.id === c.referringDoctorId) return 'referrer';
    }
    if (user.orgIds.length) {
      const q = await this.prisma.quotation.findFirst({ where: { caseId: c.id, hospital: { orgId: { in: user.orgIds } } }, select: { id: true } });
      if (q) return 'hospital';
    }
    return null;
  }

  async load(user: AuthUser, id: string, need?: CaseAccess[]) {
    const c = orThrow(await this.prisma.medicalTourismCase.findFirst({ where: { OR: [{ id }, { reference: id }] } }), 'Case');
    const access = await this.access(user, c);
    if (!access || (need && !need.includes(access))) throw new ForbiddenException('No access to this case');
    return { c, access };
  }

  async get(user: AuthUser, id: string) {
    const { c, access } = await this.load(user, id);
    const full = await this.prisma.medicalTourismCase.findUniqueOrThrow({
      where: { id: c.id },
      include: {
        patient: { select: { id: true, gender: true, dateOfBirth: true, city: true, country: true, user: { select: { fullName: true, phone: true } } } },
        events: { orderBy: { createdAt: 'asc' } },
        documents: true,
        quotations: { include: { hospital: { select: { id: true, slug: true, country: true, city: true, accreditations: true, org: { select: { name: true } } } } }, orderBy: { createdAt: 'asc' } },
        booking: { include: { travelItems: true } },
      },
    });
    const records = await this.prisma.medicalRecord.findMany({ where: { id: { in: full.documents.map((d) => d.recordId) } }, select: { id: true, title: true, type: true, recordDate: true, aiStatus: true } });
    const patientView = { id: full.patient.id, age: age(full.patient.dateOfBirth), gender: full.patient.gender, country: full.patient.country };

    if (access === 'hospital') {
      // Hospitals get a de-identified view, only their own quotation, and documents only with patient consent.
      const myQuote = await this.prisma.quotation.findFirst({ where: { caseId: c.id, hospital: { orgId: { in: user.orgIds } } } });
      const consented = !!full.shareConsentAt;
      return {
        id: full.id,
        reference: full.reference,
        title: full.title,
        specialty: full.specialty,
        summary: full.summary,
        status: full.status,
        patient: patientView,
        documents: consented ? records : [],
        documentsShared: consented,
        quotation: myQuote,
        access,
      };
    }
    return {
      ...full,
      patient: { ...patientView, fullName: full.patient.user.fullName, phone: access === 'owner' || access === 'staff' || access === 'manager' ? full.patient.user.phone : undefined, city: full.patient.city },
      documents: records,
      nextStates: nextStates(CaseStatus, full.status as CaseStatusT),
      access,
    };
  }

  async list(user: AuthUser, q: { status?: string; scope?: string }) {
    const or: Prisma.MedicalTourismCaseWhereInput[] = [{ patient: { userId: user.id } }];
    if (can(user.roles, 'cases.manage.all') && q.scope !== 'mine') or.push({});
    or.push({ caseManagerId: user.id }, { agentUserId: user.id });
    if (user.orgIds.length) or.push({ agencyOrgId: { in: user.orgIds } });
    const d = await this.prisma.doctor.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (d) or.push({ referringDoctorId: d.id });
    return this.prisma.medicalTourismCase.findMany({
      where: { OR: or, ...(q.status ? { status: q.status } : {}) },
      include: { patient: { select: { user: { select: { fullName: true } } } }, _count: { select: { quotations: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
  }

  /** Hospital inbox: cases this hospital was asked to quote on (de-identified). */
  async hospitalInbox(user: AuthUser) {
    return this.prisma.quotation.findMany({
      where: { hospital: { orgId: { in: user.orgIds.length ? user.orgIds : ['-'] } } },
      include: { case: { select: { id: true, reference: true, title: true, specialty: true, status: true, preferredCountries: true, shareConsentAt: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async transition(user: AuthUser, id: string, to: CaseStatusT, note?: string) {
    const { c, access } = await this.load(user, id);
    const from = c.status as CaseStatusT;
    assertTransition(CaseStatus, from, to);
    // Who may move the case where. Patients own the decisions about their care.
    const patientMoves: CaseStatusT[] = ['submitted', 'cancelled', 'hospital_selected'];
    if (access === 'owner' && !patientMoves.includes(to)) throw new ForbiddenException(`Patients cannot set status ${to}`);
    if (access === 'hospital' && !['in_treatment', 'discharged'].includes(to)) throw new ForbiddenException();
    if (access === 'referrer' && to !== 'submitted') throw new ForbiddenException();

    const data: Prisma.MedicalTourismCaseUpdateInput = { status: to };
    if (to === 'submitted' && !c.caseManagerId) {
      const cm = await this.pickCaseManager();
      if (cm) data.caseManagerId = cm;
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.medicalTourismCase.update({ where: { id: c.id }, data });
      await tx.caseEvent.create({ data: { caseId: c.id, actorId: user.id, type: 'status_changed', message: `${from} → ${to}${note ? `: ${note}` : ''}`, data: { from, to } } });
      await this.events.emit('case.status_changed', { caseId: c.id, from, to, by: user.id }, tx);
      return u;
    });
    await this.audit.log(user.id, 'case.status_changed', 'MedicalTourismCase', c.id, { from, to });
    await this.notifyParties(updated, `Case ${updated.reference}: ${to.replace(/_/g, ' ')}`, note ?? `Status changed from ${from.replace(/_/g, ' ')}.`, user.id);
    return this.get(user, c.id);
  }

  /** Internal transition for system flows (quotes arriving, selection, payment), still state-machine checked. */
  async systemTransition(tx: Prisma.TransactionClient, caseId: string, to: CaseStatusT, actorId: string | null, message: string) {
    const c = await tx.medicalTourismCase.findUniqueOrThrow({ where: { id: caseId } });
    if (c.status === to) return c;
    assertTransition(CaseStatus, c.status as CaseStatusT, to);
    const u = await tx.medicalTourismCase.update({ where: { id: caseId }, data: { status: to } });
    await tx.caseEvent.create({ data: { caseId, actorId, type: 'status_changed', message, data: { from: c.status, to } } });
    await this.events.emit('case.status_changed', { caseId, from: c.status, to, by: actorId }, tx);
    return u;
  }

  async addNote(user: AuthUser, id: string, message: string) {
    const { c, access } = await this.load(user, id, ['owner', 'staff', 'manager', 'agency', 'referrer']);
    const ev = await this.prisma.caseEvent.create({ data: { caseId: c.id, actorId: user.id, type: 'note', message } });
    if (access !== 'owner') await this.notifyParties(c, `New note on case ${c.reference}`, message.slice(0, 140), user.id);
    return ev;
  }

  async addDocument(user: AuthUser, id: string, recordId: string) {
    const { c } = await this.load(user, id, ['owner', 'staff', 'manager', 'agency', 'referrer']);
    const rec = orThrow(await this.prisma.medicalRecord.findFirst({ where: { id: recordId, patientId: c.patientId } }), 'Record');
    await this.policy.assertPatientAccess(user, c.patientId, `record:${rec.id}`, 'case_assessment');
    await this.prisma.$transaction([
      this.prisma.caseDocument.upsert({ where: { caseId_recordId: { caseId: c.id, recordId } }, update: {}, create: { caseId: c.id, recordId } }),
      this.prisma.caseEvent.create({ data: { caseId: c.id, actorId: user.id, type: 'document_added', message: `Document added: ${rec.title}` } }),
    ]);
    return this.get(user, c.id);
  }

  /** Patient-only: consent to share case documents with hospitals asked to quote. */
  async setShareConsent(user: AuthUser, id: string, share: boolean) {
    const { c } = await this.load(user, id, ['owner']);
    await this.prisma.$transaction(async (tx) => {
      await tx.medicalTourismCase.update({ where: { id: c.id }, data: { shareConsentAt: share ? new Date() : null } });
      if (!share) await tx.consent.updateMany({ where: { caseId: c.id, revokedAt: null }, data: { revokedAt: new Date() } });
      else {
        // grant to hospitals already asked to quote
        const qs = await tx.quotation.findMany({ where: { caseId: c.id }, include: { hospital: { select: { orgId: true } } } });
        for (const q of qs) await this.grantHospitalConsent(tx, c, q.hospital.orgId);
      }
      await tx.caseEvent.create({ data: { caseId: c.id, actorId: user.id, type: 'consent', message: share ? 'Patient consented to share documents with quoting hospitals' : 'Patient withdrew document-sharing consent' } });
    });
    await this.audit.log(user.id, share ? 'consent.granted' : 'consent.revoked', 'MedicalTourismCase', c.id);
    return this.get(user, c.id);
  }

  async grantHospitalConsent(tx: Prisma.TransactionClient, c: MedicalTourismCase, hospitalOrgId: string) {
    const exists = await tx.consent.findFirst({ where: { caseId: c.id, granteeOrgId: hospitalOrgId, revokedAt: null } });
    if (exists) return exists;
    return tx.consent.create({
      data: { patientId: c.patientId, granteeOrgId: hospitalOrgId, scopes: ['records.read', 'records.share_abroad'], purpose: 'quotation', caseId: c.id, expiresAt: new Date(Date.now() + 90 * 86400_000) },
    });
  }

  private async pickCaseManager() {
    const cms = await this.prisma.user.findMany({ where: { roles: { has: 'case_manager' }, status: 'active' }, select: { id: true } });
    if (!cms.length) return null;
    const loads = await Promise.all(cms.map(async (u) => ({ id: u.id, n: await this.prisma.medicalTourismCase.count({ where: { caseManagerId: u.id, status: { notIn: ['closed', 'cancelled'] } } }) })));
    return loads.sort((a, b) => a.n - b.n)[0].id;
  }

  async notifyParties(c: MedicalTourismCase, title: string, body: string, exceptUserId?: string) {
    const patient = await this.prisma.patientProfile.findUnique({ where: { id: c.patientId }, select: { userId: true } });
    const ids = [patient?.userId, c.caseManagerId, c.agentUserId].filter((x): x is string => !!x && x !== exceptUserId);
    await this.notifications.notifyMany([...new Set(ids)], { type: 'case_update', title, body, link: `/app/cases/${c.id}` });
    // companions only ever get a neutral message: the text above can hold medical notes
    const companions = await this.prisma.caseCompanion.findMany({ where: { caseId: c.id, status: 'active', userId: { not: null } }, select: { userId: true } });
    await this.notifications.notifyMany(companions.map((x) => x.userId as string).filter((x) => x !== exceptUserId), { type: 'companion_update', title: 'There is an update on the journey', body: 'Open the app to see the next step.', link: '/app/companion' });
  }
}
