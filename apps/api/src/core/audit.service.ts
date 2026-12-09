import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}
  async log(actorId: string | null | undefined, action: string, entity: string, entityId?: string | null, data?: unknown, actorType = 'user') {
    const realActor = actorId && !actorId.includes(':') ? actorId : null;
    await this.prisma.auditLog.create({
      data: { actorId: realActor, actorType: actorId?.startsWith('apikey:') ? 'api_key' : actorType, action, entity, entityId: entityId ?? null, data: (data ?? undefined) as object },
    });
  }
}
