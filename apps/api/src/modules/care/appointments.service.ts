import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { assertTransition, AppointmentStatus, type AppointmentStatusT } from '@medtour/shared';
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
} as const;

@Injectable()
export class AppointmentsService {
  constructor(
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

  async get(user: AuthUser, id: string) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id }, include: apptInclude }), 'Appointment');
    const isPatient = a.patient.userId === user.id;
    const isDoctor = a.doctor.userId === user.id;
    const isStaff = user.roles.some((r) => ['super_admin', 'ops_admin', 'support_agent', 'case_manager'].includes(r));
    if (!isPatient && !isDoctor && !isStaff && a.bookedById !== user.id) throw new ForbiddenException();
    const notes = isDoctor ? await this.prisma.clinicalNote.findMany({ where: { appointmentId: id }, orderBy: { createdAt: 'desc' } }) : [];
    return { ...a, notes: notes.map((n) => ({ id: n.id, createdAt: n.createdAt, aiAssisted: n.aiAssisted, body: this.crypto.decrypt(n.bodyEnc) })), queue: await this.queuePosition(a.id) };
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
    if (!isDoctor && !isPatient && !user.roles.some((r) => ['super_admin', 'ops_admin', 'nurse'].includes(r))) throw new ForbiddenException();
    assertTransition(AppointmentStatus, a.status as AppointmentStatusT, to);
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.appointment.update({ where: { id }, data: { status: to } });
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
}
