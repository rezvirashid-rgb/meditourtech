import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { toBdtMinor } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow, slugify } from '../../core/util';

const hospitalCard = {
  org: { select: { name: true, verificationStatus: true } },
  departments: { select: { id: true, name: true, headDoctor: true } },
} satisfies Prisma.HospitalInclude;

export interface HospitalScore {
  hospitalId: string;
  name: string;
  country: string;
  score: number;
  reasons: string[];
  fromPriceBdtMinor: number | null;
}

@Injectable()
export class HospitalsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  search(q: { q?: string; country?: string; specialty?: string; accreditation?: string; treatment?: string }) {
    const where: Prisma.HospitalWhereInput = { org: { verificationStatus: 'verified' } };
    if (q.country) where.country = q.country;
    if (q.specialty) where.specialties = { has: q.specialty };
    if (q.accreditation) where.accreditations = { has: q.accreditation };
    if (q.treatment) where.packages = { some: { active: true, treatment: { slug: q.treatment } } };
    if (q.q) where.OR = [{ org: { name: { contains: q.q, mode: 'insensitive' } } }, { city: { contains: q.q, mode: 'insensitive' } }, { description: { contains: q.q, mode: 'insensitive' } }];
    return this.prisma.hospital.findMany({ where, include: { ...hospitalCard, _count: { select: { packages: true } } }, orderBy: [{ rating: 'desc' }] });
  }

  async bySlug(slug: string) {
    return orThrow(
      await this.prisma.hospital.findFirst({
        where: { OR: [{ slug }, { id: slug }], org: { verificationStatus: 'verified' } },
        include: { ...hospitalCard, packages: { where: { active: true }, include: { treatment: { select: { slug: true, name: true, specialty: true } } } } },
      }),
      'Hospital',
    );
  }

  treatments(specialty?: string) {
    return this.prisma.treatment.findMany({ where: specialty ? { specialty } : {}, orderBy: { name: 'asc' }, include: { _count: { select: { packages: { where: { active: true, hospital: { org: { verificationStatus: 'verified' } } } } } } } });
  }

  /** Treatment page: every active package across hospitals with an indicative BDT range for comparison. */
  async treatment(slug: string) {
    const t = orThrow(
      await this.prisma.treatment.findUnique({
        where: { slug },
        include: { packages: { where: { active: true, hospital: { org: { verificationStatus: 'verified' } } }, include: { hospital: { select: { id: true, slug: true, country: true, city: true, accreditations: true, rating: true, org: { select: { name: true } } } } } } },
      }),
      'Treatment',
    );
    return {
      ...t,
      packages: t.packages
        .map((p) => ({ ...p, indicativeBdtMinMinor: toBdtMinor(p.priceMinMinor, p.currency), indicativeBdtMaxMinor: toBdtMinor(p.priceMaxMinor, p.currency) }))
        .sort((a, b) => a.indicativeBdtMinMinor - b.indicativeBdtMinMinor),
      fxNote: 'BDT figures use indicative exchange rates and are for comparison only.',
    };
  }

  // ── hospital portal ──

  async mine(user: AuthUser) {
    const h = await this.prisma.hospital.findFirst({ where: { orgId: { in: user.orgIds } }, include: { ...hospitalCard, packages: { include: { treatment: true } } } });
    if (!h) throw new ForbiddenException('You are not a member of a hospital organisation');
    return h;
  }

  async updateMine(user: AuthUser, patch: Partial<{ description: string; city: string; accreditations: string[]; specialties: string[]; beds: number; languages: string[]; intlServices: string[]; imageUrl: string; responseHours: number }>) {
    const h = await this.mine(user);
    const out = await this.prisma.hospital.update({ where: { id: h.id }, data: patch });
    await this.audit.log(user.id, 'hospital.updated', 'Hospital', h.id, { fields: Object.keys(patch) });
    return out;
  }

  async upsertDepartment(user: AuthUser, d: { id?: string; name: string; headDoctor?: string }) {
    const h = await this.mine(user);
    if (d.id) {
      const dep = await this.prisma.hospitalDepartment.findFirst({ where: { id: d.id, hospitalId: h.id } });
      orThrow(dep, 'Department');
      return this.prisma.hospitalDepartment.update({ where: { id: d.id }, data: { name: d.name, headDoctor: d.headDoctor } });
    }
    return this.prisma.hospitalDepartment.create({ data: { hospitalId: h.id, name: d.name, headDoctor: d.headDoctor } });
  }

  async upsertPackage(
    user: AuthUser,
    p: { id?: string; treatmentSlug?: string; treatmentName?: string; specialty?: string; name: string; priceMinMinor: number; priceMaxMinor: number; currency: string; lengthOfStayDays: number; inclusions: string[]; exclusions: string[]; active?: boolean },
  ) {
    const h = await this.mine(user);
    let treatmentId: string;
    if (p.treatmentSlug) treatmentId = orThrow(await this.prisma.treatment.findUnique({ where: { slug: p.treatmentSlug } }), 'Treatment').id;
    else {
      const name = orThrow(p.treatmentName, 'treatmentSlug or treatmentName');
      const slug = slugify(name);
      treatmentId = (await this.prisma.treatment.upsert({ where: { slug }, update: {}, create: { slug, name, specialty: p.specialty ?? 'General Surgery', description: name } })).id;
    }
    const data = { treatmentId, name: p.name, priceMinMinor: p.priceMinMinor, priceMaxMinor: Math.max(p.priceMinMinor, p.priceMaxMinor), currency: p.currency, lengthOfStayDays: p.lengthOfStayDays, inclusions: p.inclusions, exclusions: p.exclusions, active: p.active ?? true };
    if (p.id) {
      orThrow(await this.prisma.treatmentPackage.findFirst({ where: { id: p.id, hospitalId: h.id } }), 'Package');
      return this.prisma.treatmentPackage.update({ where: { id: p.id }, data });
    }
    return this.prisma.treatmentPackage.create({ data: { ...data, hospitalId: h.id } });
  }

  /**
   * Deterministic, explainable hospital matching used by the Case Coordinator agent and the UI.
   * Clinical fit dominates; price only breaks ties within the patient's budget.
   */
  async match(input: { specialty: string; treatmentId?: string | null; preferredCountries: string[]; budgetMaxMinor?: number | null; budgetCurrency?: string }, limit = 6): Promise<HospitalScore[]> {
    const hospitals = await this.prisma.hospital.findMany({
      where: { org: { verificationStatus: 'verified' } },
      include: { org: { select: { name: true } }, packages: { where: { active: true }, include: { treatment: { select: { specialty: true } } } } },
    });
    const budgetBdt = input.budgetMaxMinor ? toBdtMinor(input.budgetMaxMinor, input.budgetCurrency ?? 'BDT') : null;
    const scored = hospitals.map((h) => {
      const reasons: string[] = [];
      let score = 0;
      if (h.specialties.includes(input.specialty)) {
        score += 40;
        reasons.push(`Offers ${input.specialty}`);
      }
      const relevant = h.packages.filter((p) => (input.treatmentId ? p.treatmentId === input.treatmentId : p.treatment.specialty === input.specialty));
      if (relevant.length) {
        score += 15;
        reasons.push(`${relevant.length} published package(s) for this treatment`);
      }
      if (input.preferredCountries.includes(h.country)) {
        score += 20;
        reasons.push(`In a preferred country (${h.country})`);
      }
      const jci = h.accreditations.some((a) => /JCI/i.test(a));
      if (jci) {
        score += 10;
        reasons.push('JCI accredited');
      } else if (h.accreditations.length) {
        score += 5;
        reasons.push(`Accredited: ${h.accreditations.join(', ')}`);
      }
      const fromPrice = relevant.length ? Math.min(...relevant.map((p) => toBdtMinor(p.priceMinMinor, p.currency))) : null;
      if (budgetBdt && fromPrice !== null) {
        if (fromPrice <= budgetBdt) {
          score += 10;
          reasons.push('Package range starts within budget');
        } else reasons.push('Package range starts above budget');
      }
      if (h.responseHours <= 24) {
        score += 5;
        reasons.push(`Typically responds within ${h.responseHours}h`);
      }
      return { hospitalId: h.id, name: h.org.name, country: h.country, score, reasons, fromPriceBdtMinor: fromPrice };
    });
    return scored.filter((s) => s.score >= 40).sort((a, b) => b.score - a.score || (a.fromPriceBdtMinor ?? Infinity) - (b.fromPriceBdtMinor ?? Infinity)).slice(0, limit);
  }
}
