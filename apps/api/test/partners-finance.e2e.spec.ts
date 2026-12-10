/**
 * M5–M7 journeys against the seeded database (simulated payments/AI):
 * affiliate attribution → paid service → multi-level commission → approval → earned → payout,
 * refund reversal, recruitment-only earns nothing, insurance & loan flows, messaging,
 * partner API key + signed webhooks with replay, FHIR export, ledger balance & reconciliation.
 */
import type { INestApplication } from '@nestjs/common';
import { createHmac } from 'crypto';
import { createServer, IncomingMessage, Server } from 'http';
import type { AddressInfo } from 'net';
import request from 'supertest';


import { createApp } from '../src/main';
import { EventsService } from '../src/core/events.service';
import { PrismaService } from '../src/core/prisma.service';
import { WebhooksService } from '../src/modules/comms/webhooks.service';

let app: INestApplication;
let http: ReturnType<INestApplication['getHttpServer']>;
let prisma: PrismaService;
const tokens: Record<string, string> = {};

async function login(email: string) {
  if (!tokens[email]) tokens[email] = (await request(http).post('/v1/auth/login').send({ email, password: 'Demo@1234' }).expect(201)).body.accessToken;
  return tokens[email];
}
const as = async (email: string) => ({ Authorization: `Bearer ${await login(email)}` });
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const drain = async () => {
  const ev = app.get(EventsService);
  for (let i = 0; i < 6; i++) await ev.dispatchPending(500);
};
const rndPhone = () => `+88019${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

async function registerPatient(fullName: string, phone: string, referralCode?: string, role = 'patient') {
  const otp = (await request(http).post('/v1/auth/otp/request').send({ target: phone }).expect(201)).body.devCode;
  const res = await request(http).post('/v1/auth/register').send({ fullName, phone, password: 'Demo@1234', role, otp, referralCode }).expect(201);
  return res.body.accessToken as string;
}

async function bookAndPayConsultation(patientToken: string) {
  const doctor = (await request(http).get('/v1/doctors/me/profile').set(await as('doctor2@revibecare.demo')).expect(200)).body;
  let appt: { id: string } | null = null;
  for (let d = 2; d < 30 && !appt; d++) {
    const date = new Date(Date.now() + d * 86400_000).toISOString().slice(0, 10);
    const slots = (await request(http).get(`/v1/doctors/${doctor.id}/slots?date=${date}`)).body as { time: string }[];
    if (!slots.length) continue;
    const r = await request(http).post('/v1/appointments').set(bearer(patientToken)).send({ doctorId: doctor.id, scheduledAt: slots[Math.floor(Math.random() * slots.length)].time, mode: 'in_person' });
    if (r.status === 201) appt = r.body;
  }
  const intent = await request(http).post('/v1/payments/intents').set(bearer(patientToken)).set('Idempotency-Key', `k-${appt!.id}`).send({ purpose: 'consultation', purposeId: appt!.id, method: 'bkash' }).expect(201);
  const again = await request(http).post('/v1/payments/intents').set(bearer(patientToken)).set('Idempotency-Key', `k-${appt!.id}`).send({ purpose: 'consultation', purposeId: appt!.id, method: 'bkash' }).expect(201);
  expect(again.body.payment.id).toBe(intent.body.payment.id); // idempotent
  expect(intent.body.simulated).toBe(true);
  const done = await request(http).post(`/v1/payments/${intent.body.payment.reference}/complete`).set(bearer(patientToken)).send({ outcome: 'success' }).expect(201);
  expect(done.body.status).toBe('succeeded');
  await drain();
  return { payment: done.body, fee: doctor.consultationFeeMinor as number };
}

beforeAll(async () => {
  app = await createApp();
  await app.init();
  http = app.getHttpServer();
  prisma = app.get(PrismaService);
}, 60_000);
afterAll(async () => app?.close());

describe('M5/M6 affiliate attribution, commissions, payouts, refunds', () => {
  const phone = rndPhone();
  let patientToken: string;
  let paymentId: string;
  let fee: number;
  const DIRECT = 'MTDEMO10'; // seeded chain: MTDEMO10 → MTDEMO04 → MTDEMO02 → MTDEMO01

  it('public lead via affiliate link converts when the patient registers', async () => {
    await request(http).post(`/v1/r/${DIRECT}/click`).send({ channel: 'qr' }).expect(201);
    const lead = await request(http).post('/v1/leads/public').send({ fullName: 'Demo Lead Patient', phone, interest: 'Cardiology consultation', affiliateCode: DIRECT }).expect(201);
    expect(lead.body).toEqual({ id: expect.any(String), status: 'new' }); // no PII echoed publicly
    patientToken = await registerPatient('Demo Lead Patient', phone);
    await drain();
    const l = await prisma.lead.findUniqueOrThrow({ where: { id: lead.body.id } });
    expect(l.status).toBe('converted');
  });

  it('a paid consultation creates pending commissions for the approved chain per the rule split', async () => {
    const r = await bookAndPayConsultation(patientToken);
    paymentId = r.payment.id;
    fee = r.fee;
    const rows = await prisma.commission.findMany({ where: { sourceId: paymentId }, include: { affiliate: true }, orderBy: { level: 'asc' } });
    const pool = Math.floor(fee * 0.1); // seeded consultation rule: 10% pool, 80/20 split
    expect(rows.map((c) => [c.affiliate.code, c.level, c.amountMinor, c.status])).toEqual([
      [DIRECT, 0, pool - Math.floor(pool * 0.2), 'pending'],
      ['MTDEMO04', 1, Math.floor(pool * 0.2), 'pending'],
    ]);
  });

  it('recruiting an affiliate earns nothing by itself', async () => {
    const before = await prisma.commission.count();
    await registerPatient('Recruited Affiliate', rndPhone(), DIRECT, 'affiliate');
    await drain();
    expect(await prisma.commission.count()).toBe(before);
  });

  it('self-referral leads are flagged and never pay', async () => {
    const aff = await prisma.affiliate.findUniqueOrThrow({ where: { code: 'MTDEMO03' }, include: { user: true } });
    const l = await request(http).post('/v1/leads').set(await as(aff.user.email!)).send({ fullName: 'Myself', phone: aff.user.phone!, interest: 'test' }).expect(201);
    expect(l.body.fraudFlags).toContain('self_referral');
  });

  it('finance approves → earned → affiliate withdraws → paid with tax withheld', async () => {
    const ids = (await prisma.commission.findMany({ where: { sourceId: paymentId } })).map((c) => c.id);
    await request(http).post('/v1/commissions/decide').set(await as('patient@revibecare.demo')).send({ ids, to: 'approved' }).expect(403);
    await request(http).post('/v1/commissions/decide').set(await as('finance@revibecare.demo')).send({ ids, to: 'approved' }).expect(201);
    await request(http).post('/v1/commissions/earn-due?holdDays=0').set(await as('finance@revibecare.demo')).expect(201);

    const aff = await prisma.affiliate.findUniqueOrThrow({ where: { code: DIRECT }, include: { user: true } });
    const w = await request(http).get('/v1/affiliates/me/wallet').set(await as(aff.user.email!)).expect(200);
    expect(w.body.availableToWithdrawMinor).toBeGreaterThan(0);
    const p = await request(http).post('/v1/affiliates/me/payouts').set(await as(aff.user.email!)).send({ method: 'bkash', destination: '01911000000' }).expect(201);
    expect(p.body.withholdingMinor).toBe(Math.floor(p.body.amountMinor * 0.1));
    for (const to of ['approved', 'processing', 'paid']) await request(http).post(`/v1/payouts/${p.body.id}/status`).set(await as('finance@revibecare.demo')).send({ to }).expect(201);
    const after = await request(http).get('/v1/affiliates/me/wallet').set(await as(aff.user.email!)).expect(200);
    expect(after.body.availableToWithdrawMinor).toBe(0);
    expect(after.body.ledgerBalanceMinor).toBe(after.body.pendingMinor + after.body.approvedMinor + after.body.earnedMinor);
  });

  it('a full refund reverses unpaid commission', async () => {
    const { payment } = await bookAndPayConsultation(patientToken);
    expect(await prisma.commission.count({ where: { sourceId: payment.id, status: 'pending' } })).toBe(2);
    await request(http).post(`/v1/payments/${payment.id}/refunds`).set(await as('finance@revibecare.demo')).send({ amountMinor: payment.amountMinor, reason: 'Doctor unavailable' }).expect(201);
    await drain();
    expect(await prisma.commission.count({ where: { sourceId: payment.id, status: 'reversed' } })).toBe(2);
  });

  it('insurance: apply → insurer approves → premium paid → policy issued; platform never decides', async () => {
    const products = (await request(http).get('/v1/insurance/products').expect(200)).body;
    const product = products.find((p: { provider: { org: { name: string } } }) => p.provider.org.name.startsWith('Shield'));
    const app1 = await request(http).post('/v1/insurance/applications').set(bearer(patientToken)).send({ productId: product.id, members: 2, shareRecords: true }).expect(201);
    expect(app1.body.note).toMatch(/not an insurer/);
    await request(http).post(`/v1/insurance/applications/${app1.body.id}/decide`).set(await as('admin@revibecare.demo')).send({ to: 'under_review' }).expect(403);
    for (const to of ['under_review', 'approved']) await request(http).post(`/v1/insurance/applications/${app1.body.id}/decide`).set(await as('insurer@revibecare.demo')).send({ to }).expect(201);
    const intent = await request(http).post('/v1/payments/intents').set(bearer(patientToken)).send({ purpose: 'insurance_premium', purposeId: app1.body.id, method: 'card' }).expect(201);
    await request(http).post(`/v1/payments/${intent.body.payment.reference}/complete`).set(bearer(patientToken)).send({ outcome: 'success' }).expect(201);
    await drain();
    const mine = (await request(http).get('/v1/marketplace/applications/mine').set(bearer(patientToken)).expect(200)).body;
    const issued = mine.insurance.find((a: { id: string }) => a.id === app1.body.id);
    expect(issued.status).toBe('issued');
    expect(issued.policyNumber).toMatch(/^POL/);
    expect(await prisma.commission.count({ where: { sourceId: intent.body.payment.id, eventType: 'insurance_policy' } })).toBe(1);
  });

  it('financing: indicative eligibility, apply, bank approves and disburses', async () => {
    const product = (await request(http).get('/v1/financing/products').expect(200)).body[0];
    const e = await request(http).post('/v1/financing/eligibility').send({ productId: product.id, amountMinor: 50000000, months: 24, monthlyIncomeMinor: 12000000 }).expect(201);
    expect(e.body.emiMinor).toBeGreaterThan(0);
    expect(e.body.disclaimer).toMatch(/not a loan offer/);
    const a = await request(http).post('/v1/financing/applications').set(bearer(patientToken)).send({ productId: product.id, amountMinor: 50000000, months: 24, monthlyIncomeMinor: 12000000, shareRecords: true }).expect(201);
    const bank = (await prisma.membership.findFirstOrThrow({ where: { org: { bank: { id: product.bankId } } }, include: { user: true } })).user.email!;
    await request(http).post(`/v1/financing/applications/${a.body.id}/decide`).set(await as(bank)).send({ to: 'under_review' }).expect(201);
    await request(http).post(`/v1/financing/applications/${a.body.id}/decide`).set(await as(bank)).send({ to: 'approved', approvedAmountMinor: 45000000 }).expect(201);
    await request(http).post(`/v1/financing/applications/${a.body.id}/decide`).set(await as(bank)).send({ to: 'disbursed' }).expect(201);
    await drain();
    expect(await prisma.commission.count({ where: { sourceId: a.body.id, eventType: 'loan_disbursement' } })).toBe(1);
  });

  it('ledger stays balanced and reconciles with the gateway', async () => {
    const tb = await request(http).get('/v1/ledger/trial-balance').set(await as('finance@revibecare.demo')).expect(200);
    expect(tb.body.balanced).toBe(true);
    const rec = await request(http).get('/v1/ledger/reconciliation').set(await as('finance@revibecare.demo')).expect(200);
    expect(rec.body.matches).toBe(true);
  });
});

describe('M7 communication & open platform', () => {
  let server: Server;
  const received: { headers: IncomingMessage['headers']; body: string }[] = [];
  let url: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        res.writeHead(received.length === 1 ? 500 : 200).end(); // first delivery fails → replay
      });
    });
    await new Promise<void>((r) => server.listen(0, r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('case thread: case manager and patient message each other in real time with notifications', async () => {
    const c = await request(http).post('/v1/cases').set(await as('patient2@revibecare.demo')).send({ title: 'Second opinion – spine', specialty: 'Neurosurgery', preferredCountries: ['SG'], submit: true }).expect(201);
    const t = await request(http).post(`/v1/cases/${c.body.id}/thread`).set(await as('patient2@revibecare.demo')).expect(201);
    const cmEmail = (await prisma.user.findUniqueOrThrow({ where: { id: c.body.caseManagerId } })).email!;
    await request(http).post(`/v1/threads/${t.body.id}/messages`).set(await as(cmEmail)).send({ body: 'Hello, please upload your latest MRI.' }).expect(201);
    const list = (await request(http).get('/v1/threads').set(await as('patient2@revibecare.demo')).expect(200)).body;
    expect(list.find((x: { id: string }) => x.id === t.body.id).unread).toBe(1);
    await request(http).get(`/v1/threads/${t.body.id}`).set(await as('affiliate@revibecare.demo')).expect(403);
  });

  it('partner API key creates a lead; signed webhook is delivered, retried via replay', async () => {
    const sub = await request(http).post('/v1/webhooks').set(await as('agency@revibecare.demo')).send({ url, events: ['lead.created'] }).expect(201);
    const key = await request(http).post('/v1/api-keys').set(await as('agency@revibecare.demo')).send({ name: 'CRM sync', scopes: ['leads.create', 'leads.read.own'] }).expect(201);
    await request(http).post('/v1/api-keys').set(await as('agency@revibecare.demo')).send({ name: 'bad', scopes: ['records.read.consented'] }).expect(400);

    const lead = await request(http).post('/v1/partner/leads').set('X-API-Key', key.body.apiKey).send({ fullName: 'API Lead', phone: rndPhone(), interest: 'IVF' }).expect(201);
    expect(lead.body.source).toBe('partner_api');
    await request(http).get('/v1/webhooks').set('X-API-Key', key.body.apiKey).expect(403); // keys are least-privilege
    await request(http).get('/v1/cases').set('X-API-Key', key.body.apiKey).expect(403);

    await drain();
    await app.get(WebhooksService).deliverDue();
    const deliveries = (await request(http).get(`/v1/webhooks/${sub.body.id}/deliveries`).set(await as('agency@revibecare.demo')).expect(200)).body;
    const d = deliveries.find((x: { payload: { data: { leadId: string } } }) => x.payload.data.leadId === lead.body.id);
    expect(d.status).toBe('pending'); // receiver returned 500
    const replayed = await request(http).post(`/v1/webhooks/deliveries/${d.id}/replay`).set(await as('agency@revibecare.demo')).expect(201);
    expect(replayed.body.status).toBe('delivered');

    const last = received[received.length - 1];
    const [t, v1] = String(last.headers['x-revibe-signature']).split(',').map((p) => p.split('=')[1]);
    expect(createHmac('sha256', sub.body.secret).update(`${t}.${last.body}`).digest('hex')).toBe(v1);
    expect(JSON.parse(last.body).data).not.toHaveProperty('phone'); // ids only, no PII
  });

  it('FHIR R4 export respects consent', async () => {
    const me = (await request(http).get('/v1/patients/me').set(await as('patient@revibecare.demo')).expect(200)).body;
    const b = await request(http).get(`/v1/fhir/Patient/${me.id}/$everything`).set(await as('patient@revibecare.demo')).expect(200);
    expect(b.body.resourceType).toBe('Bundle');
    expect(b.body.entry.some((e: { resource: { resourceType: string } }) => e.resource.resourceType === 'MedicationRequest')).toBe(true);
    await request(http).get(`/v1/fhir/Patient/${me.id}/$everything`).set(await as('affiliate@revibecare.demo')).expect(403);
  });

  it('support ticket gets an AI draft for a human to review', async () => {
    const t = await request(http).post('/v1/tickets').set(await as('patient@revibecare.demo')).send({ subject: 'Refund status', category: 'refund', body: 'When will my refund arrive?' }).expect(201);
    expect(t.body.aiDraft).toMatch(/SIMULATED AI/);
    expect(t.body.status).toBe('open');
  });
});
