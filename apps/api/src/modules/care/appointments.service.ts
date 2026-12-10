import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { assertTransition, AppointmentStatus, cancellationRefund, canReschedule, followUpOpenUntil, generateSlots, isFollowUpOpen, type AppointmentStatusT } from '@medtour/shared';
import { NotificationsService } from '../../core/notifications.service';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { IntegrationHub } from '../../core/integrations';
import { AuditService } from '../../core/audit.service';
import { CryptoService } from '../../core/crypto.service';
import { PolicyService } from '../../core/policy.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';

export const dhakaDate = (d: Date) => new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 10);

const apptInclude = {
  doctor: { include: { user: { select: { fullName: true } } } },
  patient: { include: { user: { select: { fullName: true, phone: true } } } },
  telemedicine: true,
  prescriptions: true,
  familyMember: { select: { id: true, fullName: true, relation: true } },
  intake: true,
  review: true,
} as const;

const fmtWhen = (d: Date) => d.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

@Injectable()
export class AppointmentsService {
  private log = new Logger('Appointments');
  constructor(
    private notifications: NotificationsService,
    private prisma: PrismaService,
    private events: EventsService,
    private hub: IntegrationHub,
    private audit: AuditService,
    private crypto: CryptoService,
    private policy: PolicyService,
  ) {}

  private async patientIdFor(user: AuthUser, patientId?: string) {
    if (patientId) {
      // agents/case managers booking on behalf need consent
      await this.policy.assertPatientAccess(user, patientId, 'appointments.book_on_behalf', 'treatment');
      return patientId;
    }
    const p = await this.prisma.patientProfile.findUnique({ where: { userId: user.id } });
    if (!p) throw new ForbiddenException('No patient profile');
    return p.id;
  }

  async book(user: AuthUser, b: { doctorId: string; scheduledAt: string; mode: 'in_person' | 'online'; reason?: string; familyMemberId?: string; patientId?: string; followUpOf?: string }) {
    const patientId = await this.patientIdFor(user, b.patientId);
    const doctor = orThrow(await this.prisma.doctor.findUnique({ where: { id: b.doctorId } }), 'Doctor');
    if (doctor.verificationStatus !== 'verified') throw new BadRequestException('Doctor is not available for booking');
    const at = new Date(b.scheduledAt);
    if (at.getTime() < Date.now() - 60_000) throw new BadRequestException('Cannot book in the past');
    if (b.familyMemberId) {
      const fm = await this.prisma.familyMember.findUnique({ where: { id: b.familyMemberId } });
      if (!fm || fm.patientId !== patientId) throw new BadRequestException('Family member not found on this account');
    }
    if (b.followUpOf) {
      const prev = await this.prisma.appointment.findUnique({ where: { id: b.followUpOf } });
      if (!prev || prev.patientId !== patientId || prev.doctorId !== doctor.id || prev.status !== 'completed') throw new BadRequestException('A follow-up must refer to a completed visit with the same doctor');
    }
    await this.assertSlotOffered(doctor.id, at, b.mode);

    const appt = await this.prisma.$transaction(async (tx) => {
      const clash = await tx.appointment.findFirst({ where: { doctorId: doctor.id, scheduledAt: at, status: { not: 'cancelled' } } });
      if (clash) throw new BadRequestException('Slot already taken');
      const dayStart = new Date(`${dhakaDate(at)}T00:00:00+06:00`);
      const dayEnd = new Date(dayStart.getTime() + 86400_000);
      const sameDay = await tx.appointment.count({ where: { doctorId: doctor.id, scheduledAt: { gte: dayStart, lt: dayEnd } } });
      const a = await tx.appointment.create({
        data: {
          patientId,
          doctorId: doctor.id,
          scheduledAt: at,
          mode: b.mode,
          reason: b.reason,
          familyMemberId: b.familyMemberId,
          followUpOf: b.followUpOf,
          feeMinor: b.followUpOf ? Math.round(doctor.consultationFeeMinor / 2) : b.mode === 'online' ? doctor.onlineFeeMinor : doctor.consultationFeeMinor,
          tokenNumber: sameDay + 1,
          bookedById: user.id,
        },
      });
      await this.events.emit('appointment.booked', { appointmentId: a.id, patientId, doctorId: doctor.id, doctorUserId: doctor.userId, bookedById: user.id }, tx);
      return a;
    });
    if (b.mode === 'online') {
      const room = await this.hub.video.createRoom(appt.id);
      await this.prisma.telemedicineSession.create({ data: { appointmentId: appt.id, provider: this.hub.video.provider, roomName: room.roomName } });
    }
    await this.audit.log(user.id, 'appointment.book', 'Appointment', appt.id);
    return this.get(user, appt.id);
  }

