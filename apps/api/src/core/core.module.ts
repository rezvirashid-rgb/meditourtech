import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaService } from './prisma.service';
import { CryptoService } from './crypto.service';
import { AuditService } from './audit.service';
import { PolicyService } from './policy.service';
import { EventsService } from './events.service';
import { IntegrationHub } from './integrations';
import { StorageService } from './storage.service';
import { RealtimeGateway } from './realtime.gateway';
import { NotificationsService } from './notifications.service';

const providers = [PrismaService, CryptoService, AuditService, PolicyService, EventsService, IntegrationHub, StorageService, RealtimeGateway, NotificationsService];

@Global()
@Module({
  imports: [JwtModule.register({})],
  providers,
  exports: [...providers, JwtModule],
})
export class CoreModule {}
