import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CoreModule } from './core/core.module';
import { AuthGuard } from './core/auth.guard';
import { Public } from './core/auth.decorators';
import { IntegrationHub } from './core/integrations';
import { AuthModule } from './modules/auth/auth.module';
import { PatientsModule } from './modules/patients/patients.module';
import { CareModule } from './modules/care/care.module';
import { DiagnosticsModule } from './modules/diagnostics/diagnostics.module';
import { AiModule } from './modules/ai/ai.module';
import { TourismModule } from './modules/tourism/tourism.module';
import { FinanceModule } from './modules/finance/finance.module';
import { PartnersModule } from './modules/partners/partners.module';
import { MarketplaceModule } from './modules/marketplace/marketplace.module';
import { CommsModule } from './modules/comms/comms.module';
import { AdminModule } from './modules/admin/admin.module';

@Controller()
class HealthController {
  constructor(private hub: IntegrationHub) {}
  @Public()
  @Get('health')
  health() {
    return { status: 'ok', time: new Date().toISOString(), integrations: this.hub.status() };
  }
}

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: Number(process.env.THROTTLE_LIMIT ?? 300) }]),
    CoreModule,
    AuthModule,
    PatientsModule,
    CareModule,
    DiagnosticsModule,
    AiModule,
    TourismModule,
    FinanceModule,
    PartnersModule,
    MarketplaceModule,
    CommsModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
