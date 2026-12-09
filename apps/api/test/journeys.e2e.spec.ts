/**
 * End-to-end journeys against the seeded database (run `pnpm db:seed` first) with the simulated AI provider.
 * Covers M1 (identity/RBAC/consent), M2 (care), M3 (AI agents + approvals) and M4 (medical tourism).
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

process.env.AI_PROVIDER = 'simulated';
process.env.OUTBOX_DISPATCH = 'false'; // drive the outbox deterministically from the test

import { createApp } from '../src/main';
import { EventsService } from '../src/core/events.service';

let app: INestApplication;
let http: ReturnType<INestApplication['getHttpServer']>;
const tokens: Record<string, string> = {};

async function login(email: string) {
  if (tokens[email]) return tokens[email];
  const res = await request(http).post('/v1/auth/login').send({ email, password: 'Demo@1234' }).expect(201);
  tokens[email] = res.body.accessToken;
  return tokens[email];
}
const as = async (email: string) => ({ Authorization: `Bearer ${await login(email)}` });
const drain = async () => {
  const ev = app.get(EventsService);
  for (let i = 0; i < 5; i++) await ev.dispatchPending(200);
};

/** Next weekday date (Asia/Dhaka) on which the doctor has a schedule (seed: all but Friday). */
function nextWorkingDate() {
  const d = new Date(Date.now() + 2 * 86400_000);
  if (d.getUTCDay() === 5) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

beforeAll(async () => {
  app = await createApp();
  await app.init();
  http = app.getHttpServer();
}, 60_000);

afterAll(async () => {
  await app?.close();
});

describe('M1 identity & RBAC', () => {
  it('each role lands on its portal', async () => {
    const expected: Record<string, string> = {
      'patient@medtour.demo': 'patient',
      'doctor@medtour.demo': 'doctor',
      'hospital@medtour.demo': 'hospital',
      'agency@medtour.demo': 'agency',
      'affiliate@medtour.demo': 'affiliate',
      'admin@medtour.demo': 'admin',
    };
    for (const [email, portal] of Object.entries(expected)) {
      const me = await request(http).get('/v1/auth/me').set(await as(email)).expect(200);
      expect(me.body.portal).toBe(portal);
    }
  });

  it('forbids access without permission', async () => {
    await request(http).get('/v1/ai/agents').set(await as('patient@medtour.demo')).expect(403);
    await request(http).get('/v1/patients/me').expect(401);
  });
});

describe('M2 + M3 patient → doctor → prescription, with AI', () => {
  let appointmentId: string;
  let patientId: string;
  let recordId: string;

  it('patient uploads a lab report and Document Intake extracts flagged values', async () => {
    const report = ['Demo Lab Report', 'Hemoglobin: 9.8 g/dL (13-17)', 'HbA1c: 8.1 % (4-5.6)', 'Serum Creatinine: 1.0 mg/dL (0.7-1.3)'].join('\n');
    const up = await request(http)
      .post('/v1/patients/records')
      .set(await as('patient@medtour.demo'))
      .field('type', 'lab_report')
      .field('title', 'CBC & HbA1c')
      .attach('file', Buffer.from(report), { filename: 'report.txt', contentType: 'text/plain' })
      .expect(201);
    recordId = up.body.id;
    patientId = up.body.patientId;
    await drain();
    const s = await request(http).get(`/v1/ai/records/${recordId}/summary`).set(await as('patient@medtour.demo')).expect(200);
    const flags = Object.fromEntries(s.body.summary.keyFindings.map((f: { finding: string; flag: string }) => [f.finding, f.flag]));
    expect(flags['Hemoglobin']).toBe('low');
    expect(flags['HbA1c']).toBe('high');
    expect(flags['Serum Creatinine']).toBe('normal');
  });

  it('a doctor without a care relationship or consent cannot read the report', async () => {
    await request(http).get(`/v1/ai/records/${recordId}/summary`).set(await as('doctor7@medtour.demo')).expect(403);
  });

  it('patient books, doctor consults with the Clinical Assistant, signs Rx, patient sees it', async () => {
    const doctor = (await request(http).get('/v1/doctors/me/profile').set(await as('doctor@medtour.demo')).expect(200)).body;
    const slots = (await request(http).get(`/v1/doctors/${doctor.id}/slots?date=${nextWorkingDate()}`).expect(200)).body;
    expect(slots.length).toBeGreaterThan(0);
    const appt = await request(http)
      .post('/v1/appointments')
      .set(await as('patient@medtour.demo'))
      .send({ doctorId: doctor.id, scheduledAt: slots[slots.length - 1].time, mode: 'online', reason: 'Fatigue and high sugar' })
      .expect(201);
    appointmentId = appt.body.id;
    expect(appt.body.tokenNumber).toBeGreaterThan(0);

    const ca = await request(http).post('/v1/ai/clinical-assistant').set(await as('doctor@medtour.demo')).send({ patientId, appointmentId }).expect(201);
    expect(ca.body.requiresClinicianReview).toBe(true);
    expect(ca.body.output.differentials.map((d: { condition: string }) => d.condition).join(' ')).toMatch(/Anaemia/);
    await request(http).post(`/v1/ai/runs/${ca.body.runId}/review`).set(await as('doctor@medtour.demo')).send({ outcome: 'edited', edited: { note: 'Agree; add iron studies' } }).expect(201);

    for (const status of ['confirmed', 'in_consultation', 'completed']) {
      await request(http).post(`/v1/appointments/${appointmentId}/status`).set(await as('doctor@medtour.demo')).send({ status }).expect(201);
    }
    await request(http)
      .post('/v1/prescriptions')
      .set(await as('doctor@medtour.demo'))
      .send({ appointmentId, diagnosis: 'Iron-deficiency anaemia (clinical)', items: [{ drug: 'Ferrous sulphate', dose: '200 mg', frequency: '1+0+1', duration: '3 months' }], sign: true })
      .expect(201);
    const mine = await request(http).get('/v1/prescriptions/mine').set(await as('patient@medtour.demo')).expect(200);
    expect(mine.body.some((p: { appointmentId: string; signedAt: string | null }) => p.appointmentId === appointmentId && p.signedAt)).toBe(true);
  });

  it('Patient Navigator escalates red flags and never suggests doctors for an emergency', async () => {
    const r = await request(http).post('/v1/ai/navigator').set(await as('patient@medtour.demo')).send({ symptoms: 'Sudden chest pain and shortness of breath since 20 minutes' }).expect(201);
    expect(r.body.urgent).toBe(true);
    expect(r.body.doctors).toHaveLength(0);
    const r2 = await request(http).post('/v1/ai/navigator').set(await as('patient@medtour.demo')).send({ symptoms: 'Knee pain when climbing stairs for 3 months' }).expect(201);
    expect(r2.body.urgent).toBe(false);
    expect(r2.body.suggestedSpecialties[0].specialty).toBe('Orthopedics');
  });
});

describe('M4 medical tourism: case → coordinator → approval → 3 quotes → compare → select', () => {
  let caseId: string;
  let quoteIds: string[] = [];

  it('patient creates and submits a case with document-sharing consent', async () => {
    const res = await request(http)
      .post('/v1/cases')
      .set(await as('patient@medtour.demo'))
      .send({ title: 'Knee replacement evaluation', specialty: 'Orthopedics', preferredCountries: ['IN', 'TH', 'MY'], budgetMaxMinor: 90000000, shareWithHospitals: true, submit: true })
      .expect(201);
    caseId = res.body.id;
    expect(res.body.status).toBe('submitted');
  });

  it('affiliates can never see the case', async () => {
    await request(http).get(`/v1/cases/${caseId}`).set(await as('affiliate@medtour.demo')).expect(403);
  });

  it('Case Coordinator proposes hospitals; request waits for approval', async () => {
    const run = await request(http).post(`/v1/cases/${caseId}/coordinate`).set(await as('admin@medtour.demo')).expect(201);
    expect(run.body.pendingApprovals).toBe(1);
    expect(run.body.ranked.length).toBeGreaterThanOrEqual(3);
    const c = await request(http).get(`/v1/cases/${caseId}`).set(await as('admin@medtour.demo')).expect(200);
    expect(c.body.quotations).toHaveLength(0); // nothing sent before a human approves

    const approvals = await request(http).get('/v1/ai/approvals').set(await as('admin@medtour.demo')).expect(200);
    const mine = approvals.body.find((a: { run: { subjectId: string } }) => a.run.subjectId === caseId);
    await request(http).post(`/v1/ai/approvals/${mine.id}/decide`).set(await as('admin@medtour.demo')).send({ decision: 'approved', note: 'Looks right' }).expect(201);
    const after = await request(http).get(`/v1/cases/${caseId}`).set(await as('admin@medtour.demo')).expect(200);
    expect(after.body.status).toBe('quotes_requested');
    expect(after.body.quotations).toHaveLength(3);
    quoteIds = after.body.quotations.map((q: { id: string }) => q.id);
  });

  it('each hospital submits a quotation from its own portal (de-identified view)', async () => {
    const after = await request(http).get(`/v1/cases/${caseId}`).set(await as('admin@medtour.demo')).expect(200);
    for (const [i, q] of after.body.quotations.entries()) {
      const hospitalUser = await hospitalEmailFor(q.hospital.id);
      const view = await request(http).get(`/v1/cases/${caseId}`).set(await as(hospitalUser)).expect(200);
      expect(view.body.patient.fullName).toBeUndefined();
      expect(view.body.documentsShared).toBe(true);
      await request(http)
        .post(`/v1/quotations/${q.id}/submit`)
        .set(await as(hospitalUser))
        .send({ currency: 'USD', items: [{ description: 'Surgery package', amountMinor: 500000 + i * 75000 }, { description: 'Implant', amountMinor: 150000 }], lengthOfStayDays: 5 + i, inclusions: i === 0 ? ['Physiotherapy'] : ['Physiotherapy', 'Airport pickup'], exclusions: [], validDays: 30 })
        .expect(201);
    }
  });

  it('patient compares quotes and selects one; booking and travel checklist are created', async () => {
    const cmp = await request(http).get(`/v1/cases/${caseId}/quotations/compare`).set(await as('patient@medtour.demo')).expect(200);
    expect(cmp.body.matrix).toHaveLength(3);
    expect(cmp.body.matrix.filter((m: { lowestPrice: boolean }) => m.lowestPrice)).toHaveLength(1);
    expect(cmp.body.analysis.narrative).toBeTruthy();
    // agent cannot choose for the patient
    await request(http).post(`/v1/cases/${caseId}/quotations/${quoteIds[0]}/select`).set(await as('admin@medtour.demo')).expect(403);
    const sel = await request(http).post(`/v1/cases/${caseId}/quotations/${quoteIds[0]}/select`).set(await as('patient@medtour.demo')).expect(201);
    expect(sel.body.status).toBe('hospital_selected');
    expect(sel.body.booking.travelItems.length).toBeGreaterThanOrEqual(4);
  });
});

async function hospitalEmailFor(hospitalId: string) {
  const { PrismaService } = await import('../src/core/prisma.service');
  const prisma = app.get(PrismaService);
  const h = await prisma.hospital.findUniqueOrThrow({ where: { id: hospitalId } });
  const m = await prisma.membership.findFirstOrThrow({ where: { orgId: h.orgId }, include: { user: true } });
  return m.user.email!;
}
