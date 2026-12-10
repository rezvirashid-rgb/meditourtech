import { Module } from '@nestjs/common';
import { CareController } from './care.controller';
import { DoctorsService } from './doctors.service';
import { AppointmentsService } from './appointments.service';
import { PrescriptionsService } from './prescriptions.service';
import { ReferralsService } from './referrals.service';
import { ConsultService } from './consult.service';
import { ConsultController } from './consult.controller';

@Module({
  controllers: [ConsultController, CareController],
  providers: [DoctorsService, AppointmentsService, PrescriptionsService, ReferralsService, ConsultService],
  exports: [DoctorsService, AppointmentsService, PrescriptionsService, ConsultService],
})
export class CareModule {}
