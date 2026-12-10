/**
 * Release 2 "Better consultations": prescribing safety checks, templates and repeat Rx, doctor-approved
 * visit summary, follow-up window, tests booked from a prescription, front-desk assistant and earnings.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/main';
import { PrismaService } from '../src/core/prisma.service';

let app: INestApplication;
let http: ReturnType<INestApplication['getHttpServer']>;
let prisma: PrismaService;
const tokens: Record<string, string> = {};
const as = async (email: string) => {
  tokens[email] ??= (await request(http).post('/v1/auth/login').send({ email, password: 'Demo@1234' }).expect(201)).body.accessToken;
  return { Authorization: `Bearer ${tokens[email]}` };
};
const day = (n: number) => new Date(Date.now() + 6 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);
const PATIENT = 'patient16@revibecare.demo'; // seeded with a Penicillin allergy and Metformin
const DOCTOR = 'doctor@revibecare.demo';
const ASSISTANT = 'assistant@revibecare.demo';
const LAB = 'diagnostic@revibecare.demo';
let doctorId = '';
let patientId = '';
let apptId = '';
let rxId = '';
const createdAppts: string[] = [];
const createdUsers: string[] = [];
const createdSchedules: string[] = [];
const createdTemplates: string[] = [];
const createdBookings: string[] = [];

async function bookFree(email: string) {
  for (let i = 1; i < 14; i++) {
    const slots = (await request(http).get(`/v1/doctors/${doctorId}/slots?date=${day(i)}&mode=in_person`)).body;
    if (slots.length) {
      const a = (await request(http).post('/v1/appointments').set(await as(email)).send({ doctorId, scheduledAt: slots[0].time, mode: 'in_person' }).expect(201)).body;
      createdAppts.push(a.id);
      return a;
    }
  }
  throw new Error('no free slot');
}

beforeAll(async () => {
  app = await createApp();
  await app.init();
  http = app.getHttpServer();
  prisma = app.get(PrismaService);
  doctorId = (await request(http).get('/v1/doctors/me/profile').set(await as(DOCTOR))).body.id;
  patientId = (await request(http).get('/v1/patients/me').set(await as(PATIENT))).body.id;
}, 60_000);

afterAll(async () => {
  const threads = await prisma.thread.findMany({ where: { subjectType: 'appointment', subjectId: { in: createdAppts } }, select: { id: true } });
  await prisma.thread.deleteMany({ where: { id: { in: threads.map((t) => t.id) } } });
  await prisma.diagnosticReport.deleteMany({ where: { bookingId: { in: createdBookings } } });
  await prisma.testBooking.deleteMany({ where: { id: { in: createdBookings } } });
  await prisma.prescription.deleteMany({ where: { appointmentId: { in: createdAppts } } });
  await prisma.clinicalNote.deleteMany({ where: { appointmentId: { in: createdAppts } } });
  await prisma.telemedicineSession.deleteMany({ where: { appointmentId: { in: createdAppts } } });
  await prisma.appointment.deleteMany({ where: { id: { in: createdAppts } } });
  await prisma.rxTemplate.deleteMany({ where: { id: { in: createdTemplates } } });
  await prisma.schedule.deleteMany({ where: { id: { in: createdSchedules } } });
  await prisma.patientProfile.deleteMany({ where: { userId: { in: createdUsers } } });
  await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  await app?.close();
});

describe('R2 prescribing safety', () => {
  it('doctor starts the consultation', async () => {
    const a = await bookFree(PATIENT);
    apptId = a.id;
    await request(http).post(`/v1/appointments/${apptId}/status`).set(await as(DOCTOR)).send({ status: 'confirmed' }).expect(201);
    await request(http).post(`/v1/appointments/${apptId}/status`).set(await as(DOCTOR)).send({ status: 'in_consultation' }).expect(201);
  });

  it('autocomplete finds generics', async () => {
    const r = (await request(http).get('/v1/drugs?q=amox').set(await as(DOCTOR)).expect(200)).body;
    expect(r.map((d: { name: string }) => d.name)).toContain('Amoxicillin');
  });

  it('flags the allergy, an interaction and a duplicate', async () => {
    const r = (
      await request(http)
        .post('/v1/prescriptions/check')
        .set(await as(DOCTOR))
        .send({ patientId, items: [{ drug: 'Amoxicillin 500 mg' }, { drug: 'Ciprofloxacin 500 mg' }, { drug: 'ciprofloxacin' }] })
        .expect(201)
    ).body;
    expect(r.blocking).toBe(true);
    expect(r.allergies[0]).toMatchObject({ drug: 'Amoxicillin', allergy: 'Penicillin' });
    expect(r.interactions.some((i: { drugB: string; withCurrentMedication: boolean }) => i.drugB === 'Metformin' && i.withCurrentMedication)).toBe(true);
    expect(r.duplicates).toEqual(['Ciprofloxacin']);
  });

  it('blocks signing on an allergy hit until overridden with a reason (audited)', async () => {
    const body = { appointmentId: apptId, diagnosis: 'Acute tonsillitis', items: [{ drug: 'Amoxicillin 500 mg', dose: '1 cap', frequency: '3 times daily', duration: '7 days' }], investigations: ['CBC'], followUpDate: day(10), sign: true };
    const blocked = await request(http).post('/v1/prescriptions').set(await as(DOCTOR)).send(body).expect(422);
    expect(blocked.body.code).toBe('RX_ALLERGY_BLOCK');
    const rx = (await request(http).post('/v1/prescriptions').set(await as(DOCTOR)).send({ ...body, allergyOverrideReason: 'Previous rash was mild and not confirmed; patient informed.' }).expect(201)).body;
    rxId = rx.id;
    expect(rx.signedAt).toBeTruthy();
    const log = await prisma.auditLog.findFirst({ where: { action: 'prescription.allergy_override', entityId: `appointment:${apptId}` } });
    expect(log).toBeTruthy();
  });

  it('templates and repeat last Rx', async () => {
    const t = (await request(http).post('/v1/doctors/me/rx-templates').set(await as(DOCTOR)).send({ name: 'E2E template', items: [{ drug: 'Paracetamol 500 mg', dose: '1 tab' }], investigations: ['CBC'] }).expect(201)).body;
    createdTemplates.push(t.id);
    const list = (await request(http).get('/v1/doctors/me/rx-templates').set(await as(DOCTOR)).expect(200)).body;
    expect(list.some((x: { id: string }) => x.id === t.id)).toBe(true);
    const last = (await request(http).get(`/v1/prescriptions/last?patientId=${patientId}`).set(await as(DOCTOR)).expect(200)).body;
    expect(last.id).toBe(rxId);
  });
});

describe('R2 visit summary and follow-up', () => {
  it('summary stays hidden from the patient until the doctor approves', async () => {
    await request(http).post(`/v1/appointments/${apptId}/notes`).set(await as(DOCTOR)).send({ subjective: 'Sore throat 3 days', assessment: 'Acute tonsillitis', plan: 'Antibiotic, warm saline gargles' }).expect(201);
    await request(http).post(`/v1/appointments/${apptId}/status`).set(await as(DOCTOR)).send({ status: 'completed' }).expect(201);
    const draft = (await request(http).post(`/v1/ai/visit-summary/${apptId}/draft`).set(await as(DOCTOR)).expect(201)).body;
    expect(draft.draft).toContain('Amoxicillin');
    expect(draft.status).toBe('draft');
    expect((await request(http).get(`/v1/appointments/${apptId}`).set(await as(PATIENT)).expect(200)).body.visitSummary).toBeNull();
    await request(http).put(`/v1/ai/visit-summary/${apptId}`).set(await as(DOCTOR)).send({ text: `${draft.draft}\nDrink warm fluids.` }).expect(200);
    await request(http).post(`/v1/ai/visit-summary/${apptId}/approve`).set(await as(DOCTOR)).expect(201);
    const seen = (await request(http).get(`/v1/appointments/${apptId}`).set(await as(PATIENT)).expect(200)).body.visitSummary;
    expect(seen.body).toContain('Drink warm fluids.');
    expect(seen.draft).toBeUndefined();
  });

  it('patients cannot reach the summary endpoints', async () => {
    await request(http).post(`/v1/ai/visit-summary/${apptId}/draft`).set(await as(PATIENT)).expect(403);
  });

  it('follow-up questions are allowed inside the window and refused after it (doctor can still reply)', async () => {
    const { threadId, openUntil } = (await request(http).post(`/v1/appointments/${apptId}/thread`).set(await as(PATIENT)).expect(201)).body;
    expect(openUntil).toBeTruthy();
    await request(http).post(`/v1/threads/${threadId}/messages`).set(await as(PATIENT)).send({ body: 'Can I take it with milk?' }).expect(201);
    await prisma.appointment.update({ where: { id: apptId }, data: { completedAt: new Date(Date.now() - 10 * 86400_000) } });
    await request(http).post(`/v1/threads/${threadId}/messages`).set(await as(PATIENT)).send({ body: 'One more question' }).expect(400);
    await request(http).post(`/v1/threads/${threadId}/messages`).set(await as(DOCTOR)).send({ body: 'Yes, that is fine.' }).expect(201);
  });

  it('a follow-up booking must refer to a completed visit with the same doctor', async () => {
    const other = await prisma.appointment.findFirst({ where: { status: 'completed', doctorId: { not: doctorId } } });
    for (let i = 1; i < 14; i++) {
      const slots = (await request(http).get(`/v1/doctors/${doctorId}/slots?date=${day(i)}&mode=in_person`)).body;
      if (!slots.length) continue;
      if (other) await request(http).post('/v1/appointments').set(await as(PATIENT)).send({ doctorId, scheduledAt: slots[0].time, mode: 'in_person', followUpOf: other.id }).expect(400);
      const a = (await request(http).post('/v1/appointments').set(await as(PATIENT)).send({ doctorId, scheduledAt: slots[0].time, mode: 'in_person', followUpOf: apptId }).expect(201)).body;
      createdAppts.push(a.id);
      expect(a.followUpOf).toBe(apptId);
      return;
    }
  });
});

describe('R2 tests from a prescription', () => {
  it('books a prescribed test, links the doctor and notifies them when the report is ready', async () => {
    const opts = (await request(http).get(`/v1/prescriptions/${rxId}/test-options`).set(await as(PATIENT)).expect(200)).body;
    expect(opts.items[0].investigation).toBe('CBC');
    expect(opts.items[0].options.length).toBeGreaterThan(0);
    const labUser = await prisma.user.findUniqueOrThrow({ where: { email: LAB }, include: { memberships: true } });
    const centre = await prisma.diagnosticCentre.findFirstOrThrow({ where: { orgId: { in: labUser.memberships.map((m) => m.orgId) } } });
    const test = await prisma.diagnosticTest.findFirstOrThrow({ where: { centreId: centre.id, name: { contains: 'CBC' } } });
    const b = (await request(http).post('/v1/diagnostics/bookings').set(await as(PATIENT)).send({ testId: test.id, scheduledAt: `${day(1)}T03:00:00.000Z`, prescriptionId: rxId }).expect(201)).body;
    createdBookings.push(b.id);
    expect(b.referredByDoctorId).toBe(doctorId);
    const before = new Date();
    await request(http).post(`/v1/diagnostics/centre/bookings/${b.id}/report`).set(await as(LAB)).attach('file', Buffer.from('%PDF-1.4 demo report'), { filename: 'cbc.pdf', contentType: 'application/pdf' }).expect(201);
    const doctorUser = await prisma.user.findUniqueOrThrow({ where: { email: DOCTOR } });
    const n = await prisma.notification.findFirst({ where: { userId: doctorUser.id, type: 'diagnostic.report_ready', createdAt: { gte: before } } });
    expect(n?.title).toMatch(/Report ready/);
    const reports = (await request(http).get(`/v1/appointments/${apptId}/ordered-reports`).set(await as(DOCTOR)).expect(200)).body;
    expect(reports.some((r: { id: string }) => r.id === b.id)).toBe(true);
  });
});

describe('R2 front desk assistant and earnings', () => {
  let walkInId = '';

  it('assistant adds a walk-in and marks cash paid', async () => {
    const today = day(0);
    const weekday = new Date(`${today}T12:00:00+06:00`).getUTCDay();
    if (!(await prisma.schedule.count({ where: { doctorId, weekday, mode: { in: ['in_person', 'both'] } } }))) {
      const s = await prisma.schedule.create({ data: { doctorId, weekday, startTime: '10:00', endTime: '14:00', mode: 'both' } });
      createdSchedules.push(s.id);
    }
    await prisma.scheduleException.deleteMany({ where: { doctorId, reason: 'e2e leave' } });
    const phone = `+8801${String(Date.now()).slice(-9)}`;
    const w = (await request(http).post('/v1/front-desk/walk-ins').set(await as(ASSISTANT)).send({ phone, fullName: 'E2E Walk-in' }).expect(201)).body;
    walkInId = w.id;
    createdAppts.push(w.id);
    const u = await prisma.user.findUniqueOrThrow({ where: { phone } });
    createdUsers.push(u.id);
    expect(w.status).toBe('checked_in');
    const dayView = (await request(http).get('/v1/front-desk/today').set(await as(ASSISTANT)).expect(200)).body;
    const row = dayView.appointments.find((a: { id: string }) => a.id === w.id);
    expect(row.walkIn).toBe(true);
    expect(row.intake).toBeUndefined();
    const paid = (await request(http).post(`/v1/front-desk/appointments/${w.id}/mark-paid-cash`).set(await as(ASSISTANT)).send({}).expect(201)).body;
    expect(paid.paymentStatus).toBe('paid');
    await request(http).post(`/v1/front-desk/appointments/${w.id}/mark-paid-cash`).set(await as(ASSISTANT)).send({}).expect(400);
  });

  it('assistant can check in a booked patient', async () => {
    const a = await bookFree(PATIENT);
    const r = (await request(http).post(`/v1/front-desk/appointments/${a.id}/check-in`).set(await as(ASSISTANT)).expect(201)).body;
    expect(r.status).toBe('checked_in');
  });

  it('assistant has no clinical access', async () => {
    const h = await as(ASSISTANT);
    await request(http).post(`/v1/appointments/${walkInId}/notes`).set(h).send({ subjective: 'x' }).expect(403);
    await request(http).post('/v1/prescriptions').set(h).send({ appointmentId: walkInId, items: [{ drug: 'Paracetamol' }] }).expect(403);
    await request(http).get(`/v1/appointments/${apptId}`).set(h).expect(403);
    await request(http).get(`/v1/prescriptions/${rxId}`).set(h).expect(403);
    await request(http).get(`/v1/patients/${patientId}/records`).set(h).expect((r) => expect([403, 404]).toContain(r.status));
    await request(http).post(`/v1/appointments/${walkInId}/status`).set(h).send({ status: 'in_consultation' }).expect(403);
  });

  it('assistant cannot act for another doctor', async () => {
    const other = await prisma.appointment.findFirst({ where: { doctorId: { not: doctorId }, status: 'booked' } });
    if (other) await request(http).post(`/v1/front-desk/appointments/${other.id}/check-in`).set(await as(ASSISTANT)).expect(403);
  });

  it('earnings totals match the appointments and payments', async () => {
    await request(http).post(`/v1/appointments/${walkInId}/status`).set(await as(DOCTOR)).send({ status: 'in_consultation' }).expect(201);
    await request(http).post(`/v1/appointments/${walkInId}/status`).set(await as(DOCTOR)).send({ status: 'completed' }).expect(201);
    const e = (await request(http).get(`/v1/doctors/me/earnings?from=${day(-29)}&to=${day(14)}`).set(await as(DOCTOR)).expect(200)).body;
    const rows = await prisma.appointment.findMany({
      where: { doctorId, status: 'completed', scheduledAt: { gte: new Date(`${day(-29)}T00:00:00+06:00`), lte: new Date(`${day(14)}T23:59:59+06:00`) }, OR: [{ paymentStatus: 'paid' }, { cashPaidMinor: { not: null } }] },
    });
    const chamber = rows.filter((r) => r.cashPaidMinor != null).reduce((s, r) => s + r.cashPaidMinor!, 0);
    const online = rows.filter((r) => r.cashPaidMinor == null).reduce((s, r) => s + r.feeMinor, 0);
    const fee = rows.filter((r) => r.cashPaidMinor == null).reduce((s, r) => s + Math.floor((r.feeMinor * 1000) / 10000), 0);
    expect(e.chamberMinor).toBe(chamber);
    expect(e.onlineMinor).toBe(online);
    expect(e.platformFeeMinor).toBe(fee);
    expect(e.netMinor).toBe(chamber + online - fee);
    expect(e.chamberMinor).toBeGreaterThan(0);
    expect(e.settlement.status).toBe('SIMULATED');
  });
});
