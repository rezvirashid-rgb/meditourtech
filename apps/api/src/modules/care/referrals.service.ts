import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma.service';
import { EventsService } from '../../core/events.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../core/auth.decorators';

@Injectable()
export class ReferralsService {
  constructor(private prisma: PrismaService, private events: EventsService, private audit: AuditService) {}

  async create(user: AuthUser, b: { patientId: string; type: 'specialist' | 'diagnostic' | 'international'; toSpecialty?: string; toDoctorId?: string; toOrgId?: string; reason: string }) {
    const doctor = await this.prisma.doctor.findUnique({ where: { userId: user.id } });
    if (!doctor) throw new ForbiddenException('Only doctors can refer');
    const hasRelationship = await this.prisma.appointment.findFirst({ where: { doctorId: doctor.id, patientId: b.patientId } });
    if (!hasRelationship) throw new ForbiddenException('No care relationship with this patient');
    const r = await this.prisma.$transaction(async (tx) => {
      const ref = await tx.referral.create({ data: { ...b, doctorId: doctor.id } });
      await this.events.emit('referral.created', { referralId: ref.id, patientId: b.patientId, type: b.type, doctorId: doctor.id }, tx);
      return ref;
    });
    await this.audit.log(user.id, 'referral.create', 'Referral', r.id, { type: b.type });
    return r;
  }

  mine(user: AuthUser) {
    return this.prisma.doctor.findUnique({ where: { userId: user.id } }).then((d) =>
      d ? this.prisma.referral.findMany({ where: { doctorId: d.id }, orderBy: { createdAt: 'desc' } }) : [],
    );
  }
}
