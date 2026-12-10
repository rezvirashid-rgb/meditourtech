import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { assertTransition, AppointmentStatus, checkPrescription, earningsTotals, followUpOpenUntil, isFollowUpOpen, type AppointmentStatusT, type RxCheckResult } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { AuditService } from '../../core/audit.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import { PolicyService } from '../../core/policy.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';
import { dhakaDate } from './appointments.service';

export type RxItemIn = { drug: string; dose?: string; frequency?: string; duration?: string; instructions?: string };

/** Release 2 consultation tools: prescribing safety, templates, tests from Rx, follow-up thread, earnings and front desk. */
@Injectable()
export class ConsultService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private events: EventsService,
    private notifications: NotificationsService,
    private policy: PolicyService,
  ) {}

  private async myDoctor(user: AuthUser) {
    return orThrow(await this.prisma.doctor.findUnique({ where: { userId: user.id } }), 'Doctor');
  }

  // ───────── prescribing ─────────

  searchDrugs(q: string) {
    const term = q.trim();
    if (term.length < 2) return [];
    return this.prisma.drug.findMany({
      where: { OR: [{ name: { contains: term, mode: 'insensitive' } }, { drugClass: { contains: term, mode: 'insensitive' } }] },
      orderBy: { name: 'asc' },
      take: 12,
    });
  }

  /** Allergy / interaction / duplicate check for a patient. Decision support only. */
  async checkForPatient(patientId: string, items: { drug: string }[]): Promise<RxCheckResult> {
    const p = orThrow(
      await this.prisma.patientProfile.findUnique({ where: { id: patientId }, include: { allergies: true, medications: { where: { active: true } } } }),
      'Patient',
    );
    const [drugs, interactions] = await Promise.all([this.prisma.drug.findMany({ select: { name: true, drugClass: true, allergyGroups: true } }), this.prisma.drugInteraction.findMany()]);
    return checkPrescription({
      items,
      allergies: p.allergies.map((a) => a.substance),
      currentMedications: p.medications.map((m) => [m.name, m.dosage].filter(Boolean).join(' ')),
      drugs,
      interactions,
    });
  }

  async check(user: AuthUser, patientId: string, items: { drug: string }[]) {
    await this.policy.assertPatientAccess(user, patientId, 'prescription.safety_check', 'treatment');
    return this.checkForPatient(patientId, items);
  }

  async templates(user: AuthUser) {
    const d = await this.myDoctor(user);
    return this.prisma.rxTemplate.findMany({ where: { doctorId: d.id }, orderBy: { name: 'asc' } });
  }

  async saveTemplate(user: AuthUser, b: { id?: string; name: string; diagnosis?: string; advice?: string; items: RxItemIn[]; investigations?: string[] }) {
    const d = await this.myDoctor(user);
    const data = { name: b.name, diagnosis: b.diagnosis, advice: b.advice, items: b.items, investigations: b.investigations ?? [] };
    if (b.id) {
      const t = await this.prisma.rxTemplate.findFirst({ where: { id: b.id, doctorId: d.id } });
      if (!t) throw new ForbiddenException();
      return this.prisma.rxTemplate.update({ where: { id: b.id }, data });
    }
    return this.prisma.rxTemplate.create({ data: { ...data, doctorId: d.id } });
  }

  async deleteTemplate(user: AuthUser, id: string) {
    const d = await this.myDoctor(user);
    const r = await this.prisma.rxTemplate.deleteMany({ where: { id, doctorId: d.id } });
    if (!r.count) throw new ForbiddenException();
    return { ok: true };
  }

  /** This doctor's most recent signed prescription for the patient (for "repeat last Rx"). */
  async lastRx(user: AuthUser, patientId: string) {
    const d = await this.myDoctor(user);
    await this.policy.assertPatientAccess(user, patientId, 'prescription.repeat', 'treatment');
    return this.prisma.prescription.findFirst({ where: { doctorId: d.id, patientId, signedAt: { not: null } }, orderBy: { createdAt: 'desc' } });
  }

  // ───────── tests from a prescription ─────────

  async testOptions(user: AuthUser, rxId: string) {
    const rx = orThrow(await this.prisma.prescription.findUnique({ where: { id: rxId }, include: { patient: true, doctor: true } }), 'Prescription');
    if (rx.patient.userId !== user.id && rx.doctor.userId !== user.id) throw new ForbiddenException();
    const booked = await this.prisma.testBooking.findMany({ where: { prescriptionId: rx.id }, include: { test: true } });
    const out = [];
    for (const inv of rx.investigations) {
      const words = inv.split(/[\s,/()-]+/).filter((w) => w.length >= 3);
      const tests = await this.prisma.diagnosticTest.findMany({
        where: { active: true, OR: [{ name: { contains: inv, mode: 'insensitive' } }, ...words.map((w) => ({ name: { contains: w, mode: 'insensitive' as const } }))] },
        include: { centre: { include: { org: { select: { name: true, city: true } } } } },
        orderBy: { priceMinor: 'asc' },
        take: 6,
      });
      out.push({
        investigation: inv,
        booking: booked.find((b) => b.test.name.toLowerCase().includes(inv.toLowerCase()) || inv.toLowerCase().includes(b.test.name.toLowerCase())) ?? null,
        options: tests.map((t) => ({ testId: t.id, testName: t.name, centre: t.centre.org.name, city: t.centre.org.city, priceMinor: t.priceMinor, turnaroundHours: t.turnaroundHours, homeCollection: t.centre.homeCollection, preparation: t.preparation })),
      });
    }
    return { prescriptionId: rx.id, items: out };
  }

  /** Reports from tests this doctor ordered for the appointment's patient. */
  async orderedReports(user: AuthUser, appointmentId: string) {
    const d = await this.myDoctor(user);
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id: appointmentId } }), 'Appointment');
    if (a.doctorId !== d.id) throw new ForbiddenException();
    return this.prisma.testBooking.findMany({
      where: { patientId: a.patientId, referredByDoctorId: d.id },
      include: { test: { select: { name: true } }, report: { select: { createdAt: true, summary: true, fileId: true } } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }

  // ───────── follow-up thread ─────────

  async appointmentThread(user: AuthUser, appointmentId: string) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: { doctor: { include: { user: true } }, patient: true } }), 'Appointment');
    const isPatient = a.patient.userId === user.id;
    const isDoctor = a.doctor.userId === user.id;
    if (!isPatient && !isDoctor) throw new ForbiddenException();
    if (a.status !== 'completed') throw new BadRequestException('Follow-up questions open after the consultation is completed');
    let t = await this.prisma.thread.findFirst({ where: { subjectType: 'appointment', subjectId: a.id } });
    if (!t) {
      if (isPatient && !isFollowUpOpen(a.completedAt, a.doctor.followUpWindowDays)) throw new BadRequestException('The follow-up window for this visit has closed. Please book a follow-up visit.');
      t = await this.prisma.thread.create({
        data: {
          subjectType: 'appointment',
          subjectId: a.id,
          title: `Follow-up · ${a.doctor.title} ${a.doctor.user.fullName}`.replace(/Dr\.\s+Dr\./, 'Dr.'),
          participants: { create: [{ userId: a.patient.userId }, { userId: a.doctor.userId }] },
        },
      });
    }
    return { threadId: t.id, openUntil: followUpOpenUntil(a.completedAt, a.doctor.followUpWindowDays) };
  }

  // ───────── earnings ─────────

  async earnings(user: AuthUser, from?: string, to?: string) {
    const d = await this.myDoctor(user);
    const end = to ? new Date(`${to}T23:59:59+06:00`) : new Date();
    const start = from ? new Date(`${from}T00:00:00+06:00`) : new Date(end.getTime() - 29 * 86400_000);
    const appts = await this.prisma.appointment.findMany({ where: { doctorId: d.id, scheduledAt: { gte: start, lte: end } }, select: { id: true, scheduledAt: true, status: true, feeMinor: true, paymentStatus: true, cashPaidMinor: true, mode: true } });
    const paid = appts.filter((a) => a.status === 'completed' && (a.paymentStatus === 'paid' || a.cashPaidMinor != null));
    const rows = paid.map((a) => ({ amountMinor: a.cashPaidMinor ?? a.feeMinor, channel: (a.cashPaidMinor != null ? 'chamber' : 'online') as 'chamber' | 'online', date: dhakaDate(a.scheduledAt) }));
    const totals = earningsTotals(rows);
    const daily = new Map<string, { date: string; grossMinor: number; consults: number }>();
    for (let t = start.getTime(); t <= end.getTime(); t += 86400_000) {
      const k = dhakaDate(new Date(t));
      daily.set(k, { date: k, grossMinor: 0, consults: 0 });
    }
    for (const r of rows) {
      const e = daily.get(r.date) ?? { date: r.date, grossMinor: 0, consults: 0 };
      e.grossMinor += r.amountMinor;
      e.consults += 1;
      daily.set(r.date, e);
    }
    return {
      from: dhakaDate(start),
      to: dhakaDate(end),
      consultsCompleted: appts.filter((a) => a.status === 'completed').length,
      unpaidCompleted: appts.filter((a) => a.status === 'completed' && a.paymentStatus !== 'paid' && a.cashPaidMinor == null).length,
      noShows: appts.filter((a) => a.status === 'no_show').length,
      cancellations: appts.filter((a) => a.status === 'cancelled').length,
      ...totals,
      platformFeeBps: 1000,
      daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
      settlement: {
        status: 'SIMULATED',
        note: 'Online consultation fees are collected by the licensed payment provider and settled to you by them. ReVibe Care does not hold doctors’ funds. Chamber cash is collected by you directly.',
      },
    };
  }

  // ───────── assistants (doctor side) ─────────

  async assistants(user: AuthUser) {
    const d = await this.myDoctor(user);
    const rows = await this.prisma.doctorAssistant.findMany({ where: { doctorId: d.id } });
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, fullName: true, email: true, phone: true } });
    return rows.map((r) => ({ id: r.id, createdAt: r.createdAt, user: users.find((u) => u.id === r.userId) }));
  }

  async addAssistant(user: AuthUser, b: { email?: string; phone?: string; fullName?: string }) {
    const d = await this.myDoctor(user);
    if (!b.email && !b.phone) throw new BadRequestException('Email or phone required');
    let u = await this.prisma.user.findFirst({ where: { OR: [...(b.email ? [{ email: b.email.toLowerCase() }] : []), ...(b.phone ? [{ phone: b.phone }] : [])] } });
    if (u && u.roles.some((r) => r !== 'doctor_assistant' && r !== 'patient')) throw new BadRequestException('That account has another professional role and cannot be added as an assistant');
    if (!u) {
      if (!b.fullName) throw new BadRequestException('Full name required for a new account');
      u = await this.prisma.user.create({ data: { email: b.email?.toLowerCase(), phone: b.phone, fullName: b.fullName, roles: ['doctor_assistant'] } });
    } else if (!u.roles.includes('doctor_assistant')) u = await this.prisma.user.update({ where: { id: u.id }, data: { roles: [...u.roles, 'doctor_assistant'] } });
    const r = await this.prisma.doctorAssistant.upsert({ where: { doctorId_userId: { doctorId: d.id, userId: u.id } }, update: {}, create: { doctorId: d.id, userId: u.id } });
    await this.audit.log(user.id, 'doctor.assistant_added', 'DoctorAssistant', r.id, { assistantUserId: u.id });
    await this.notifications.notify(u.id, { type: 'assistant.added', title: 'You were added as a front-desk assistant', body: `You can now manage the queue for ${d.title} ${user.fullName}.`.replace(/Dr\.\s+Dr\./, 'Dr.'), link: '/app/doctor/front-desk' });
    return r;
  }

  async removeAssistant(user: AuthUser, id: string) {
    const d = await this.myDoctor(user);
    const r = await this.prisma.doctorAssistant.deleteMany({ where: { id, doctorId: d.id } });
    if (!r.count) throw new ForbiddenException();
    await this.audit.log(user.id, 'doctor.assistant_removed', 'DoctorAssistant', id);
    return { ok: true };
  }

  // ───────── front desk (assistant or the doctor) ─────────

  /** The doctor this user manages the front desk for. Assistants only act for their own doctor. */
  async frontDeskDoctor(user: AuthUser, doctorId?: string) {
    const own = await this.prisma.doctor.findUnique({ where: { userId: user.id } });
    if (own && (!doctorId || doctorId === own.id)) return own;
    const links = await this.prisma.doctorAssistant.findMany({ where: { userId: user.id }, include: { doctor: { include: { user: { select: { fullName: true } } } } } });
    const link = doctorId ? links.find((l) => l.doctorId === doctorId) : links[0];
    if (!link) throw new ForbiddenException('You are not a front-desk assistant for this doctor');
    return link.doctor;
  }

  async frontDeskDay(user: AuthUser, date?: string, doctorId?: string) {
    const d = await this.frontDeskDoctor(user, doctorId);
    const day = date ?? dhakaDate(new Date());
    const start = new Date(`${day}T00:00:00+06:00`);
    const appts = await this.prisma.appointment.findMany({
      where: { doctorId: d.id, scheduledAt: { gte: start, lt: new Date(start.getTime() + 86400_000) } },
      // Front-desk view: no clinical content (no notes, intake, prescriptions or records).
      select: {
        id: true, scheduledAt: true, status: true, mode: true, tokenNumber: true, feeMinor: true, paymentStatus: true, cashPaidMinor: true, walkIn: true,
        patient: { select: { user: { select: { fullName: true, phone: true } } } },
        familyMember: { select: { fullName: true, relation: true } },
      },
      orderBy: [{ tokenNumber: 'asc' }],
    });
    const doctor = await this.prisma.doctor.findUniqueOrThrow({ where: { id: d.id }, include: { user: { select: { fullName: true } } } });
    return { doctor: { id: doctor.id, slug: doctor.slug, name: doctor.user.fullName, title: doctor.title }, date: day, appointments: appts };
  }

  async walkIn(user: AuthUser, b: { phone: string; fullName: string; doctorId?: string; reason?: string }) {
    const d = await this.frontDeskDoctor(user, b.doctorId);
    const now = new Date();
    const today = dhakaDate(now);
    const weekday = new Date(`${today}T12:00:00+06:00`).getUTCDay();
    const schedules = await this.prisma.schedule.findMany({ where: { doctorId: d.id, weekday, mode: { in: ['in_person', 'both'] } } });
    if (!schedules.length) throw new BadRequestException('The doctor has no chamber session today');
    const onLeave = await this.prisma.scheduleException.count({ where: { doctorId: d.id, startDate: { lte: today }, endDate: { gte: today } } });
    if (onLeave) throw new BadRequestException('The doctor is on leave today');

    let u = await this.prisma.user.findUnique({ where: { phone: b.phone }, include: { patientProfile: true } });
    if (!u) u = await this.prisma.user.create({ data: { phone: b.phone, fullName: b.fullName, roles: ['patient'], patientProfile: { create: {} } }, include: { patientProfile: true } });
    if (!u.patientProfile) {
      await this.prisma.patientProfile.create({ data: { userId: u.id } });
      if (!u.roles.includes('patient')) await this.prisma.user.update({ where: { id: u.id }, data: { roles: [...u.roles, 'patient'] } });
      u = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, include: { patientProfile: true } });
    }
    const patientId = u.patientProfile!.id;
    const start = new Date(`${today}T00:00:00+06:00`);
    const appt = await this.prisma.$transaction(async (tx) => {
      const sameDay = await tx.appointment.count({ where: { doctorId: d.id, scheduledAt: { gte: start, lt: new Date(start.getTime() + 86400_000) } } });
      // Walk-ins take the current time (ms precision keeps the doctor/time pair unique).
      const a = await tx.appointment.create({
        data: { patientId, doctorId: d.id, scheduledAt: now, mode: 'in_person', status: 'checked_in', reason: b.reason, feeMinor: d.consultationFeeMinor, tokenNumber: sameDay + 1, bookedById: user.id, walkIn: true },
      });
      await this.events.emit('appointment.booked', { appointmentId: a.id, patientId, doctorId: d.id, doctorUserId: d.userId, bookedById: user.id, walkIn: true }, tx);
      return a;
    });
    await this.audit.log(user.id, 'frontdesk.walk_in', 'Appointment', appt.id);
    return { id: appt.id, tokenNumber: appt.tokenNumber, status: appt.status, scheduledAt: appt.scheduledAt, patientName: u.fullName };
  }

  private async frontDeskAppt(user: AuthUser, id: string) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id } }), 'Appointment');
    await this.frontDeskDoctor(user, a.doctorId);
    return a;
  }

  async checkIn(user: AuthUser, id: string) {
    const a = await this.frontDeskAppt(user, id);
    assertTransition(AppointmentStatus, a.status as AppointmentStatusT, 'checked_in');
    const u = await this.prisma.appointment.update({ where: { id }, data: { status: 'checked_in' } });
    await this.audit.log(user.id, 'frontdesk.check_in', 'Appointment', id);
    return { id: u.id, status: u.status };
  }

  async markNoShow(user: AuthUser, id: string) {
    const a = await this.frontDeskAppt(user, id);
    assertTransition(AppointmentStatus, a.status as AppointmentStatusT, 'no_show');
    const u = await this.prisma.appointment.update({ where: { id }, data: { status: 'no_show' } });
    await this.audit.log(user.id, 'frontdesk.no_show', 'Appointment', id);
    return { id: u.id, status: u.status };
  }

  /** Cash collected at the chamber. Recorded for the doctor's books; no money moves through the platform. */
  async markPaidCash(user: AuthUser, id: string, amountMinor?: number) {
    const a = await this.frontDeskAppt(user, id);
    if (a.paymentStatus === 'paid' || a.cashPaidMinor != null) throw new BadRequestException('Already paid');
    if (a.status === 'cancelled') throw new BadRequestException('Appointment is cancelled');
    const u = await this.prisma.appointment.update({ where: { id }, data: { cashPaidMinor: amountMinor ?? a.feeMinor, paymentStatus: 'paid' } });
    await this.audit.log(user.id, 'frontdesk.cash_paid', 'Appointment', id, { amountMinor: u.cashPaidMinor });
    return { id: u.id, paymentStatus: u.paymentStatus, cashPaidMinor: u.cashPaidMinor };
  }
}
