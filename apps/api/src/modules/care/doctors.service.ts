import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { canReview, generateSlots } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';

const doctorInclude = { user: { select: { fullName: true } }, schedules: true } satisfies Prisma.DoctorInclude;
const dhakaToday = (offsetDays = 0) => new Date(Date.now() + 6 * 3600_000 + offsetDays * 86400_000).toISOString().slice(0, 10);
const LOOKAHEAD_DAYS = 14;

export type DoctorSearch = {
  q?: string;
  specialty?: string;
  city?: string;
  language?: string;
  mode?: string;
  minExperience?: number;
  hospital?: string;
  gender?: string;
  maxFee?: number; // minor units
  minRating?: number;
  availableToday?: boolean;
  favourites?: boolean;
  sort?: 'relevance' | 'rating' | 'fee' | 'experience' | 'soonest';
  page?: number;
};

@Injectable()
export class DoctorsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async search(q: DoctorSearch, user?: AuthUser) {
    const where: Prisma.DoctorWhereInput = { verificationStatus: 'verified' };
    const and: Prisma.DoctorWhereInput[] = [];
    if (q.specialty) where.specialties = { has: q.specialty };
    if (q.city) where.city = { equals: q.city, mode: 'insensitive' };
    if (q.language) where.languages = { has: q.language };
    if (q.minExperience) where.yearsExperience = { gte: q.minExperience };
    if (q.hospital) where.hospitalAffiliation = { contains: q.hospital, mode: 'insensitive' };
    if (q.gender) where.gender = q.gender;
    if (q.minRating) and.push({ reviewCount: { gt: 0 }, rating: { gte: q.minRating } });
    if (q.mode === 'online') where.schedules = { some: { mode: { in: ['online', 'both'] } } };
    if (q.mode === 'in_person') where.schedules = { some: { mode: { in: ['in_person', 'both'] } } };
    if (q.maxFee) and.push(q.mode === 'online' ? { onlineFeeMinor: { lte: q.maxFee } } : { consultationFeeMinor: { lte: q.maxFee } });
    if (q.favourites) {
      if (!user) return { items: [], total: 0, page: 1, pageSize: 20 };
      where.favouritedBy = { some: { userId: user.id } };
    }
    if (q.q) {
      and.push({
        OR: [
          { user: { fullName: { contains: q.q, mode: 'insensitive' } } },
          { specialties: { has: q.q } },
          { hospitalAffiliation: { contains: q.q, mode: 'insensitive' } },
          { bio: { contains: q.q, mode: 'insensitive' } },
        ],
      });
    }
    if (and.length) where.AND = and;