  /** The slot must be one the doctor actually offers (schedule, leave, pause and session caps). */
  private async assertSlotOffered(doctorId: string, at: Date, mode: string, ignoreAppointmentId?: string) {
    const d = orThrow(await this.prisma.doctor.findUnique({ where: { id: doctorId }, include: { schedules: true, exceptions: true } }), 'Doctor');
    const date = dhakaDate(at);
    const day = new Date(`${date}T00:00:00+06:00`);
    const booked = await this.prisma.appointment.findMany({
      where: { doctorId, scheduledAt: { gte: day, lt: new Date(day.getTime() + 86400_000) }, status: { not: 'cancelled' }, ...(ignoreAppointmentId ? { id: { not: ignoreAppointmentId } } : {}) },
      select: { scheduledAt: true },
    });
    const slots = generateSlots({ date, schedules: d.schedules, exceptions: d.exceptions, takenTimes: new Set(booked.map((x) => x.scheduledAt.getTime())), pausedUntil: d.bookingsPausedUntil, mode, now: Date.now() - 60_000 });
    if (!slots.some((s) => new Date(s.time).getTime() === at.getTime())) {
      if (d.exceptions.some((e) => e.startDate <= date && date <= e.endDate)) throw new BadRequestException('The doctor is on leave that day');
      if (d.bookingsPausedUntil && d.bookingsPausedUntil > at) throw new BadRequestException('The doctor has paused new bookings for now');
      throw new BadRequestException('That slot is not available. Please pick another time.');
    }
  }

