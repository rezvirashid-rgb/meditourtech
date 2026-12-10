/**
 * Release 1 "Connect & trust": family booking, pre-visit intake with per-visit consent, reschedule,
 * cancellation policy, verified reviews, favourites, search filters and doctor availability exceptions.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/main';
import { PrismaService } from '../src/core/prisma.service';
import { AppointmentsService } from '../src/modules/care/appointments.service';
import { DoctorsService } from '../src/modules/care/doctors.service';

let app: INestApplication;
let http: ReturnType<INestApplication['getHttpServer']>;
const tokens: Record<string, string> = {};
const as = async (email: string) => {
  tokens[email] ??= (await request(http).post('/v1/auth/login').send({ email, password: 'Demo@1234' }).expect(201)).body.accessToken;
  return { Authorization: `Bearer ${tokens[email]}` };
};
const day = (n: number) => new Date(Date.now() + 6 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);
const PATIENT = 'patient3@revibecare.demo';
const DOCTOR = 'doctor9@revibecare.demo';
let doctorId = '';
const created: string[] = [];

async function freeSlots(min = 2) {
  for (let i = 2; i < 12; i++) {
    const s = (await request(http).get(`/v1/doctors/${doctorId}/slots?date=${day(i)}`)).body;
    if (s.length >= min) return s;
  }
  throw new Error('no slots');
}

beforeAll(async () => {
  app = await createApp();
  await app.init();
  http = app.getHttpServer();
  doctorId = (await request(http).get('/v1/doctors/me/profile').set(await as(DOCTOR))).body.id;
}, 60_000);

afterAll(async () => {
  const prisma = app.get(PrismaService);
  await prisma.review.deleteMany({ where: { appointmentId: { in: created } } });
  await app.get(DoctorsService).recomputeRating(doctorId);
  await prisma.appointment.updateMany({ where: { id: { in: created } }, data: { status: 'cancelled' } });
  await prisma.scheduleException.deleteMany({ where: { doctor: { id: doctorId }, reason: 'e2e leave' } });
  await prisma.doctor.update({ where: { id: doctorId }, data: { bookingsPausedUntil: null } });
  await app?.close();
});

describe('R1 booking for family, intake, reschedule, cancel', () => {
  let apptId = '';

  it('books for a family member and rejects a family member from another account', async () => {
    const me = (await request(http).get('/v1/patients/me').set(await as(PATIENT))).body;
    let fm = me.family[0];
    if (!fm) fm = (await request(http).post('/v1/patients/me/family').set(await as(PATIENT)).send({ fullName: 'E2E Child', relation: 'child' }).expect(201)).body;
    const other = (await request(http).get('/v1/patients/me').set(await as('patient@revibecare.demo'))).body.family[0];
    const [s1] = await freeSlots();
    if (other) await request(http).post('/v1/appointments').set(await as(PATIENT)).send({ doctorId, scheduledAt: s1.time, mode: 'in_person', familyMemberId: other.id }).expect(400);
    const a = (await request(http).post('/v1/appointments').set(await as(PATIENT)).send({ doctorId, scheduledAt: s1.time, mode: 'in_person', familyMemberId: fm.id }).expect(201)).body;
    apptId = a.id;
    created.push(a.id);
    expect(a.familyMember.id).toBe(fm.id);
  });

  it('only offered slots can be booked', async () => {
    const [s1] = await freeSlots();
    const odd = new Date(new Date(s1.time).getTime() + 7 * 60_000).toISOString();
    await request(http).post('/v1/appointments').set(await as(PATIENT)).send({ doctorId, scheduledAt: odd, mode: 'in_person' }).expect(400);
  });

  it('intake sharing a record creates a doctor-scoped consent; removing records revokes it', async () => {
    const recs = (await request(http).get('/v1/patients/me/records').set(await as(PATIENT))).body;
    let recordIds: string[] = recs.slice(0, 1).map((r: { id: string }) => r.id);
    const i1 = (await request(http).put(`/v1/appointments/${apptId}/intake`).set(await as(PATIENT)).send({ symptoms: 'Cough for 10 days', recordIds }).expect(200)).body;
    if (recordIds.length) expect(i1.consentId).toBeTruthy();
    const seen = (await request(http).get(`/v1/appointments/${apptId}`).set(await as(DOCTOR)).expect(200)).body;
    expect(seen.intake.symptoms).toBe('Cough for 10 days');
    expect(seen.sharedRecords.length).toBe(recordIds.length);
    // someone else's record cannot be attached
    const foreign = (await request(http).get('/v1/patients/me/records').set(await as('patient@revibecare.demo'))).body[0];
    if (foreign) await request(http).put(`/v1/appointments/${apptId}/intake`).set(await as(PATIENT)).send({ symptoms: 'x y z', recordIds: [foreign.id] }).expect(400);
    recordIds = [];
    const i2 = (await request(http).put(`/v1/appointments/${apptId}/intake`).set(await as(PATIENT)).send({ symptoms: 'Cough for 10 days', recordIds }).expect(200)).body;
    expect(i2.consentId).toBeNull();
    // another doctor cannot read the visit
    await request(http).get(`/v1/appointments/${apptId}`).set(await as('doctor7@revibecare.demo')).expect(403);
  });

  it('reschedules within policy and records where it moved from', async () => {
    const slots = await freeSlots();
    const target = slots.find((s: { time: string }) => s.time !== undefined)!;
    const r = (await request(http).post(`/v1/appointments/${apptId}/reschedule`).set(await as(PATIENT)).send({ scheduledAt: target.time }).expect(201)).body;
    expect(r.rescheduleCount).toBe(1);
    expect(r.rescheduledFrom).toBeTruthy();
    await request(http).post(`/v1/appointments/${apptId}/reschedule`).set(await as('patient4@revibecare.demo')).send({ scheduledAt: target.time }).expect(403);
  });

  it('cannot review before completion; cancelling a paid visit 24h+ ahead owes a full refund', async () => {
    await request(http).post(`/v1/appointments/${apptId}/review`).set(await as(PATIENT)).send({ rating: 5 }).expect(400);
    await app.get(PrismaService).appointment.update({ where: { id: apptId }, data: { paymentStatus: 'paid' } });
    const c = (await request(http).post(`/v1/appointments/${apptId}/cancel`).set(await as(PATIENT)).send({ reason: 'e2e' }).expect(201)).body;
    expect(c.status).toBe('cancelled');
    expect(c.refund.refundPercent).toBe(100);
    expect(c.refundDueMinor).toBe(c.feeMinor);
  });
});

describe('R1 reviews, favourites, search', () => {
  it('patient reviews a completed visit once; rating aggregates; doctor replies', async () => {
    const [s] = await freeSlots(1);
    const a = (await request(http).post('/v1/appointments').set(await as(PATIENT)).send({ doctorId, scheduledAt: s.time, mode: 'online' }).expect(201)).body;
    created.push(a.id);
    for (const st of ['checked_in', 'in_consultation', 'completed']) await request(http).post(`/v1/appointments/${a.id}/status`).set(await as(DOCTOR)).send({ status: st }).expect(201);
    const before = (await request(http).get(`/v1/doctors/${doctorId}`)).body.reviewCount;
    const r = (await request(http).post(`/v1/appointments/${a.id}/review`).set(await as(PATIENT)).send({ rating: 4, text: 'Helpful' }).expect(201)).body;
    await request(http).post(`/v1/appointments/${a.id}/review`).set(await as(PATIENT)).send({ rating: 5 }).expect(400);
    await request(http).post(`/v1/appointments/${a.id}/review`).set(await as('patient4@revibecare.demo')).send({ rating: 1 }).expect(403);
    const after = (await request(http).get(`/v1/doctors/${doctorId}`)).body;
    expect(after.reviewCount).toBe(before + 1);
    await request(http).post(`/v1/reviews/${r.id}/reply`).set(await as('doctor7@revibecare.demo')).send({ reply: 'Not mine' }).expect(403);
    await request(http).post(`/v1/reviews/${r.id}/reply`).set(await as(DOCTOR)).send({ reply: 'Thank you, get well soon.' }).expect(201);
    const list = (await request(http).get(`/v1/doctors/${doctorId}/reviews`)).body;
    const mine = list.find((x: { id: string }) => x.id === r.id);
    expect(mine.reply).toContain('Thank you');
    expect(mine.reviewer).not.toContain('@'); // first name + initial only
  });

  it('favourites and filters', async () => {
    await request(http).put(`/v1/doctors/${doctorId}/favourite`).set(await as(PATIENT)).expect(200);
    const favs = (await request(http).get('/v1/doctors?favourites=true').set(await as(PATIENT))).body;
    expect(favs.items.map((d: { id: string }) => d.id)).toContain(doctorId);
    await request(http).delete(`/v1/doctors/${doctorId}/favourite`).set(await as(PATIENT)).expect(200);
    const female = (await request(http).get('/v1/doctors?gender=female')).body.items;
    expect(female.every((d: { gender: string }) => d.gender === 'female')).toBe(true);
    const cheap = (await request(http).get('/v1/doctors?maxFee=100000')).body.items;
    expect(cheap.every((d: { consultationFeeMinor: number }) => d.consultationFeeMinor <= 100000)).toBe(true);
    const soonest = (await request(http).get('/v1/doctors?sort=soonest')).body.items;
    expect(soonest[0].nextSlot).toBeTruthy();
  });
});

describe('R1 doctor availability', () => {
  it('leave removes slots; pause blocks new bookings; reminders are sent once', async () => {
    const leaveDay = day(25);
    await request(http).post('/v1/doctors/me/exceptions').set(await as(DOCTOR)).send({ startDate: leaveDay, endDate: leaveDay, reason: 'e2e leave' }).expect(201);
    expect((await request(http).get(`/v1/doctors/${doctorId}/slots?date=${leaveDay}`)).body).toEqual([]);
    const [s] = await freeSlots(1);
    await request(http).post('/v1/doctors/me/pause').set(await as(DOCTOR)).send({ hours: 24 * 14 }).expect(201);
    await request(http).post('/v1/appointments').set(await as(PATIENT)).send({ doctorId, scheduledAt: s.time, mode: 'in_person' }).expect(400);
    await request(http).post('/v1/doctors/me/pause').set(await as(DOCTOR)).send({ hours: 0 }).expect(201);
    const a = (await request(http).post('/v1/appointments').set(await as(PATIENT)).send({ doctorId, scheduledAt: s.time, mode: 'in_person' }).expect(201)).body;
    created.push(a.id);
    const svc = app.get(AppointmentsService);
    process.env.OUTBOX_DISPATCH = 'true';
    const at = new Date(a.scheduledAt).getTime();
    const prisma = app.get(PrismaService);
    const sent1 = await svc.sendReminders(at - 90 * 60_000); // inside 2h window
    const first = (await prisma.appointment.findUniqueOrThrow({ where: { id: a.id } })).reminder2hAt;
    await svc.sendReminders(at - 80 * 60_000); // other nearby appointments may be reminded; this one must not be again
    const second = (await prisma.appointment.findUniqueOrThrow({ where: { id: a.id } })).reminder2hAt;
    process.env.OUTBOX_DISPATCH = 'false';
    expect(sent1).toBeGreaterThanOrEqual(1);
    expect(first).toBeTruthy();
    expect(second?.getTime()).toBe(first?.getTime());
  });
});
