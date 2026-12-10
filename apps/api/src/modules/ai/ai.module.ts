import { Body, Controller, Get, Module, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser, RequirePerms, type AuthUser } from '../../core/auth.decorators';
import { ZodPipe } from '../../core/zod.pipe';
import { CareModule } from '../care/care.module';
import { AiGateway } from './ai.gateway';
import { AgentsService } from './agents.service';
import { ClinicalAiService } from './clinical-ai.service';
import { VisitSummaryService } from './visit-summary.service';

const NavigatorIn = z.object({ symptoms: z.string().min(3).max(4000), age: z.number().int().min(0).max(120).optional(), gender: z.string().optional(), durationDays: z.number().int().min(0).optional() });
const SummaryText = z.object({ text: z.string().min(10).max(6000) });
const ClinicalIn = z.object({ patientId: z.string(), appointmentId: z.string().optional(), question: z.string().max(2000).optional() });
const ReviewIn = z.object({ outcome: z.enum(['accepted', 'edited', 'rejected']), edited: z.unknown().optional() });
const DecideIn = z.object({ decision: z.enum(['approved', 'rejected']), note: z.string().max(1000).optional(), editedInput: z.unknown().optional() });
const AgentPatch = z.object({
  enabled: z.boolean().optional(),
  model: z.string().min(3).optional(),
  effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional(),
  autonomy: z.enum(['suggest', 'act_with_approval', 'autonomous_low_risk']).optional(),
  systemPrompt: z.string().min(50).optional(),
});

@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai')
class AiController {
  constructor(private agents: AgentsService, private clinical: ClinicalAiService, private gateway: AiGateway, private summaries: VisitSummaryService) {}

  // ── doctor-approved visit summary (AI drafts, doctor approves) ──
  @RequirePerms('clinical.write')
  @Get('visit-summary/:appointmentId')
  getSummary(@CurrentUser() u: AuthUser, @Param('appointmentId') id: string) {
    return this.summaries.get(u, id);
  }

  @RequirePerms('clinical.write')
  @Post('visit-summary/:appointmentId/draft')
  draftSummary(@CurrentUser() u: AuthUser, @Param('appointmentId') id: string) {
    return this.summaries.draft(u, id);
  }

  @RequirePerms('clinical.write')
  @Put('visit-summary/:appointmentId')
  editSummary(@CurrentUser() u: AuthUser, @Param('appointmentId') id: string, @Body(new ZodPipe(SummaryText)) b: z.infer<typeof SummaryText>) {
    return this.summaries.edit(u, id, b.text);
  }

  @RequirePerms('clinical.write')
  @Post('visit-summary/:appointmentId/approve')
  approveSummary(@CurrentUser() u: AuthUser, @Param('appointmentId') id: string) {
    return this.summaries.approve(u, id);
  }

  @Get('status')
  status() {
    return { provider: this.gateway.provider.name, simulated: this.gateway.simulated };
  }

  @RequirePerms('ai.patient_navigator')
  @Post('navigator')
  navigator(@CurrentUser() u: AuthUser, @Body(new ZodPipe(NavigatorIn)) b: z.infer<typeof NavigatorIn>) {
    return this.clinical.navigate(u, b);
  }

  @RequirePerms('ai.clinical_assistant')
  @Post('clinical-assistant')
  clinicalAssist(@CurrentUser() u: AuthUser, @Body(new ZodPipe(ClinicalIn)) b: z.infer<typeof ClinicalIn>) {
    return this.clinical.clinicalAssist(u, b);
  }

  @Get('records/:recordId/summary')
  recordSummary(@CurrentUser() u: AuthUser, @Param('recordId') id: string) {
    return this.clinical.recordSummary(u, id);
  }

  @Post('records/:recordId/summarize')
  resummarize(@CurrentUser() u: AuthUser, @Param('recordId') id: string) {
    return this.clinical.resummarize(u, id);
  }

  @Post('runs/:id/review')
  review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(ReviewIn)) b: z.infer<typeof ReviewIn>) {
    return this.agents.review(u, id, b.outcome, b.edited);
  }

  @Get('runs/:id')
  run(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.agents.run(u, id);
  }

  // ── AI control centre ──
  @RequirePerms('ai.configure', 'ai.approvals.review')
  @Get('agents')
  list() {
    return this.agents.agents();
  }

  @RequirePerms('ai.configure')
  @Patch('agents/:key')
  update(@CurrentUser() u: AuthUser, @Param('key') key: string, @Body(new ZodPipe(AgentPatch)) b: z.infer<typeof AgentPatch>) {
    return this.agents.updateAgent(u, key, b);
  }

  @RequirePerms('ai.configure', 'ai.approvals.review')
  @Get('runs')
  runs(@Query('agentKey') agentKey?: string, @Query('status') status?: string, @Query('subjectId') subjectId?: string) {
    return this.agents.runs({ agentKey, status, subjectId });
  }

  @RequirePerms('ai.configure', 'ai.approvals.review')
  @Get('usage')
  usage() {
    return this.agents.usage();
  }

  @RequirePerms('ai.approvals.review', 'cases.manage.all', 'cases.manage.assigned')
  @Get('approvals')
  approvals(@Query('status') status?: string, @Query('department') department?: string) {
    return this.agents.listApprovals(status ?? 'pending', department);
  }

  @RequirePerms('ai.approvals.review', 'cases.manage.all')
  @Post('approvals/:id/decide')
  decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(DecideIn)) b: z.infer<typeof DecideIn>) {
    return this.agents.decideApproval(u, id, b.decision, b.note, b.editedInput);
  }
}

@Module({
  imports: [CareModule],
  controllers: [AiController],
  providers: [AiGateway, AgentsService, ClinicalAiService, VisitSummaryService],
  exports: [AiGateway, AgentsService],
})
export class AiModule {}
