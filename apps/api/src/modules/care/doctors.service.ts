import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma.service';
import { orThrow } from '../../core/util';

const doctorInclude = { user: { select: { fullName: true } }, schedules: true } satisfies Prisma.DoctorInclude;

@Injectable()
export class DoctorsService {
  constructor(private prisma: PrismaService) {}

  async search(q: { q?: string; specialty?: string; city?: string; language?: string; mode?: string; minExperience?: number; hospital?: string; page?: number }) {
    const where: Prisma.DoctorWhereInput = { verificationStatus: 'verified' };
    if (q.specialty) where.specialties = { has: q.specialty };
    if (q.city) where.city = { equals: q.city, mode: 'insensitive' };
    if (q.language) where.languages = { has: q.language };
    if (q.minExperience) where.yearsExperience = { gte: q.minExperience };
    if (q.hospital) where.hospitalAffiliation = { contains: q.hospital, mode: 'insensitive' };
    if (q.mode === 'online') where.schedules = { some: { mode: { in: ['online', 'both'] } } };
    if (q.q) {
      where.OR = [
        { user: { fullName: { contains: q.q, mode: 'insensitive' } } },
        { specialties: { has: q.q } },
        { hospitalAffiliation: { contains: q.q, mode: 'insensitive' } },
        { bio: { contains: q.q, mode: 'insensitive' } },
      ];
    }
    const take = 20;
    const page = Math.max(1, q.page ?? 1);
    const [items, total] = await Promise.all([
      this.prisma.doctor.findMany({ where, include: doctorInclude, orderBy: [{ rating: 'desc' }, { yearsExperience: 'desc' }], skip: (page - 1) * take, take }),
      this.prisma.doctor.count({ where }),
    ]);
    return { items, total, page, pageSize: take };
  }

  async bySlug(slugOrId: string) {
    return orThrow(await this.prisma.doctor.findFirst({ where: { OR: [{ slug: slugOrId }, { id: slugOrId }] }, include: doctorInclude }), 'Doctor');
  }

  async mine(userId: string) {
    return orThrow(await this.prisma.doctor.findUnique({ where: { userId }, include: doctorInclude }), 'Doctor profile');
  }

  async updateMine(userId: string, data: Prisma.DoctorUpdateInput) {
    const d = await this.mine(userId);
    return this.prisma.doctor.update({ where: { id: d.id }, data: { ...data, verificationStatus: d.verificationStatus === 'rejected' ? 'pending' : undefined } });
  }

  async setSchedules(userId: string, schedules: { weekday: number; startTime: string; endTime: string; mode: string; location?: string; slotMinutes?: number }[]) {
    const d = await this.mine(userId);
    await this.prisma.$transaction([this.prisma.schedule.deleteMany({ where: { doctorId: d.id } }), this.prisma.schedule.createMany({ data: schedules.map((s) => ({ ...s, doctorId: d.id })) })]);
    return this.mine(userId);
  }

  /** Free slots for a doctor on a date (local Asia/Dhaka wall clock, stored as UTC+6 offset). */
  async slots(doctorId: string, date: string, mode?: string) {
    const d = orThrow(await this.prisma.doctor.findUnique({ where: { id: doctorId }, include: { schedules: true } }), 'Doctor');
    const day = new Date(`${date}T00:00:00+06:00`);
    const weekday = new Date(`${date}T12:00:00+06:00`).getUTCDay();
    const dayEnd = new Date(day.getTime() + 86400_000);
    const booked = await this.prisma.appointment.findMany({
      where: { doctorId, scheduledAt: { gte: day, lt: dayEnd }, status: { notIn: ['cancelled'] } },
      select: { scheduledAt: true },
    });
    const taken = new Set(booked.map((b) => b.scheduledAt.getTime()));
    const now = Date.now();
    const out: { time: string; mode: string; location: string | null }[] = [];
    for (const s of d.schedules.filter((s) => s.weekday === weekday && (!mode || s.mode === 'both' || s.mode === mode))) {
      const start = new Date(`${date}T${s.startTime}:00+06:00`).getTime();
      const end = new Date(`${date}T${s.endTime}:00+06:00`).getTime();
      for (let t = start; t + s.slotMinutes * 60_000 <= end; t += s.slotMinutes * 60_000) {
        if (!taken.has(t) && t > now) out.push({ time: new Date(t).toISOString(), mode: s.mode, location: s.location });
      }
    }
    return out;
  }

  specialties() {
    return this.prisma.$queryRaw<{ specialty: string; count: bigint }[]>`SELECT unnest(specialties) AS specialty, COUNT(*) AS count FROM "Doctor" WHERE "verificationStatus"='verified' GROUP BY 1 ORDER BY 2 DESC`.then((r) =>
      r.map((x) => ({ specialty: x.specialty, count: Number(x.count) })),
    );
  }
}
