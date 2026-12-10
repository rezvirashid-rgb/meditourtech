import { ForbiddenException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { AuditService } from '../../core/audit.service';
import { PolicyService } from '../../core/policy.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';
import { ConsultService } from './consult.service';

export type RxItem = { drug: string; dose?: string; frequency?: string; duration?: string; instructions?: string };

@Injectable()
export class PrescriptionsService {
  constructor(private prisma: PrismaService, private events: EventsService, private audit: AuditService, private policy: PolicyService, private consult: ConsultService) {}

  /** Signing is blocked on an allergy hit unless the doctor overrides with a reason (audited). Interactions only warn. */
  private async safetyGate(user: AuthUser, patientId: string, items: RxItem[], allergyOverrideReason: string | undefined, rxRef: string) {
    const check = await this.consult.checkForPatient(patientId, items);
    if (check.blocking) {
      if (!allergyOverrideReason || allergyOverrideReason.trim().length < 5)
        throw new UnprocessableEntityException({ message: 'Possible allergy conflict. Review the warning and give an override reason to sign.', code: 'RX_ALLERGY_BLOCK', check });
      await this.audit.log(user.id, 'prescription.allergy_override', 'Prescription', rxRef, { reason: allergyOverrideReason.trim(), allergies: check.allergies });
    }
    return check;
  }

  async create(
    user: AuthUser,
    b: { appointmentId: string; diagnosis?: string; advice?: string; followUpDate?: string; items: RxItem[]; investigations?: string[]; sign: boolean; allergyOverrideReason?: string },
  ) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id: b.appointmentId }, include: { doctor: true, patient: true } }), 'Appointment');
    if (a.doctor.userId !== user.id) throw new ForbiddenException('Only the treating doctor can prescribe');
    if (b.sign) await this.safetyGate(user, a.patientId, b.items, b.allergyOverrideReason, `appointment:${a.id}`);
    const rx = await this.prisma.$transaction(async (tx) => {
      const r = await tx.prescription.create({
        data: {
          appointmentId: a.id,
          doctorId: a.doctorId,
          patientId: a.patientId,
          diagnosis: b.diagnosis,
          advice: b.advice,
          followUpDate: b.followUpDate ? new Date(b.followUpDate) : null,
          items: b.items,
          investigations: b.investigations ?? [],
          signedAt: b.sign ? new Date() : null,
        },
      });
      if (b.sign) await this.events.emit('prescription.issued', { prescriptionId: r.id, patientUserId: a.patient.userId, followUpDate: b.followUpDate ?? null }, tx);
      return r;
    });
    await this.audit.log(user.id, b.sign ? 'prescription.sign' : 'prescription.draft', 'Prescription', rx.id);
    return rx;
  }

  async sign(user: AuthUser, id: string, allergyOverrideReason?: string) {
    const rx = orThrow(await this.prisma.prescription.findUnique({ where: { id }, include: { doctor: true, patient: true } }), 'Prescription');
    if (rx.doctor.userId !== user.id) throw new ForbiddenException();
    if (rx.signedAt) return rx;
    await this.safetyGate(user, rx.patientId, rx.items as RxItem[], allergyOverrideReason, id);
    const r = await this.prisma.prescription.update({ where: { id }, data: { signedAt: new Date() } });
    await this.events.emit('prescription.issued', { prescriptionId: id, patientUserId: rx.patient.userId, followUpDate: rx.followUpDate?.toISOString() ?? null });
    await this.audit.log(user.id, 'prescription.sign', 'Prescription', id);
    return r;
  }

  async listMine(user: AuthUser) {
    const p = await this.prisma.patientProfile.findUnique({ where: { userId: user.id } });
    if (!p) return [];
    return this.prisma.prescription.findMany({
      where: { patientId: p.id, signedAt: { not: null } },
      include: { doctor: { include: { user: { select: { fullName: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(user: AuthUser, id: string) {
    const rx = orThrow(
      await this.prisma.prescription.findUnique({
        where: { id },
        include: { doctor: { include: { user: { select: { fullName: true } } } }, patient: { include: { user: { select: { fullName: true } } } } },
      }),
      'Prescription',
    );
    if (rx.doctor.userId !== user.id) await this.policy.assertPatientAccess(user, rx.patientId, `prescription:${id}`, 'treatment');
    return rx;
  }

  async pdf(user: AuthUser, id: string): Promise<Buffer> {
    const rx = await this.get(user, id);
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));
    doc.fillColor('#0A2342').fontSize(20).text('ReVibe Care', { continued: true }).fillColor('#0A6EBD').fontSize(12).text('  Digital Prescription');
    doc.moveDown(0.5).fillColor('#1F2933').fontSize(11);
    doc.text(`${rx.doctor.title} ${rx.doctor.user.fullName}`);
    doc.text(`${rx.doctor.specialties.join(', ')}${rx.doctor.bmdcNumber ? ` · BMDC ${rx.doctor.bmdcNumber}` : ''}`);
    doc.moveDown().text(`Patient: ${rx.patient.user.fullName}`).text(`Date: ${rx.createdAt.toISOString().slice(0, 10)}`).text(`Rx ID: ${rx.id}`);
    if (rx.diagnosis) doc.moveDown().fontSize(12).text(`Diagnosis: ${rx.diagnosis}`);
    doc.moveDown().fontSize(14).fillColor('#0A2342').text('Rx');
    doc.fontSize(11).fillColor('#1F2933');
    (rx.items as RxItem[]).forEach((it, i) => {
      doc.text(`${i + 1}. ${it.drug} ${it.dose ?? ''} — ${it.frequency ?? ''} × ${it.duration ?? ''}`);
      if (it.instructions) doc.fillColor('#555').text(`   ${it.instructions}`).fillColor('#1F2933');
    });
    if (rx.investigations.length) doc.moveDown().text(`Investigations: ${rx.investigations.join(', ')}`);
    if (rx.advice) doc.moveDown().text(`Advice: ${rx.advice}`);
    if (rx.followUpDate) doc.moveDown().text(`Follow-up: ${rx.followUpDate.toISOString().slice(0, 10)}`);
    doc.moveDown(2).fillColor('#0A6EBD').text(rx.signedAt ? `Digitally signed ${rx.signedAt.toISOString()}` : 'DRAFT — not signed');
    doc.end();
    return done;
  }
}
