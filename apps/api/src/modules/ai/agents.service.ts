import { BadRequestException, ForbiddenException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import type { AgentKey } from '@medtour/shared';
import { PrismaService } from '../../core/prisma.service';
import { AuditService } from '../../core/audit.service';
import { EventsService } from '../../core/events.service';
import { NotificationsService } from '../../core/notifications.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';
import { AiGateway, AiRefusalError, ContentPart, Effort, ToolSpec } from './ai.gateway';
import { AGENT_CATALOGUE } from './agent-catalogue';

export interface AgentToolDef extends ToolSpec {
  /** Pauses for a human: the call is queued in AgentApproval and executed only on approval. */
  requiresApproval: boolean;
  /** Short human-readable summary shown in the approval inbox. */
  summarize?: (input: any) => string;
  execute: (input: any, ctx: { runId: string; actorUserId?: string | null }) => Promise<unknown>;
}

interface RunMeta {
  trigger: 'event' | 'user' | 'schedule';
  triggerRef?: string;
  actorUserId?: string | null;
  subjectType?: string;
  subjectId?: string;
  inputSummary?: string;
}

/**
 * Department agent runtime. Agents never act with more privilege than the human/org they serve:
 * tools wrap domain services that enforce the same policy checks, high-impact tools require approval,
 * and clinical/financial decisions are never delegated to an agent.
 */
@Injectable()
export class AgentsService implements OnModuleInit {
  private log = new Logger('Agents');
  private tools = new Map<string, AgentToolDef>();

  constructor(
    private prisma: PrismaService,
    private ai: AiGateway,
    private audit: AuditService,
    private events: EventsService,
    private notifications: NotificationsService,
  ) {}

  async onModuleInit() {
    for (const a of AGENT_CATALOGUE) {
      await this.prisma.agentDefinition.upsert({
        where: { key: a.key },
        // keep admin-tuned model/effort/enabled; refresh prompt & tools from code
        update: { name: a.name, department: a.department, description: a.description, systemPrompt: a.systemPrompt, tools: a.tools, approvalTools: a.approvalTools, phase: a.phase },
        create: { ...a, model: process.env.AI_MODEL ?? 'claude-opus-5-5' },
      });
    }
  }

  registerTool(tool: AgentToolDef) {
    this.tools.set(tool.name, tool);
  }

  async definition(key: AgentKey) {
    const def = orThrow(await this.prisma.agentDefinition.findUnique({ where: { key } }), 'Agent');
    if (!def.enabled) throw new BadRequestException(`Agent ${key} is disabled by an administrator`);
    return def;
  }

  /** One-shot structured agent call (summaries, suggestions, extraction). */
  async runStructured<S extends z.ZodType>(key: AgentKey, meta: RunMeta, input: { content: ContentPart[]; schema: S; simulate: () => z.infer<S>; effort?: Effort }) {
    const def = await this.definition(key);
    const run = await this.prisma.agentRun.create({
      data: { agentKey: key, trigger: meta.trigger, triggerRef: meta.triggerRef, actorUserId: meta.actorUserId, subjectType: meta.subjectType, subjectId: meta.subjectId, inputSummary: meta.inputSummary, provider: this.ai.provider.name, model: def.model },
    });
    try {
      const res = await this.ai.provider.structured({ system: def.systemPrompt, content: input.content, schema: input.schema, model: def.model, effort: input.effort ?? (def.effort as Effort), simulate: input.simulate });
      await this.prisma.agentRun.update({
        where: { id: run.id },
        data: { status: 'completed', completedAt: new Date(), model: res.model, outputJson: res.output as object, inputTokens: res.usage.inputTokens, outputTokens: res.usage.outputTokens, costMicroUsd: this.ai.cost(res.usage) },
      });
      return { runId: run.id, output: res.output as z.infer<S>, simulated: res.simulated };
    } catch (e) {
      await this.fail(run.id, e);
      throw e instanceof AiRefusalError ? new BadRequestException(e.message) : e;
    }
  }

  /** Agentic tool loop. Approval-gated tools are queued, not executed. */
  async runWithTools(key: AgentKey, meta: RunMeta, input: { goal: string; toolNames: string[]; simulate: () => { calls: { name: string; input: unknown }[]; final: string }; maxTurns?: number }) {
    const def = await this.definition(key);
    const allowed = input.toolNames.filter((t) => def.tools.includes(t)).map((t) => orThrow(this.tools.get(t), `Tool ${t}`));
    const run = await this.prisma.agentRun.create({
      data: { agentKey: key, trigger: meta.trigger, triggerRef: meta.triggerRef, actorUserId: meta.actorUserId, subjectType: meta.subjectType, subjectId: meta.subjectId, inputSummary: meta.inputSummary, provider: this.ai.provider.name, model: def.model },
    });
    let pending = 0;
    try {
      const res = await this.ai.provider.toolLoop({
        system: def.systemPrompt,
        goal: input.goal,
        tools: allowed,
        model: def.model,
        effort: def.effort as Effort,
        maxTurns: input.maxTurns ?? 8,
        simulate: input.simulate,
        execute: async (name, toolInput) => {
          const tool = orThrow(this.tools.get(name), `Tool ${name}`);
          if (tool.requiresApproval || def.approvalTools.includes(name)) {
            pending++;
            const approval = await this.queueApproval(run.id, def.department, tool, toolInput);
            return { content: `Queued for human approval (approval id ${approval.id}). It will run once a ${def.department} reviewer approves. Do not call it again.` };
          }
          const out = await tool.execute(toolInput, { runId: run.id, actorUserId: meta.actorUserId });
          await this.prisma.agentToolCall.create({ data: { runId: run.id, tool: name, input: toolInput as object, output: (out ?? null) as object } });
          return { content: JSON.stringify(out ?? { ok: true }).slice(0, 20_000) };
        },
      });
      await this.prisma.agentRun.update({
        where: { id: run.id },
        data: {
          status: pending ? 'awaiting_approval' : 'completed',
          completedAt: pending ? null : new Date(),
          model: res.model,
          outputJson: { final: res.final, stopReason: res.stopReason },
          inputTokens: res.usage.inputTokens,
          outputTokens: res.usage.outputTokens,
          costMicroUsd: this.ai.cost(res.usage),
        },
      });
      return { runId: run.id, final: res.final, pendingApprovals: pending, simulated: res.simulated };
    } catch (e) {
      await this.fail(run.id, e);
      throw e instanceof AiRefusalError ? new BadRequestException(e.message) : e;
    }
  }

  private async queueApproval(runId: string, department: string, tool: AgentToolDef, input: unknown) {
    await this.prisma.agentToolCall.create({ data: { runId, tool: tool.name, input: input as object, status: 'awaiting_approval' } });
    const approval = await this.prisma.agentApproval.create({
      data: { runId, tool: tool.name, input: input as object, department, summary: tool.summarize?.(input) ?? `${tool.name}` },
    });
    await this.events.emit('agent.approval_requested', { approvalId: approval.id, runId, tool: tool.name, department });
    return approval;
  }

  private async fail(runId: string, e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    this.log.warn(`run ${runId} failed: ${msg}`);
    await this.prisma.agentRun.update({ where: { id: runId }, data: { status: 'failed', error: msg.slice(0, 1000), completedAt: new Date() } });
  }

  // ───────── human-in-the-loop ─────────

  async listApprovals(status = 'pending', department?: string) {
    return this.prisma.agentApproval.findMany({
      where: { status, ...(department ? { department } : {}) },
      include: { run: { select: { agentKey: true, subjectType: true, subjectId: true, createdAt: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async decideApproval(user: AuthUser, id: string, decision: 'approved' | 'rejected', note?: string, editedInput?: unknown) {
    const a = orThrow(await this.prisma.agentApproval.findUnique({ where: { id } }), 'Approval');
    if (a.status !== 'pending') throw new BadRequestException('Already decided');
    const run = orThrow(await this.prisma.agentRun.findUnique({ where: { id: a.runId } }), 'Run');
    let output: unknown = null;
    const input = editedInput ?? a.input;
    if (decision === 'approved') {
      const tool = orThrow(this.tools.get(a.tool), `Tool ${a.tool}`);
      const parsed = tool.inputSchema.parse(input);
      output = await tool.execute(parsed, { runId: a.runId, actorUserId: user.id });
    }
    await this.prisma.$transaction([
      this.prisma.agentApproval.update({ where: { id }, data: { status: decision, decidedById: user.id, decidedAt: new Date(), note, input: input as object } }),
      this.prisma.agentToolCall.updateMany({ where: { runId: a.runId, tool: a.tool, status: 'awaiting_approval' }, data: { status: decision === 'approved' ? 'executed' : 'denied', output: (output ?? null) as object } }),
    ]);
    const left = await this.prisma.agentApproval.count({ where: { runId: a.runId, status: 'pending' } });
    if (!left) await this.prisma.agentRun.update({ where: { id: a.runId }, data: { status: 'completed', completedAt: new Date() } });
    await this.audit.log(user.id, `agent.approval.${decision}`, 'AgentApproval', id, { tool: a.tool, edited: editedInput !== undefined });
    if (run.actorUserId && run.actorUserId !== user.id) {
      await this.notifications.notify(run.actorUserId, { type: 'agent_approval', title: `AI action ${decision}`, body: a.summary, link: `/admin/ai/runs/${a.runId}` });
    }
    return { id, status: decision, output };
  }

  /** Clinician / reviewer feedback on an AI output — feeds eval sets and quality dashboards. */
  async review(user: AuthUser, runId: string, outcome: 'accepted' | 'edited' | 'rejected', edited?: unknown) {
    const run = orThrow(await this.prisma.agentRun.findUnique({ where: { id: runId } }), 'Run');
    if (run.actorUserId !== user.id && !user.roles.some((r) => r === 'ai_supervisor' || r === 'super_admin')) throw new ForbiddenException();
    await this.prisma.agentRun.update({ where: { id: runId }, data: { reviewedById: user.id, reviewOutcome: outcome, ...(edited ? { outputJson: { ...(run.outputJson as object), clinicianEdit: edited } as object } : {}) } });
    await this.audit.log(user.id, `agent.review.${outcome}`, 'AgentRun', runId);
    return { runId, reviewOutcome: outcome };
  }

  // ───────── control centre ─────────

  agents() {
    return this.prisma.agentDefinition.findMany({ orderBy: [{ phase: 'asc' }, { key: 'asc' }] });
  }

  async updateAgent(user: AuthUser, key: string, patch: { enabled?: boolean; model?: string; effort?: string; autonomy?: string; systemPrompt?: string }) {
    const before = orThrow(await this.prisma.agentDefinition.findUnique({ where: { key } }), 'Agent');
    const data: Record<string, unknown> = { ...patch };
    if (patch.systemPrompt && patch.systemPrompt !== before.systemPrompt) data.promptVersion = before.promptVersion + 1;
    const after = await this.prisma.agentDefinition.update({ where: { key }, data });
    await this.audit.log(user.id, 'agent.config.updated', 'AgentDefinition', key, { fields: Object.keys(patch) });
    return after;
  }

  runs(filter: { agentKey?: string; status?: string; subjectId?: string }) {
    return this.prisma.agentRun.findMany({
      where: { ...(filter.agentKey ? { agentKey: filter.agentKey } : {}), ...(filter.status ? { status: filter.status } : {}), ...(filter.subjectId ? { subjectId: filter.subjectId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, agentKey: true, trigger: true, status: true, provider: true, model: true, subjectType: true, subjectId: true, inputTokens: true, outputTokens: true, costMicroUsd: true, reviewOutcome: true, createdAt: true, completedAt: true, error: true },
    });
  }

  async run(user: AuthUser, id: string) {
    const r = orThrow(await this.prisma.agentRun.findUnique({ where: { id }, include: { toolCalls: true, approvals: true } }), 'Run');
    const staff = user.roles.some((x) => x === 'ai_supervisor' || x === 'super_admin');
    if (!staff && r.actorUserId !== user.id) throw new ForbiddenException();
    return r;
  }

  async usage() {
    const byAgent = await this.prisma.agentRun.groupBy({ by: ['agentKey', 'status'], _count: { _all: true }, _sum: { inputTokens: true, outputTokens: true, costMicroUsd: true } });
    const reviews = await this.prisma.agentRun.groupBy({ by: ['agentKey', 'reviewOutcome'], where: { reviewOutcome: { not: null } }, _count: { _all: true } });
    const pendingApprovals = await this.prisma.agentApproval.count({ where: { status: 'pending' } });
    return { provider: this.ai.provider.name, simulated: this.ai.simulated, byAgent, reviews, pendingApprovals };
  }
}
