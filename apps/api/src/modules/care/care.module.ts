import { Module } from '@nestjs/common';
import { CareController } from './care.controller';
import { DoctorsService } from './doctors.service';
import { AppointmentsService } from './appointments.service';
import { PrescriptionsService } from './prescriptions.service';
import { ReferralsService } from './referrals.service';

@Module({
  controllers: [CareController],
  providers: [DoctorsService, AppointmentsService, PrescriptionsService, ReferralsService],
  exports: [DoctorsService, AppointmentsService, PrescriptionsService],
})
export class CareModule {}
