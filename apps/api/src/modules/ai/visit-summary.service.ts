import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AI_DISCLAIMER_CLINICAL } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { CryptoService } from '../../core/crypto.service';
import { AuditService } from '../../core/audit.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';
import { AgentsService } from './agents.service';
import type { ContentPart } from './ai.gateway';

const SummaryOut = z.object({ summary: z.string().min(20).max(6000) });
type RxItem = { drug: string; dose?: string; frequency?: string; duration?: string; instructions?: string };
type Soap = { subjective?: string; objective?: string; assessment?: string; plan?: string };

const fmtDate = (d: Date) => d.toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Plain-language visit summary. AI may draft it from the doctor's own note and signed prescription;
 * only the treating doctor can edit and approve it, and patients only ever see the approved text.
 */
@Injectable()
export class VisitSummaryService {
  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private audit: AuditService,
    private events: EventsService,
    private notifications: NotificationsService,
    private agents: AgentsService,
  ) {}

  private async load(user: AuthUser, appointmentId: string) {
    const a = orThrow(
      await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: { doctor: { include: { user: { select: { fullName: true } } } }, patient: true, visitSummary: true } }),
      'Appointment',
    );
    if (a.doctor.userId !== user.id) throw new ForbiddenException('Only the treating doctor can write the visit summary');
    return a;
  }

  async get(user: AuthUser, appointmentId: string) {
    const a = await this.load(user, appointmentId);
    return a.visitSummary;
  }

  async draft(user: AuthUser, appointmentId: string) {
    const a = await this.load(user, appointmentId);
    if (a.visitSummary?.status === 'approved') throw new BadRequestException('Already approved. Edit the text instead of drafting again.');
    const note = await this.prisma.clinicalNote.findFirst({ where: { appointmentId }, orderBy: { createdAt: 'desc' } });
    const soap = (note ? this.crypto.decrypt<Soap>(note.bodyEnc) : null) ?? {};
    const rx = await this.prisma.prescription.findFirst({ where: { appointmentId, signedAt: { not: null } }, orderBy: { createdAt: 'desc' } });
    if (!note && !rx) throw new BadRequestException('Write a consultation note or sign a prescription first');
    const items = (rx?.items as RxItem[] | undefined) ?? [];

    // PHI-minimised: no names, phone numbers or identifiers; only the clinical content the doctor wrote.
    const context = {
      assessment: soap.assessment ?? null,
      plan: soap.plan ?? null,
      patientReported: soap.subjective ?? null,
      diagnosis: rx?.diagnosis ?? null,
      medicines: items.map((i) => [i.drug, i.dose, i.frequency, i.duration && `for ${i.duration}`, i.instructions].filter(Boolean).join(', ')),
      tests: rx?.investigations ?? [],
      advice: rx?.advice ?? null,
      followUpDate: rx?.followUpDate ? fmtDate(rx.followUpDate) : null,
    };
    const simulate = () => {
      // The simulated state is shown to the doctor via the AI notice; the text itself is what the patient may receive.
      const lines: string[] = [];
      lines.push('What we found');
      lines.push(context.diagnosis || context.assessment ? `Your doctor's assessment: ${context.diagnosis ?? context.assessment}.` : 'Your doctor reviewed your symptoms today.');
      if (context.medicines.length) {
        lines.push('', 'Your medicines and how to take them');
        for (const m of context.medicines) lines.push(`• ${m}`);
        lines.push('Take them exactly as written. Do not stop early without asking your doctor.');
      }
      if (context.tests.length) lines.push('', 'Tests to do', `• ${context.tests.join('\n• ')}`, 'You can book these from your appointment page.');
      if (context.advice || context.plan) lines.push('', 'What you can do at home', context.advice ?? context.plan ?? '');
      lines.push('', 'Come back or seek care urgently if', '• Your symptoms get much worse or new severe symptoms appear', '• You have difficulty breathing, chest pain, fainting or confusion', '• You develop a rash, swelling of the face or lips after a new medicine');
      if (context.followUpDate) lines.push('', `Follow-up: ${context.followUpDate}.`);
      return { summary: lines.join('\n') };
    };
    const content: ContentPart[] = [
      {
        type: 'text',
        text:
          'Write a short, plain-language visit summary for the patient (reading age about 12, no jargon, second person). ' +
          'Use only the doctor-written facts below; do not add diagnoses, medicines or doses that are not listed. ' +
          'Sections: What we found; Your medicines and how to take them; Tests to do; What you can do at home; Come back or seek care urgently if; Follow-up. Skip empty sections.\n\n' +
          `Doctor-written facts (JSON):\n${JSON.stringify(context, null, 2)}`,
      },
    ];
    const res = await this.agents.runStructured('clinical_assistant', { trigger: 'user', actorUserId: user.id, subjectType: 'Appointment', subjectId: appointmentId, inputSummary: 'visit summary draft' }, { content, schema: SummaryOut, simulate });
    const vs = await this.prisma.visitSummary.upsert({
      where: { appointmentId },
      create: { appointmentId, draft: res.output.summary, aiAssisted: true },
      update: { draft: res.output.summary, aiAssisted: true },
    });
    await this.audit.log(user.id, 'visit_summary.ai_draft', 'VisitSummary', vs.id, { runId: res.runId });
    return { ...vs, runId: res.runId, simulated: res.simulated, disclaimer: AI_DISCLAIMER_CLINICAL };
  }

  async edit(user: AuthUser, appointmentId: string, text: string) {
    const a = await this.load(user, appointmentId);
    const approved = a.visitSummary?.status === 'approved';
    const vs = await this.prisma.visitSummary.upsert({
      where: { appointmentId },
      create: { appointmentId, draft: text },
      // Editing an approved summary updates what the patient sees (still the doctor's own words).
      update: approved ? { draft: text, body: text, approvedAt: new Date() } : { draft: text },
    });
    await this.audit.log(user.id, 'visit_summary.edit', 'VisitSummary', vs.id);
    return vs;
  }

  async approve(user: AuthUser, appointmentId: string) {
    const a = await this.load(user, appointmentId);
    const draft = a.visitSummary?.draft?.trim();
    if (!draft) throw new BadRequestException('Nothing to approve yet');
    const vs = await this.prisma.$transaction(async (tx) => {
      const v = await tx.visitSummary.update({ where: { appointmentId }, data: { body: draft, status: 'approved', approvedAt: new Date(), approvedById: user.id } });
      await this.events.emit('visit_summary.approved', { appointmentId, visitSummaryId: v.id, patientUserId: a.patient.userId }, tx);
      return v;
    });
    await this.audit.log(user.id, 'visit_summary.approve', 'VisitSummary', vs.id);
    const doc = `${a.doctor.title} ${a.doctor.user.fullName}`.replace(/Dr\.\s+Dr\./, 'Dr.');
    await this.notifications.notify(a.patient.userId, { type: 'visit_summary.approved', title: 'Your visit summary is ready', body: `${doc} has shared a summary of your visit.`, link: `/app/patient/appointments/${appointmentId}`, channels: ['in_app', 'sms'] });
    return vs;
  }
}
