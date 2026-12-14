/** Companion invitations: what an invited family member can and cannot see. Needs the seeded database. */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/main';
import { PrismaService } from '../src/core/prisma.service';

let app: INestApplication;
let http: ReturnType<INestApplication['getHttpServer']>;
let prisma: PrismaService;
const tokens: Record<string, string> = {};
const hdr = (t: string) => ({ Authorization: `Bearer ${t}` });
async function login(email: string) {
  tokens[email] ??= (await request(http).post('/v1/auth/login').send({ email, password: 'Demo@1234' }).expect(201)).body.accessToken;
  return hdr(tokens[email]);
}
let n = 0;
async function newUser(label: string) {
  const phone = `017${String(Date.now() + n++).slice(-8)}`;
  const otp = await request(http).post('/v1/auth/otp/request').send({ target: phone }).expect(201);
  const r = await request(http).post('/v1/auth/register').send({ fullName: label, phone, role: 'patient', otp: otp.body.devCode }).expect(201);
  return hdr(r.body.accessToken);
}

beforeAll(async () => {
  app = await createApp();
  await app.init();
  http = app.getHttpServer();
  prisma = app.get(PrismaService);
}, 60_000);
afterAll(async () => app?.close());

describe('companions', () => {
  let caseId: string;
  let owner: Record<string, string>;
  let token: string;
  let cid: string;
  let companion: Record<string, string>;
  let stranger: Record<string, string>;

  beforeAll(async () => {
    owner = await login('patient@revibecare.demo');
    const c = await request(http).post('/v1/cases').set(owner).send({ title: 'Private diagnosis title', specialty: 'Oncology', preferredCountries: ['IN'], submit: true }).expect(201);
    caseId = c.body.id;
    companion = await newUser('Kind Cousin');
    stranger = await newUser('Someone Else');
  });

  it('only the patient can invite; others are refused', async () => {
    await request(http).post(`/v1/cases/${caseId}/companions`).set(companion).send({ name: 'x', relation: 'cousin' }).expect(403);
    await request(http).post(`/v1/cases/${caseId}/companions`).set(await login('affiliate@revibecare.demo')).send({ name: 'x', relation: 'cousin' }).expect(403);
    const r = await request(http).post(`/v1/cases/${caseId}/companions`).set(owner).send({ name: 'Kind Cousin', relation: 'cousin' }).expect(201);
    token = r.body.token;
    cid = r.body.id;
    expect(token.length).toBeGreaterThan(30);
    const row = await prisma.caseCompanion.findUniqueOrThrow({ where: { id: cid } });
    expect(row.tokenHash).not.toBe(token); // only the hash is stored
    expect(JSON.stringify((await request(http).get(`/v1/cases/${caseId}/companions`).set(owner).expect(200)).body)).not.toContain(token);
  });

  it('cannot use the link before accepting, or with a wrong token', async () => {
    await request(http).get(`/v1/companion/${cid}`).set(companion).expect(403);
    await request(http).post('/v1/companion/accept').set(companion).send({ token: 'a'.repeat(43) }).expect(400);
  });

  it('the patient cannot accept their own invitation', async () => {
    await request(http).post('/v1/companion/accept').set(owner).send({ token }).expect(400);
  });

  it('accepts once; a reused link fails', async () => {
    await request(http).post('/v1/companion/accept').set(companion).send({ token }).expect(201);
    await request(http).post('/v1/companion/accept').set(stranger).send({ token }).expect(400);
  });

  it('sees stage and travel, but no title, notes, costs or documents by default', async () => {
    const v = (await request(http).get(`/v1/companion/${cid}`).set(companion).expect(200)).body;
    expect(v.stage).toBe('reach_out');
    expect(v.costs).toBeNull();
    expect(v.documents).toEqual([]);
    const text = JSON.stringify(v);
    expect(text).not.toContain('Private diagnosis title');
    expect(text).not.toContain('Oncology');
  });

  it('cannot use the normal case routes', async () => {
    await request(http).get(`/v1/cases/${caseId}`).set(companion).expect(403);
    await request(http).post(`/v1/cases/${caseId}/status`).set(companion).send({ to: 'cancelled' }).expect(403);
    await request(http).post(`/v1/cases/${caseId}/notes`).set(companion).send({ message: 'hi' }).expect(403);
    await request(http).post(`/v1/cases/${caseId}/thread`).set(companion).expect(403);
    await request(http).get('/v1/patients/me/records').set(companion).expect(200).then((r) => expect(r.body).toEqual([]));
  });

  it('another person cannot see this companion view, and can only tick own tasks', async () => {
    await request(http).get(`/v1/companion/${cid}`).set(stranger).expect(403);
    await request(http).patch(`/v1/companion/${cid}/tasks/passport`).set(stranger).send({ status: 'done' }).expect(403);
    await request(http).patch(`/v1/companion/${cid}/tasks/passport`).set(companion).send({ status: 'done' }).expect(200);
    await request(http).patch(`/v1/companion/${cid}/tasks/nonsense`).set(companion).send({ status: 'done' }).expect(400);
  });

  it('documents and costs appear only when the patient allows, and opening a document is logged', async () => {
    const rec = await prisma.medicalRecord.create({ data: { patientId: (await prisma.medicalTourismCase.findUniqueOrThrow({ where: { id: caseId } })).patientId, type: 'lab', title: 'Blood report', source: 'patient_upload' } });
    await prisma.caseDocument.create({ data: { caseId, recordId: rec.id } });
    await request(http).get(`/v1/companion/${cid}/documents/${rec.id}/file`).set(companion).expect(403);
    await request(http).patch(`/v1/cases/${caseId}/companions/${cid}`).set(owner).send({ canSeeDocuments: true }).expect(200);
    const v = (await request(http).get(`/v1/companion/${cid}`).set(companion).expect(200)).body;
    expect(v.documents.map((d: { title: string }) => d.title)).toEqual(['Blood report']);
    const before = await prisma.accessLog.count({ where: { actorType: 'companion' } });
    await request(http).get(`/v1/companion/${cid}/documents/${rec.id}/file`).set(companion).expect(404); // no file stored on this test record
    expect(await prisma.accessLog.count({ where: { actorType: 'companion' } })).toBe(before + 1);
    // a record that is not attached to the case stays closed
    const other = await prisma.medicalRecord.create({ data: { patientId: rec.patientId, type: 'lab', title: 'Not attached', source: 'patient_upload' } });
    await request(http).get(`/v1/companion/${cid}/documents/${other.id}/file`).set(companion).expect(404);
  });

  it('gets a neutral notification, never the case text', async () => {
    await request(http).post(`/v1/cases/${caseId}/notes`).set(await login('admin@revibecare.demo')).send({ message: 'Secret clinical remark' }).expect(201);
    const me = await request(http).get('/v1/auth/me').set(companion).expect(200);
    const notes = await prisma.notification.findMany({ where: { userId: me.body.id } });
    expect(notes.length).toBeGreaterThan(0);
    expect(JSON.stringify(notes)).not.toContain('Secret clinical remark');
  });

  it('revoking closes access at once, and an expired link fails', async () => {
    await request(http).delete(`/v1/cases/${caseId}/companions/${cid}`).set(owner).expect(200);
    await request(http).get(`/v1/companion/${cid}`).set(companion).expect(403);
    const r = await request(http).post(`/v1/cases/${caseId}/companions`).set(owner).send({ name: 'Late', relation: 'friend' }).expect(201);
    await prisma.caseCompanion.update({ where: { id: r.body.id }, data: { tokenExpiresAt: new Date(Date.now() - 1000) } });
    await request(http).post('/v1/companion/accept').set(stranger).send({ token: r.body.token }).expect(400);
    const r2 = await request(http).post(`/v1/cases/${caseId}/companions`).set(owner).send({ name: 'Gone', relation: 'friend' }).expect(201);
    await request(http).delete(`/v1/cases/${caseId}/companions/${r2.body.id}`).set(owner).expect(200);
    await request(http).post('/v1/companion/accept').set(stranger).send({ token: r2.body.token }).expect(400);
  });
});
