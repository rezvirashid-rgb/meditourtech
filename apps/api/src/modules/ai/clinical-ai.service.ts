import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  AI_DISCLAIMER_CLINICAL,
  AI_DISCLAIMER_PATIENT,
  ClinicalSuggestions,
  ClinicalSuggestionsT,
  detectRedFlags,
  NavigatorResult,
  NavigatorResultT,
  ReportSummary,
  ReportSummaryT,
} from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { CryptoService } from '../../core/crypto.service';
import { StorageService } from '../../core/storage.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import { PolicyService } from '../../core/policy.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';
import { DoctorsService } from '../care/doctors.service';
import { AgentsService } from './agents.service';
import type { ContentPart } from './ai.gateway';

const SPECIALTY_HINTS: [RegExp, string, string][] = [
  [/chest|heart|palpitation|bp|blood pressure|বুকে/i, 'Cardiology', 'Chest or heart-related symptoms are assessed by a cardiologist.'],
  [/headache|migraine|numb|seizure|dizz|memory|মাথা/i, 'Neurology', 'Headache, numbness or dizziness can need a neurological assessment.'],
  [/stomach|abdomen|acid|gastric|liver|jaundice|diarrh|constipat|পেট/i, 'Gastroenterology', 'Digestive and liver symptoms are handled by gastroenterology.'],
  [/joint|knee|back pain|bone|fracture|shoulder|হাঁটু/i, 'Orthopedics', 'Joint, bone and back problems are assessed by orthopedics.'],
  [/skin|rash|itch|acne|ত্বক/i, 'Dermatology', 'Skin conditions are assessed by a dermatologist.'],
  [/cough|asthma|breath|wheez|কাশি/i, 'Pulmonology', 'Breathing and long-lasting cough are assessed by a chest specialist.'],
  [/sugar|diabet|thyroid|weight gain|hormone/i, 'Endocrinology', 'Blood sugar, thyroid and hormone issues are handled by endocrinology.'],
  [/urine|kidney|stone|prostate/i, 'Urology', 'Urinary and kidney-stone symptoms are assessed by urology.'],
  [/period|pregnan|menstru|pelvic/i, 'Obstetrics & Gynecology', 'Menstrual and pregnancy concerns are handled by gynecology.'],
  [/ear|nose|throat|sinus|tonsil/i, 'ENT', 'Ear, nose and throat problems are assessed by an ENT specialist.'],
  [/eye|vision|blurr/i, 'Ophthalmology', 'Eye and vision problems are assessed by an ophthalmologist.'],
  [/anxiety|depress|sleep|stress|panic/i, 'Psychiatry', 'Mood, anxiety and sleep concerns can be discussed with a psychiatrist.'],
  [/child|baby|infant/i, 'Pediatrics', 'Children are best assessed by a pediatrician.'],
  [/lump|tumou?r|cancer/i, 'Oncology', 'A lump or suspected tumour should be evaluated promptly; an oncologist may be involved.'],
];

