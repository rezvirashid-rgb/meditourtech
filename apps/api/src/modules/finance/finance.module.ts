import { Body, Controller, Get, Headers, Module, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { TourismModule } from '../tourism/tourism.module';
import { LedgerService } from './ledger.service';
import { PAYMENT_PURPOSES, PaymentsService } from './payments.service';

const Intent = z.object({ purpose: z.enum(PAYMENT_PURPOSES), purposeId: z.string(), method: z.enum(['card', 'bkash', 'nagad', 'bank']) });
const Complete = z.object({ outcome: z.enum(['success', 'fail']) });
const RefundIn = z.object({ amountMinor: z.number().int().positive(), reason: z.string().min(3).max(500) });

@ApiTags('finance')
@ApiBearerAuth()
@Controller()
class FinanceController {
  constructor(private payments: PaymentsService, private ledger: LedgerService) {}

  @RequirePerms('payments.pay')
  @Post('payments/intents')
  intent(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Intent)) b: z.infer<typeof Intent>, @Headers('idempotency-key') key?: string) {
    return this.payments.createIntent(u, b, key);
  }

  /** SIMULATED checkout callback — a live gateway adapter verifies the provider's signed IPN instead. */
  @RequirePerms('payments.pay')
  @Post('payments/:reference/complete')
  complete(@CurrentUser() u: AuthUser, @Param('reference') reference: string, @Body(new ZodPipe(Complete)) b: z.infer<typeof Complete>) {
    return this.payments.complete(u, reference, b.outcome);
  }

  @Get('payments/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.payments.mine(u);
  }

  @RequirePerms('payments.manage', 'ledger.read')
  @Get('payments')
  list(@Query('status') status?: string, @Query('purpose') purpose?: string) {
    return this.payments.list({ status, purpose });
  }

  @RequirePerms('refunds.process')
  @Post('payments/:id/refunds')
  refund(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(RefundIn)) b: z.infer<typeof RefundIn>) {
    return this.payments.refund(u, id, b.amountMinor, b.reason);
  }

  @RequirePerms('ledger.read')
  @Get('ledger/trial-balance')
  trial() {
    return this.ledger.trialBalance();
  }

  @RequirePerms('ledger.read')
  @Get('ledger/entries')
  entries(@Query('sourceType') sourceType?: string, @Query('sourceId') sourceId?: string, @Query('accountCode') accountCode?: string) {
    return this.ledger.entries({ sourceType, sourceId, accountCode });
  }

  @RequirePerms('ledger.read')
  @Get('ledger/reconciliation')
  reconcile() {
    return this.payments.reconcile();
  }
}

@Module({
  imports: [TourismModule],
  controllers: [FinanceController],
  providers: [LedgerService, PaymentsService],
  exports: [LedgerService, PaymentsService],
})
export class FinanceModule {}
