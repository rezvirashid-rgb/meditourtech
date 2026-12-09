import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { TourismModule } from '../tourism/tourism.module';
import { AiModule } from '../ai/ai.module';
import { PartnersModule } from '../partners/partners.module';
import { PartnersService } from '../partners/partners.service';
import { HospitalsService } from '../tourism/hospitals.service';
import { CommsService } from './comms.service';
import { WebhooksService } from './webhooks.service';
import { PARTNER_SCOPES, PlatformService } from './platform.service';

const Msg = z.object({ body: z.string().min(1).max(4000) });
const Direct = z.object({ userId: z.string(), title: z.string().max(120).optional() });
const Ticket = z.object({ subject: z.string().min(3).max(200), category: z.enum(['account', 'how_to', 'appointment_status', 'payment', 'refund', 'clinical', 'complaint', 'partner', 'other']), body: z.string().min(3).max(4000), priority: z.enum(['low', 'normal', 'high', 'urgent']).optional() });
const TicketPatch = z.object({ status: z.enum(['open', 'pending', 'resolved', 'closed']).optional(), assigneeId: z.string().optional(), priority: z.enum(['low', 'normal', 'high', 'urgent']).optional() });
const Sub = z.object({ url: z.string().url(), events: z.array(z.string()).min(1), orgId: z.string().optional() });
const Key = z.object({ name: z.string().min(2).max(80), scopes: z.array(z.enum(PARTNER_SCOPES)).min(1), orgId: z.string().optional() });
const Integration = z.object({ provider: z.string().min(2), enabled: z.boolean(), credentialRef: z.string().optional(), settings: z.record(z.string(), z.unknown()).optional() });
const PartnerLead = z.object({ fullName: z.string().min(2), phone: z.string().min(6), email: z.string().email().optional(), interest: z.string().min(2), notes: z.string().max(2000).optional(), affiliateCode: z.string().optional() });

@ApiTags('comms')
@ApiBearerAuth()
@Controller()
class CommsController {
  constructor(private comms: CommsService, private webhooks: WebhooksService, private platform: PlatformService) {}

  // ── messaging ──
  @Get('threads')
  threads(@CurrentUser() u: AuthUser) {
    return this.comms.threads(u);
  }

  @Post('threads/direct')
  direct(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Direct)) b: z.infer<typeof Direct>) {
    return this.comms.directThread(u, b.userId, b.title);
  }

  @Post('cases/:id/thread')
  caseThread(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.comms.caseThread(u, id);
  }

  @Get('threads/:id')
  thread(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.comms.thread(u, id);
  }

  @Post('threads/:id/messages')
  post(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(Msg)) b: z.infer<typeof Msg>) {
    return this.comms.post(u, id, b.body);
  }

  // ── notifications ──
  @Get('notifications')
  notifications(@CurrentUser() u: AuthUser, @Query('unread') unread?: string) {
    return this.comms.notificationsFor(u, unread === 'true');
  }

  @Post('notifications/read')
  readAll(@CurrentUser() u: AuthUser) {
    return this.comms.markRead(u);
  }

  @Post('notifications/:id/read')
  read(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.comms.markRead(u, id);
  }

  @RequirePerms('integrations.manage', 'support.tickets.manage')
  @Get('dev/outbox')
  outbox(@Query('to') to?: string) {
    return this.comms.devOutbox(to);
  }

  // ── support ──
  @Post('tickets')
  ticket(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Ticket)) b: z.infer<typeof Ticket>) {
    return this.comms.createTicket(u, b);
  }

  @Get('tickets')
  tickets(@CurrentUser() u: AuthUser, @Query('status') status?: string) {
    return this.comms.tickets(u, status);
  }

  @RequirePerms('support.tickets.manage')
  @Patch('tickets/:id')
  updateTicket(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(TicketPatch)) b: z.infer<typeof TicketPatch>) {
    return this.comms.updateTicket(u, id, b);
  }

  // ── webhooks ──
  @Post('webhooks')
  subscribe(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Sub)) b: z.infer<typeof Sub>) {
    return this.webhooks.subscribe(u, b);
  }

  @Get('webhooks')
  subs(@CurrentUser() u: AuthUser) {
    return this.webhooks.list(u);
  }

  @Get('webhooks/:id/deliveries')
  deliveries(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.webhooks.deliveries(u, id);
  }

  @Post('webhooks/deliveries/:id/replay')
  replay(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.webhooks.replay(u, id);
  }

  @Delete('webhooks/:id')
  unsubscribe(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.webhooks.remove(u, id);
  }

  // ── API keys ──
  @Post('api-keys')
  createKey(@CurrentUser() u: AuthUser, @Body(new ZodPipe(Key)) b: z.infer<typeof Key>) {
    return this.platform.createKey(u, b);
  }

  @Get('api-keys')
  keys(@CurrentUser() u: AuthUser) {
    return this.platform.keys(u);
  }

  @Delete('api-keys/:id')
  revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.platform.revokeKey(u, id);
  }

  // ── interoperability ──
  @Get('fhir/Patient/:id/\\$everything')
  fhir(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.platform.fhirEverything(u, id);
  }

  @RequirePerms('integrations.manage')
  @Get('integrations')
  integrations() {
    return this.platform.integrations();
  }

  @RequirePerms('integrations.manage')
  @Put('integrations/:kind')
  configure(@CurrentUser() u: AuthUser, @Param('kind') kind: string, @Body(new ZodPipe(Integration)) b: z.infer<typeof Integration>) {
    return this.platform.configureIntegration(u, kind, b);
  }
}

/** Public partner API (X-API-Key). Same services and policy checks as the apps. */
@ApiTags('partner-api')
@ApiSecurity('partner')
@Controller('partner')
class PartnerApiController {
  constructor(private partners: PartnersService, private hospitals: HospitalsService) {}

  @RequirePerms('leads.create')
  @Post('leads')
  lead(@CurrentUser() u: AuthUser, @Body(new ZodPipe(PartnerLead)) b: z.infer<typeof PartnerLead>) {
    return this.partners.createLead(u, b);
  }

  @RequirePerms('leads.read.own')
  @Get('leads')
  leads(@CurrentUser() u: AuthUser, @Query('status') status?: string) {
    return this.partners.listLeads(u, { status });
  }

  @RequirePerms('hospitals.read')
  @Get('hospitals')
  hospitalsList(@Query('country') country?: string, @Query('specialty') specialty?: string) {
    return this.hospitals.search({ country, specialty });
  }
}

@Module({
  imports: [TourismModule, AiModule, PartnersModule],
  controllers: [CommsController, PartnerApiController],
  providers: [CommsService, WebhooksService, PlatformService],
})
export class CommsModule {}