    const orderBy: Prisma.DoctorOrderByWithRelationInput[] =
      q.sort === 'fee' ? [{ consultationFeeMinor: 'asc' }] : q.sort === 'experience' ? [{ yearsExperience: 'desc' }] : [{ rating: 'desc' }, { reviewCount: 'desc' }, { yearsExperience: 'desc' }];
    const take = 20;
    const page = Math.max(1, q.page ?? 1);
    // Availability filters/sorts need next-slot data, so they are applied after loading a bounded candidate set.
    const needsSlots = q.availableToday || q.sort === 'soonest';
    const rows = await this.prisma.doctor.findMany({
      where,
      include: { ...doctorInclude, exceptions: { where: { endDate: { gte: dhakaToday() } } } },
      orderBy,
      skip: needsSlots ? 0 : (page - 1) * take,
      take: needsSlots ? 200 : take,
    });
    const total = needsSlots ? undefined : await this.prisma.doctor.count({ where });
    const nextSlots = await this.nextSlots(rows, q.mode);
    let items = rows.map(({ exceptions, ...d }) => ({ ...d, nextSlot: nextSlots.get(d.id) ?? null, onLeave: exceptions.some((e) => e.startDate <= dhakaToday() && dhakaToday() <= e.endDate) }));
    if (q.availableToday) items = items.filter((d) => d.nextSlot && this.dhakaDateOf(d.nextSlot.time) === dhakaToday());
    if (q.sort === 'soonest') items.sort((a, b) => (a.nextSlot?.time ?? '9').localeCompare(b.nextSlot?.time ?? '9'));
    const favIds = user ? new Set((await this.prisma.favouriteDoctor.findMany({ where: { userId: user.id }, select: { doctorId: true } })).map((f) => f.doctorId)) : new Set<string>();
    const withFav = items.map((d) => ({ ...d, isFavourite: favIds.has(d.id) }));
    if (needsSlots) return { items: withFav.slice((page - 1) * take, page * take), total: withFav.length, page, pageSize: take };
    return { items: withFav, total: total ?? withFav.length, page, pageSize: take };
  }

  private dhakaDateOf(iso: string) {
    return new Date(new Date(iso).getTime() + 6 * 3600_000).toISOString().slice(0, 10);
  }

  /** First free slot in the next two weeks for each doctor, using one appointment query for the whole page. */
  private async nextSlots(doctors: { id: string; schedules: any[]; bookingsPausedUntil: Date | null; exceptions: { startDate: string; endDate: string }[] }[], mode?: string) {
    const out = new Map<string, { time: string; mode: string; location: string | null }>();
    if (!doctors.length) return out;
    const from = new Date(`${dhakaToday()}T00:00:00+06:00`);
    const to = new Date(from.getTime() + LOOKAHEAD_DAYS * 86400_000);
    const booked = await this.prisma.appointment.findMany({
      where: { doctorId: { in: doctors.map((d) => d.id) }, scheduledAt: { gte: from, lt: to }, status: { not: 'cancelled' } },
      select: { doctorId: true, scheduledAt: true },
    });
    const taken = new Map<string, Set<number>>();
    for (const b of booked) (taken.get(b.doctorId) ?? taken.set(b.doctorId, new Set()).get(b.doctorId)!).add(b.scheduledAt.getTime());
    for (const d of doctors) {
      for (let i = 0; i < LOOKAHEAD_DAYS; i++) {
        const slots = generateSlots({ date: dhakaToday(i), schedules: d.schedules, exceptions: d.exceptions, takenTimes: taken.get(d.id) ?? new Set(), pausedUntil: d.bookingsPausedUntil, mode });
        if (slots.length) {
          out.set(d.id, slots[0]);
          break;
        }
      }
    }
    return out;
  }

  async bySlug(slugOrId: string, user?: AuthUser) {
    const d = orThrow(
      await this.prisma.doctor.findFirst({
        where: { OR: [{ slug: slugOrId }, { id: slugOrId }] },
        include: { ...doctorInclude, exceptions: { where: { endDate: { gte: dhakaToday() } }, orderBy: { startDate: 'asc' } } },
      }),
      'Doctor',
    );
    const [next, ratingBreakdown, fav] = await Promise.all([
      this.nextSlots([d]),
      this.prisma.review.groupBy({ by: ['rating'], where: { doctorId: d.id, status: 'published' }, _count: true }),
      user ? this.prisma.favouriteDoctor.findUnique({ where: { userId_doctorId: { userId: user.id, doctorId: d.id } } }) : null,
    ]);
    return {
      ...d,
      nextSlot: next.get(d.id) ?? null,
      ratingBreakdown: Object.fromEntries([5, 4, 3, 2, 1].map((r) => [r, ratingBreakdown.find((x) => x.rating === r)?._count ?? 0])),
      isFavourite: !!fav,
    };
  }

  async mine(userId: string) {
    return orThrow(
      await this.prisma.doctor.findUnique({ where: { userId }, include: { ...doctorInclude, exceptions: { where: { endDate: { gte: dhakaToday() } }, orderBy: { startDate: 'asc' } } } }),
      'Doctor profile',
    );
  }

  async updateMine(userId: string, data: Prisma.DoctorUpdateInput) {
    const d = await this.mine(userId);
    return this.prisma.doctor.update({ where: { id: d.id }, data: { ...data, verificationStatus: d.verificationStatus === 'rejected' ? 'pending' : undefined } });
  }

  async setSchedules(userId: string, schedules: { weekday: number; startTime: string; endTime: string; mode: string; location?: string; slotMinutes?: number; maxPatients?: number | null }[]) {
    const d = await this.mine(userId);
    for (const s of schedules) if (s.startTime >= s.endTime) throw new BadRequestException(`Session ${s.startTime}–${s.endTime} ends before it starts`);
    await this.prisma.$transaction([this.prisma.schedule.deleteMany({ where: { doctorId: d.id } }), this.prisma.schedule.createMany({ data: schedules.map((s) => ({ ...s, doctorId: d.id })) })]);
    return this.mine(userId);
  }

  // ---- availability exceptions ----

  /** Adds leave. Returns the already-booked appointments that fall inside it so the doctor can act on them. */
  async addException(userId: string, b: { startDate: string; endDate: string; reason?: string }) {
    const d = await this.mine(userId);
    if (b.endDate < b.startDate) throw new BadRequestException('End date is before start date');
    const ex = await this.prisma.scheduleException.create({ data: { doctorId: d.id, ...b } });
    const affected = await this.prisma.appointment.findMany({
      where: { doctorId: d.id, status: { in: ['booked', 'confirmed'] }, scheduledAt: { gte: new Date(`${b.startDate}T00:00:00+06:00`), lt: new Date(new Date(`${b.endDate}T00:00:00+06:00`).getTime() + 86400_000) } },
      include: { patient: { include: { user: { select: { fullName: true } } } } },
      orderBy: { scheduledAt: 'asc' },
    });
    await this.audit.log(userId, 'schedule_exception.create', 'ScheduleException', ex.id);
    return { exception: ex, affectedAppointments: affected };
  }

  async removeException(userId: string, id: string) {
    const d = await this.mine(userId);
    const ex = orThrow(await this.prisma.scheduleException.findUnique({ where: { id } }), 'Exception');
    if (ex.doctorId !== d.id) throw new ForbiddenException();
    await this.prisma.scheduleException.delete({ where: { id } });
    return { ok: true };
  }

  /** Emergency pause: hours = 0 resumes bookings. Existing appointments are untouched. */
  async pauseBookings(userId: string, hours: number, reason?: string) {
    const d = await this.mine(userId);
    const until = hours > 0 ? new Date(Date.now() + hours * 3600_000) : null;
    await this.audit.log(userId, until ? 'doctor.bookings_paused' : 'doctor.bookings_resumed', 'Doctor', d.id);
    return this.prisma.doctor.update({ where: { id: d.id }, data: { bookingsPausedUntil: until, pauseReason: until ? reason ?? null : null } });
  }

  /** Free slots for a doctor on a date (local Asia/Dhaka wall clock). */
  async slots(doctorId: string, date: string, mode?: string) {
    const d = orThrow(await this.prisma.doctor.findUnique({ where: { id: doctorId }, include: { schedules: true, exceptions: true } }), 'Doctor');
    const day = new Date(`${date}T00:00:00+06:00`);
    const booked = await this.prisma.appointment.findMany({
      where: { doctorId, scheduledAt: { gte: day, lt: new Date(day.getTime() + 86400_000) }, status: { notIn: ['cancelled'] } },
      select: { scheduledAt: true },
    });
    return generateSlots({ date, schedules: d.schedules, exceptions: d.exceptions, takenTimes: new Set(booked.map((b) => b.scheduledAt.getTime())), pausedUntil: d.bookingsPausedUntil, mode });
  }

  specialties() {
    return this.prisma.$queryRaw<{ specialty: string; count: bigint }[]>`SELECT unnest(specialties) AS specialty, COUNT(*) AS count FROM "Doctor" WHERE "verificationStatus"='verified' GROUP BY 1 ORDER BY 2 DESC`.then((r) =>
      r.map((x) => ({ specialty: x.specialty, count: Number(x.count) })),
    );
  }

  // ---- favourites ----

  async setFavourite(user: AuthUser, doctorId: string, on: boolean) {
    orThrow(await this.prisma.doctor.findUnique({ where: { id: doctorId }, select: { id: true } }), 'Doctor');
    if (on) await this.prisma.favouriteDoctor.upsert({ where: { userId_doctorId: { userId: user.id, doctorId } }, create: { userId: user.id, doctorId }, update: {} });
    else await this.prisma.favouriteDoctor.deleteMany({ where: { userId: user.id, doctorId } });
    return { doctorId, isFavourite: on };
  }

  // ---- reviews ----

  /** Public reviews show the reviewer's first name and initial only. */
  async reviews(doctorId: string, page = 1) {
    const take = 10;
    const rows = await this.prisma.review.findMany({
      where: { doctorId, status: 'published' },
      include: { appointment: { select: { mode: true, patient: { select: { user: { select: { fullName: true } } } } } } },
      orderBy: { createdAt: 'desc' },
      skip: (Math.max(1, page) - 1) * take,
      take,
    });
    return rows.map((r) => {
      const [first, last] = r.appointment.patient.user.fullName.split(' ');
      return { id: r.id, rating: r.rating, text: r.text, reply: r.reply, repliedAt: r.repliedAt, createdAt: r.createdAt, mode: r.appointment.mode, reviewer: `${first}${last ? ` ${last[0]}.` : ''}`, verified: true };
    });
  }

  async createReview(user: AuthUser, appointmentId: string, b: { rating: number; text?: string }) {
    const a = orThrow(await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: { patient: true, review: true } }), 'Appointment');
    if (a.patient.userId !== user.id) throw new ForbiddenException('Only the patient who attended can review this visit');
    const ok = canReview(a, !!a.review);
    if (!ok.ok) throw new BadRequestException(ok.reason);
    const review = await this.prisma.$transaction(async (tx) => {
      const r = await tx.review.create({ data: { appointmentId, doctorId: a.doctorId, patientId: a.patientId, rating: b.rating, text: b.text?.trim() || null } });
      await this.recomputeRating(a.doctorId, tx);
      return r;
    });
    await this.audit.log(user.id, 'review.create', 'Review', review.id);
    return review;
  }

  async replyToReview(user: AuthUser, reviewId: string, reply: string) {
    const r = orThrow(await this.prisma.review.findUnique({ where: { id: reviewId }, include: { doctor: true } }), 'Review');
    if (r.doctor.userId !== user.id) throw new ForbiddenException('Only the reviewed doctor can reply');
    return this.prisma.review.update({ where: { id: reviewId }, data: { reply: reply.trim(), repliedAt: new Date() } });
  }

  async myReviews(userId: string) {
    const d = await this.mine(userId);
    const [items, agg] = await Promise.all([this.reviews(d.id, 1), this.prisma.review.aggregate({ where: { doctorId: d.id, status: 'published' }, _avg: { rating: true }, _count: true })]);
    return { rating: agg._avg.rating, count: agg._count, items };
  }

  async recomputeRating(doctorId: string, tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const agg = await tx.review.aggregate({ where: { doctorId, status: 'published' }, _avg: { rating: true }, _count: true });
    await tx.doctor.update({ where: { id: doctorId }, data: { reviewCount: agg._count, ...(agg._count ? { rating: Math.round((agg._avg.rating ?? 0) * 10) / 10 } : {}) } });
  }
}