const LAB_LINE = /^\s*([A-Za-z][A-Za-z0-9 ,\-/()%.]*?)\s*[:\t]\s*([<>]?\d+(?:\.\d+)?)\s*([A-Za-z%/µμ0-9.^]*)\s*(?:\(?\s*(?:ref(?:erence)?[:\s]*)?(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*\)?)?/i;

/** PHI-minimised age in years. */
function age(dob?: Date | null) {
  if (!dob) return null;
  return Math.floor((Date.now() - dob.getTime()) / (365.25 * 86400_000));
}

@Injectable()
export class ClinicalAiService implements OnModuleInit {
  private log = new Logger('ClinicalAI');

  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private storage: StorageService,
    private events: EventsService,
    private notifications: NotificationsService,
    private policy: PolicyService,
    private doctors: DoctorsService,
    private agents: AgentsService,
  ) {}

  onModuleInit() {
    // Document Intake runs on every uploaded record (event-driven, idempotent per record).
    this.events.on('record.uploaded', async (p: { recordId: string }) => {
      await this.intake(p.recordId, 'event');
    });
  }

  // ───────── Patient Navigator ─────────

  async navigate(user: AuthUser, input: { symptoms: string; age?: number; gender?: string; durationDays?: number }) {
    const redFlags = detectRedFlags(input.symptoms);
    const simulate = (): NavigatorResultT => {
      const hits = SPECIALTY_HINTS.filter(([re]) => re.test(input.symptoms)).slice(0, 3);
      const suggestions = hits.length ? hits.map(([, specialty, reason]) => ({ specialty, reason })) : [{ specialty: 'General Medicine', reason: 'A general physician (General Medicine) can assess these symptoms first and refer you if needed.' }];
      return {
        urgent: redFlags.length > 0,
        urgentMessage: redFlags.length ? `Your description mentions ${redFlags.join(', ')}. Please seek emergency care now (call 999 or go to the nearest emergency department).` : null,
        suggestedSpecialties: suggestions,
        explanation: '[SIMULATED AI] Based on keywords in your description, these specialties are a reasonable first step. A doctor will ask about when it started, what makes it better or worse, and your medical history.',
        questionsToAskDoctor: ['What could be causing this?', 'Which tests do I need, and why?', 'What warning signs should make me come back urgently?', 'Are there lifestyle changes that would help?'],
      };
    };
    const content: ContentPart[] = [
      { type: 'text', text: `Patient-reported symptoms: """${input.symptoms.slice(0, 4000)}"""\nAge: ${input.age ?? 'not given'}; gender: ${input.gender ?? 'not given'}; duration: ${input.durationDays ? `${input.durationDays} days` : 'not given'}.` },
    ];
    const { runId, output, simulated } = await this.agents.runStructured('patient_navigator', { trigger: 'user', actorUserId: user.id, subjectType: 'navigator', inputSummary: `symptoms (${input.symptoms.length} chars)` }, { content, schema: NavigatorResult, simulate });
    // Deterministic red-flag guard: the keyword check overrides the model if it under-calls urgency.
    const result: NavigatorResultT = redFlags.length && !output.urgent ? { ...output, urgent: true, urgentMessage: simulate().urgentMessage } : output;
    const doctors = result.urgent ? [] : (await Promise.all(result.suggestedSpecialties.slice(0, 2).map((s) => this.doctors.search({ specialty: s.specialty })))).flatMap((r) => r.items.slice(0, 3));
    return { runId, simulated, disclaimer: AI_DISCLAIMER_PATIENT, redFlagsDetected: redFlags, ...result, doctors };
  }

  // ───────── Document Intake ─────────

  async intake(recordId: string, trigger: 'event' | 'user', actorUserId?: string) {
    const rec = orThrow(await this.prisma.medicalRecord.findUnique({ where: { id: recordId }, include: { file: true } }), 'Record');
    if (trigger === 'event' && rec.aiStatus !== 'pending') return null; // idempotent on redelivery
    const content: ContentPart[] = [{ type: 'text', text: `Document title: ${rec.title}. Declared type: ${rec.type}. Source: ${rec.source}.` }];
    let rawText = '';
    if (rec.file) {
      const buf = await this.storage.read(rec.file.storageKey);
      const mt = rec.file.mimeType;
      if (mt === 'application/pdf') content.push({ type: 'pdf', base64: buf.toString('base64'), title: rec.title });
      else if (mt === 'image/jpeg' || mt === 'image/png' || mt === 'image/webp') content.push({ type: 'image', base64: buf.toString('base64'), mediaType: mt });
      else {
        rawText = buf.toString('utf8').slice(0, 100_000);
        content.push({ type: 'text', text: `Document text:\n"""${rawText}"""` });
      }
    }
    const simulate = (): ReportSummaryT => this.simulateExtraction(rec.type, rec.title, rawText);
    try {
      const { runId, output } = await this.agents.runStructured(
        'document_intake',
        { trigger, triggerRef: recordId, actorUserId, subjectType: 'MedicalRecord', subjectId: recordId, inputSummary: `${rec.type} ${rec.file?.mimeType ?? ''}` },
        { content, schema: ReportSummary, simulate },
      );
      const needsReview = output.confidence === 'low' || output.redFlags.length > 0;
      await this.prisma.medicalRecord.update({ where: { id: recordId }, data: { extractedEnc: this.crypto.encrypt({ ...output, runId }), aiStatus: needsReview ? 'needs_review' : 'processed' } });
      const patient = await this.prisma.patientProfile.findUnique({ where: { id: rec.patientId } });
      if (patient) {
        await this.notifications.notify(patient.userId, {
          type: 'record_processed',
          title: 'Your report summary is ready',
          body: `${rec.title}: ${output.keyFindings.filter((f) => f.flag !== 'normal').length} item(s) outside the normal range or needing attention. Please discuss with your doctor.`,
          link: `/app/patient/records/${recordId}`,
        });
      }
      return { runId, ...output, aiStatus: needsReview ? 'needs_review' : 'processed' };
    } catch (e) {
      await this.prisma.medicalRecord.update({ where: { id: recordId }, data: { aiStatus: 'failed' } });
      throw e;
    }
  }

  private simulateExtraction(type: string, title: string, text: string): ReportSummaryT {
    const findings: ReportSummaryT['keyFindings'] = [];
    text.split(/\r?\n/).forEach((line, i) => {
      const m = LAB_LINE.exec(line);
      if (!m) return;
      const [, name, valueStr, unit, lo, hi] = m;
      const v = parseFloat(valueStr.replace(/[<>]/, ''));
      let flag: 'normal' | 'high' | 'low' | 'unknown' = 'unknown';
      if (lo && hi) flag = v < parseFloat(lo) ? 'low' : v > parseFloat(hi) ? 'high' : 'normal';
      findings.push({ finding: name.trim(), value: `${valueStr}${unit ? ' ' + unit : ''}`, flag, source: `line ${i + 1}` });
    });
    const abnormal = findings.filter((f) => f.flag === 'high' || f.flag === 'low');
    const meds = [...text.matchAll(/\b(?:tab|cap|inj|syp)\.?\s+([A-Z][a-zA-Z]+(?:\s\d+\s?mg)?)/g)].map((m) => m[1]);
    const dx = [...text.matchAll(/(?:diagnosis|impression|dx)\s*[:\-]\s*([^\n]+)/gi)].map((m) => m[1].trim());
    return {
      documentType: type,
      summary: `[SIMULATED AI] ${title}: ${findings.length} measurable value(s) found, ${abnormal.length} outside the printed reference range${abnormal.length ? ` (${abnormal.map((f) => f.finding).join(', ')})` : ''}.`,
      keyFindings: findings.slice(0, 50),
      medications: meds,
      diagnosesMentioned: dx,
      redFlags: detectRedFlags(text),
      missingInformation: text ? (findings.length ? [] : ['No structured values detected']) : ['Scanned/binary document — simulated provider cannot read it; connect the Claude provider for extraction'],
      confidence: text && findings.length ? 'medium' : 'low',
    };
  }

  async recordSummary(user: AuthUser, recordId: string) {
    const rec = orThrow(await this.prisma.medicalRecord.findUnique({ where: { id: recordId } }), 'Record');
    await this.policy.assertPatientAccess(user, rec.patientId, `record:${recordId}:ai_summary`, 'treatment');
    return { recordId, aiStatus: rec.aiStatus, disclaimer: AI_DISCLAIMER_CLINICAL, summary: this.crypto.decrypt<ReportSummaryT & { runId: string }>(rec.extractedEnc) };
  }

  async resummarize(user: AuthUser, recordId: string) {
    const rec = orThrow(await this.prisma.medicalRecord.findUnique({ where: { id: recordId } }), 'Record');
    await this.policy.assertPatientAccess(user, rec.patientId, `record:${recordId}:ai_summary`, 'ai_processing');
    return this.intake(recordId, 'user', user.id);
  }

  // ───────── Clinical Assistant ─────────

  async clinicalAssist(user: AuthUser, input: { patientId: string; appointmentId?: string; question?: string }) {
    await this.policy.assertPatientAccess(user, input.patientId, 'patient:clinical_context', 'treatment');
    const p = orThrow(
      await this.prisma.patientProfile.findUnique({
        where: { id: input.patientId },
        include: {
          conditions: true,
          allergies: true,
          medications: { where: { active: true } },
          records: { orderBy: { createdAt: 'desc' }, take: 10 },
        },
      }),
      'Patient',
    );
    const appt = input.appointmentId ? await this.prisma.appointment.findUnique({ where: { id: input.appointmentId } }) : null;
    if (appt && appt.patientId !== p.id) throw new BadRequestException('Appointment does not belong to this patient');
    const reports = p.records
      .map((r) => ({ title: r.title, type: r.type, date: (r.recordDate ?? r.createdAt).toISOString().slice(0, 10), extract: this.crypto.decrypt<ReportSummaryT>(r.extractedEnc) }))
      .filter((r) => r.extract);

    // PHI-minimised context: no name, phone, address or exact date of birth.
    const context = {
      age: age(p.dateOfBirth),
      gender: p.gender,
      reasonForVisit: appt?.reason ?? null,
      conditions: p.conditions.map((c) => `${c.name} (${c.status})`),
      allergies: p.allergies.map((a) => `${a.substance}${a.reaction ? ` – ${a.reaction}` : ''} [${a.severity}]`),
      medications: p.medications.map((m) => [m.name, m.dosage, m.frequency].filter(Boolean).join(' ')),
      reports: reports.map((r) => ({ title: r.title, type: r.type, date: r.date, summary: r.extract!.summary, findings: r.extract!.keyFindings })),
    };
    const simulate = (): ClinicalSuggestionsT => {
      const abnormal = reports.flatMap((r) => r.extract!.keyFindings.filter((f) => f.flag === 'high' || f.flag === 'low').map((f) => ({ ...f, report: r.title })));
      const diffs: ClinicalSuggestionsT['differentials'] = [];
      const has = (re: RegExp, flag?: string) => abnormal.find((f) => re.test(f.finding) && (!flag || f.flag === flag));
      const hb = has(/h(a)?emoglobin|\bhb\b/i, 'low');
      if (hb) diffs.push({ condition: 'Anaemia — cause to be evaluated', rationale: `${hb.finding} ${hb.value} (${hb.report}, ${hb.source})`, likelihood: 'moderate' });
      const glu = has(/glucose|hba1c|sugar/i, 'high');
      if (glu) diffs.push({ condition: 'Suboptimal glycaemic control / diabetes', rationale: `${glu.finding} ${glu.value} (${glu.report})`, likelihood: 'moderate' });
      const cr = has(/creatinine|urea/i, 'high');
      if (cr) diffs.push({ condition: 'Impaired renal function', rationale: `${cr.finding} ${cr.value} (${cr.report})`, likelihood: 'moderate' });
      const lip = has(/cholesterol|ldl|triglycer/i, 'high');
      if (lip) diffs.push({ condition: 'Dyslipidaemia', rationale: `${lip.finding} ${lip.value} (${lip.report})`, likelihood: 'moderate' });
      return {
        historySummary: `[SIMULATED AI] ${context.age ?? '?'}-year-old ${context.gender ?? 'patient'}. Known conditions: ${context.conditions.join(', ') || 'none recorded'}. Active medications: ${context.medications.join(', ') || 'none recorded'}. Allergies: ${context.allergies.join(', ') || 'none recorded'}. ${reports.length} processed report(s); ${abnormal.length} value(s) outside reference range.`,
        differentials: diffs,
        suggestedInvestigations: abnormal.slice(0, 5).map((f) => ({ test: `Repeat / follow up ${f.finding}`, reason: `${f.flag} on ${f.report}` })),
        redFlags: reports.flatMap((r) => r.extract!.redFlags),
        internationalOptions: [],
        references: reports.map((r) => `${r.title} (${r.date})`),
      };
    };
    const content: ContentPart[] = [
      { type: 'text', text: `Authorised patient context (JSON):\n${JSON.stringify(context, null, 2)}` },
      { type: 'text', text: input.question ? `Doctor's question: ${input.question}` : 'Provide a pre-consultation summary and suggestions.' },
    ];
    const res = await this.agents.runStructured('clinical_assistant', { trigger: 'user', actorUserId: user.id, subjectType: 'PatientProfile', subjectId: p.id, inputSummary: input.question ? 'question' : 'pre-consult summary' }, { content, schema: ClinicalSuggestions, simulate });
    return { ...res, disclaimer: AI_DISCLAIMER_CLINICAL, requiresClinicianReview: true };
  }
}