  async get(user: AuthUser, id: string) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id }, include: apptInclude }), 'Appointment');
    const isPatient = a.patient.userId === user.id;
    const isDoctor = a.doctor.userId === user.id;
    const isStaff = user.roles.some((r) => ['super_admin', 'ops_admin', 'support_agent', 'case_manager'].includes(r));
    if (!isPatient && !isDoctor && !isStaff && a.bookedById !== user.id) throw new ForbiddenException();
    const notes = isDoctor ? await this.prisma.clinicalNote.findMany({ where: { appointmentId: id }, orderBy: { createdAt: 'desc' } }) : [];
    const sharedRecords = a.intake?.recordIds.length
      ? await this.prisma.medicalRecord.findMany({ where: { id: { in: a.intake.recordIds }, patientId: a.patientId }, select: { id: true, title: true, type: true, recordDate: true, aiStatus: true } })
      : [];
    if (isDoctor && sharedRecords.length) await this.policy.decidePatientAccess(user, a.patientId, `appointment.intake_records:${id}`, 'treatment');
    const vs = await this.prisma.visitSummary.findUnique({ where: { appointmentId: id } });
    // Patients only ever see the doctor-approved text.
    const visitSummary = vs ? (isDoctor ? vs : vs.status === 'approved' ? { status: vs.status, body: vs.body, approvedAt: vs.approvedAt, aiAssisted: vs.aiAssisted } : null) : null;
    const thread = a.status === 'completed' ? await this.prisma.thread.findFirst({ where: { subjectType: 'appointment', subjectId: id }, select: { id: true } }) : null;
    const followUp = {
      windowDays: a.doctor.followUpWindowDays,
      openUntil: followUpOpenUntil(a.completedAt, a.doctor.followUpWindowDays),
      open: a.status === 'completed' && isFollowUpOpen(a.completedAt, a.doctor.followUpWindowDays),
      threadId: thread?.id ?? null,
    };
    return {
      ...a,
      visitSummary,
      followUp,
      sharedRecords,
      notes: notes.map((n) => ({ id: n.id, createdAt: n.createdAt, aiAssisted: n.aiAssisted, body: this.crypto.decrypt(n.bodyEnc) })),
      queue: await this.queuePosition(a.id),
      policy: { reschedule: canReschedule(a), cancellation: cancellationRefund(a, isDoctor) },
    };
  }

  async listForPatient(user: AuthUser) {
    const p = await this.prisma.patientProfile.findUnique({ where: { userId: user.id } });
    if (!p) return [];
    return this.prisma.appointment.findMany({ where: { patientId: p.id }, include: apptInclude, orderBy: { scheduledAt: 'desc' } });
  }

  async listForDoctor(user: AuthUser, date?: string) {
    const d = orThrow(await this.prisma.doctor.findUnique({ where: { userId: user.id } }), 'Doctor');
    const where: Record<string, unknown> = { doctorId: d.id };
    if (date) {
      const start = new Date(`${date}T00:00:00+06:00`);
      where.scheduledAt = { gte: start, lt: new Date(start.getTime() + 86400_000) };
    }
    return this.prisma.appointment.findMany({ where, include: apptInclude, orderBy: [{ scheduledAt: 'asc' }] });
  }

  /** Digital queue for a doctor's day: token order, live position and estimated wait. */
  async queue(doctorId: string, date: string) {
    const d = orThrow(await this.prisma.doctor.findUnique({ where: { id: doctorId } }), 'Doctor');
    const start = new Date(`${date}T00:00:00+06:00`);
    const appts = await this.prisma.appointment.findMany({
      where: { doctorId, scheduledAt: { gte: start, lt: new Date(start.getTime() + 86400_000) }, status: { notIn: ['cancelled', 'no_show'] } },
      include: { patient: { include: { user: { select: { fullName: true } } } } },
      orderBy: [{ scheduledAt: 'asc' }, { tokenNumber: 'asc' }],
    });
    const waiting = appts.filter((a) => ['booked', 'confirmed', 'checked_in'].includes(a.status));
    const current = appts.find((a) => a.status === 'in_consultation') ?? null;
    return {
      doctorId,
      date,
      avgConsultMinutes: d.avgConsultMinutes,
      current: current ? { id: current.id, token: current.tokenNumber } : null,
      waiting: waiting.map((a, i) => ({
        id: a.id,
        token: a.tokenNumber,
        patientFirstName: a.patient.user.fullName.split(' ')[0],
        status: a.status,
        scheduledAt: a.scheduledAt,
        position: i + 1,
        estimatedWaitMinutes: (i + (current ? 1 : 0)) * d.avgConsultMinutes,
      })),
      completed: appts.filter((a) => a.status === 'completed').length,
    };
  }

  async queuePosition(appointmentId: string) {
    const a = await this.prisma.appointment.findUnique({ where: { id: appointmentId } });
    if (!a || ['completed', 'cancelled', 'no_show'].includes(a.status)) return null;
    const date = dhakaDate(a.scheduledAt);
    const q = await this.queue(a.doctorId, date);
    return q.waiting.find((w) => w.id === a.id) ?? (q.current?.id === a.id ? { position: 0, estimatedWaitMinutes: 0, token: a.tokenNumber } : null);
  }

  async transition(user: AuthUser, id: string, to: AppointmentStatusT) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id }, include: { doctor: true, patient: true } }), 'Appointment');
    const isDoctor = a.doctor.userId === user.id;
    const isPatient = a.patient.userId === user.id;
    if (isPatient && to !== 'cancelled') throw new ForbiddenException('Patients can only cancel');
    if (to === 'cancelled') return this.cancel(user, id);
    const isAssistant = !isDoctor && !isPatient && !!(await this.prisma.doctorAssistant.findFirst({ where: { userId: user.id, doctorId: a.doctorId } }));
    if (isAssistant && !['confirmed', 'checked_in', 'no_show'].includes(to)) throw new ForbiddenException('Front-desk assistants can confirm, check in or mark no-show only');
    if (!isDoctor && !isPatient && !isAssistant && !user.roles.some((r) => ['super_admin', 'ops_admin', 'nurse'].includes(r))) throw new ForbiddenException();
    assertTransition(AppointmentStatus, a.status as AppointmentStatusT, to);
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.appointment.update({ where: { id }, data: { status: to, ...(to === 'completed' ? { completedAt: new Date() } : {}) } });
      if (to === 'in_consultation') await tx.telemedicineSession.updateMany({ where: { appointmentId: id }, data: { startedAt: new Date() } });
      if (to === 'completed') {
        await tx.telemedicineSession.updateMany({ where: { appointmentId: id }, data: { endedAt: new Date() } });
        await this.events.emit('consultation.completed', { appointmentId: id, patientId: a.patientId, doctorId: a.doctorId }, tx);
      }
      await this.events.emit('appointment.status_changed', { appointmentId: id, from: a.status, to, patientUserId: a.patient.userId, doctorUserId: a.doctor.userId }, tx);
      return u;
    });
    await this.audit.log(user.id, `appointment.${to}`, 'Appointment', id);
    return updated;
  }

  async addNote(user: AuthUser, appointmentId: string, body: { subjective?: string; objective?: string; assessment?: string; plan?: string }, aiAssisted = false) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: { doctor: true } }), 'Appointment');
    if (a.doctor.userId !== user.id) throw new ForbiddenException('Only the treating doctor can write notes');
    const n = await this.prisma.clinicalNote.create({ data: { appointmentId, doctorId: a.doctorId, patientId: a.patientId, bodyEnc: this.crypto.encrypt(body), aiAssisted } });
    await this.audit.log(user.id, 'clinical_note.create', 'ClinicalNote', n.id);
    return { id: n.id, createdAt: n.createdAt };
  }

  // ---- Release 1: reschedule, cancellation policy, intake, reminders ----

  async reschedule(user: AuthUser, id: string, scheduledAt: string, mode?: 'in_person' | 'online') {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id }, include: { patient: true, doctor: true } }), 'Appointment');
    if (a.patient.userId !== user.id && a.bookedById !== user.id) throw new ForbiddenException();
    const ok = canReschedule(a);
    if (!ok.ok) throw new BadRequestException(ok.reason);
    const at = new Date(scheduledAt);
    const newMode = mode ?? (a.mode as 'in_person' | 'online');
    if (newMode !== a.mode) throw new BadRequestException('To switch between chamber and video, cancel and book again');
    await this.assertSlotOffered(a.doctorId, at, newMode, a.id);
    const updated = await this.prisma.$transaction(async (tx) => {
      const clash = await tx.appointment.findFirst({ where: { doctorId: a.doctorId, scheduledAt: at, status: { not: 'cancelled' }, id: { not: id } } });
      if (clash) throw new BadRequestException('Slot already taken');
      const dayStart = new Date(`${dhakaDate(at)}T00:00:00+06:00`);
      const sameDay = await tx.appointment.count({ where: { doctorId: a.doctorId, scheduledAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 86400_000) }, id: { not: id } } });
      const u = await tx.appointment.update({
        where: { id },
        data: { scheduledAt: at, rescheduledFrom: a.scheduledAt, rescheduleCount: { increment: 1 }, tokenNumber: sameDay + 1, status: 'booked', reminder24hAt: null, reminder2hAt: null },
      });
      await this.events.emit('appointment.status_changed', { appointmentId: id, from: a.status, to: 'booked', rescheduled: true, patientUserId: a.patient.userId, doctorUserId: a.doctor.userId }, tx);
      return u;
    });
    await this.notifications.notify(a.doctor.userId, { type: 'appointment', title: 'Appointment rescheduled', body: `Token ${updated.tokenNumber} moved from ${fmtWhen(a.scheduledAt)} to ${fmtWhen(at)}`, link: `/app/doctor/appointments/${id}` });
    await this.audit.log(user.id, 'appointment.reschedule', 'Appointment', id);
    return this.get(user, id);
  }

  /** Cancels under the published policy. Refunds are recorded as due and processed by finance through the payment gateway. */
  async cancel(user: AuthUser, id: string, reason?: string) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id }, include: { patient: true, doctor: true } }), 'Appointment');
    const isDoctor = a.doctor.userId === user.id;
    const isPatient = a.patient.userId === user.id || a.bookedById === user.id;
    if (!isDoctor && !isPatient && !user.roles.some((r) => ['super_admin', 'ops_admin'].includes(r))) throw new ForbiddenException();
    assertTransition(AppointmentStatus, a.status as AppointmentStatusT, 'cancelled');
    const refund = cancellationRefund(a, !isPatient);
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.appointment.update({ where: { id }, data: { status: 'cancelled', cancelledAt: new Date(), cancelReason: reason ?? null, refundDueMinor: refund.refundMinor || null } });
      await this.events.emit('appointment.status_changed', { appointmentId: id, from: a.status, to: 'cancelled', byDoctor: isDoctor, refundDueMinor: refund.refundMinor, patientUserId: a.patient.userId, doctorUserId: a.doctor.userId }, tx);
      return u;
    });
    const money = (m: number) => `${(m / 100).toLocaleString('en-BD')} BDT`;
    const other = isDoctor ? a.patient.userId : a.doctor.userId;
    await this.notifications.notify(other, {
      type: 'appointment',
      title: 'Appointment cancelled',
      body: `${fmtWhen(a.scheduledAt)} was cancelled${isDoctor ? ' by the doctor' : ''}.${isDoctor && refund.refundMinor ? ` A full refund of ${money(refund.refundMinor)} is being processed.` : ''}`,
      link: isDoctor ? `/app/patient/appointments/${id}` : `/app/doctor/appointments/${id}`,
      channels: isDoctor ? ['in_app', 'sms'] : ['in_app'],
    });
    await this.audit.log(user.id, 'appointment.cancelled', 'Appointment', id);
    return { ...updated, refund };
  }

  /**
   * Pre-visit intake. Sharing records creates an explicit, time-limited consent for this doctor
   * (records.read, purpose treatment, expires 30 days after the visit) that the patient can revoke.
   */
  async saveIntake(user: AuthUser, id: string, b: { symptoms: string; duration?: string; currentMeds?: string; questions?: string; recordIds?: string[] }) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id }, include: { patient: true, doctor: true, intake: true } }), 'Appointment');
    if (a.patient.userId !== user.id && a.bookedById !== user.id) throw new ForbiddenException();
    if (['completed', 'cancelled', 'no_show'].includes(a.status)) throw new BadRequestException('This visit is closed');
    const recordIds = [...new Set(b.recordIds ?? [])];
    if (recordIds.length) {
      const owned = await this.prisma.medicalRecord.count({ where: { id: { in: recordIds }, patientId: a.patientId } });
      if (owned !== recordIds.length) throw new BadRequestException('Some records do not belong to this patient');
    }
    const expiresAt = new Date(a.scheduledAt.getTime() + 30 * 86400_000);
    const intake = await this.prisma.$transaction(async (tx) => {
      let consentId = a.intake?.consentId ?? null;
      if (recordIds.length && !consentId) {
        const c = await tx.consent.create({ data: { patientId: a.patientId, granteeUserId: a.doctor.userId, scopes: ['records.read'], purpose: 'treatment', expiresAt } });
        consentId = c.id;
      } else if (!recordIds.length && consentId) {
        await tx.consent.update({ where: { id: consentId }, data: { revokedAt: new Date() } });
        consentId = null;
      }
      const data = { symptoms: b.symptoms, duration: b.duration ?? null, currentMeds: b.currentMeds ?? null, questions: b.questions ?? null, recordIds, consentId };
      return tx.appointmentIntake.upsert({ where: { appointmentId: id }, create: { appointmentId: id, ...data }, update: data });
    });
    if (!a.intake) await this.notifications.notify(a.doctor.userId, { type: 'appointment', title: 'Pre-visit form received', body: `Token ${a.tokenNumber} · ${fmtWhen(a.scheduledAt)}${recordIds.length ? ` · ${recordIds.length} record(s) shared` : ''}`, link: `/app/doctor/appointments/${id}` });
    await this.audit.log(user.id, 'appointment.intake', 'Appointment', id);
    return intake;
  }

  /** Reminders 24h and 2h before (in-app + simulated SMS). Idempotent via reminder*At stamps. */
  @Interval(60_000)
  async sendReminders(now = Date.now()) {
    if (process.env.OUTBOX_DISPATCH === 'false') return 0;
    let sent = 0;
    for (const [field, hours] of [['reminder24hAt', 24], ['reminder2hAt', 2]] as const) {
      const due = await this.prisma.appointment.findMany({
        where: { status: { in: ['booked', 'confirmed'] }, [field]: null, scheduledAt: { gt: new Date(now), lte: new Date(now + hours * 3600_000) } },
        include: { doctor: { include: { user: { select: { fullName: true } } } }, patient: true },
        take: 100,
      });
      for (const a of due) {
        // Skip the 24h reminder for bookings made inside the window; the 2h one still goes out.
        const claimed = await this.prisma.appointment.updateMany({ where: { id: a.id, [field]: null }, data: { [field]: new Date(now) } });
        if (!claimed.count) continue;
        if (hours === 24 && a.createdAt.getTime() > now - 3600_000 * 1) continue;
        await this.notifications.notify(a.patient.userId, {
          type: 'reminder',
          title: hours === 24 ? 'Appointment tomorrow' : 'Appointment in 2 hours',
          body: `${a.doctor.user.fullName} · ${fmtWhen(a.scheduledAt)}${a.mode === 'online' ? ' · video consultation' : ` · token ${a.tokenNumber}`}`,
          link: `/app/patient/appointments/${a.id}`,
          channels: ['in_app', 'sms'],
        });
        sent++;
      }
    }
    if (sent) this.log.log(`sent ${sent} reminder(s)`);
    return sent;
  }
}
