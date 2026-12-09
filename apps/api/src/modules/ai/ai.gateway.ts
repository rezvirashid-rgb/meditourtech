import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

/**
 * AI Gateway — provider-agnostic. `ClaudeProvider` talks to the Claude API; `SimulatedProvider`
 * returns deterministic, clearly-labelled outputs so the platform works fully offline.
 * Every agent output is schema-validated (zod) whichever provider produced it.
 */

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'pdf'; base64: string; title?: string }
  | { type: 'image'; base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' };

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface StructuredRequest<S extends z.ZodType> {
  system: string;
  content: ContentPart[];
  schema: S;
  model: string;
  effort: Effort;
  /** Deterministic output used by the simulated provider (and as a safety net in tests). */
  simulate: () => z.infer<S>;
}

export interface StructuredResult<T> {
  output: T;
  usage: Usage;
  provider: string;
  model: string;
  simulated: boolean;
}

export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: z.ZodObject<z.ZodRawShape>;
}

export interface ToolLoopRequest {
  system: string;
  goal: string;
  tools: ToolSpec[];
  model: string;
  effort: Effort;
  maxTurns: number;
  /** Executes one tool call and returns the text shown to the model. */
  execute: (name: string, input: unknown) => Promise<{ content: string; isError?: boolean }>;
  /** Scripted plan for the simulated provider: tool calls to make, then a final message. */
  simulate: () => { calls: { name: string; input: unknown }[]; final: string };
}

export interface ToolLoopResult {
  final: string;
  usage: Usage;
  provider: string;
  model: string;
  simulated: boolean;
  stopReason: string;
}

export class AiRefusalError extends Error {}

export interface AiProvider {
  readonly name: string;
  readonly simulated: boolean;
  structured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<StructuredResult<z.infer<S>>>;
  toolLoop(req: ToolLoopRequest): Promise<ToolLoopResult>;
}

// ───────────────────────── Claude ─────────────────────────

const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

function toBlocks(parts: ContentPart[]): Anthropic.Beta.Messages.BetaContentBlockParam[] {
  return parts.map((p): Anthropic.Beta.Messages.BetaContentBlockParam => {
    if (p.type === 'text') return { type: 'text', text: p.text };
    if (p.type === 'pdf') return { type: 'document', title: p.title, source: { type: 'base64', media_type: 'application/pdf', data: p.base64 } };
    return { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.base64 } };
  });
}

class ClaudeProvider implements AiProvider {
  readonly name = 'anthropic';
  readonly simulated = false;
  private log = new Logger('ClaudeProvider');
  private client = new Anthropic(); // reads ANTHROPIC_API_KEY

  async structured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<StructuredResult<z.infer<S>>> {
    const res = await this.client.beta.messages.parse({
      model: req.model,
      max_tokens: 16000,
      betas: [FALLBACK_BETA],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: req.effort, format: betaZodOutputFormat(req.schema) },
      // Stable per-agent system prompt → cached across calls.
      system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: toBlocks(req.content) }],
    });
    if (res.stop_reason === 'refusal') throw new AiRefusalError('The model declined this request.');
    if (res.stop_reason === 'max_tokens') throw new Error('AI output truncated (max_tokens).');
    const parsed = req.schema.safeParse(res.parsed_output);
    if (!parsed.success) throw new Error('AI output failed schema validation');
    return { output: parsed.data, usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens }, provider: this.name, model: res.model, simulated: false };
  }

  async toolLoop(req: ToolLoopRequest): Promise<ToolLoopResult> {
    const tools: Anthropic.Beta.Messages.BetaTool[] = req.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: z.toJSONSchema(t.inputSchema) as Anthropic.Beta.Messages.BetaTool.InputSchema,
    }));
    if (tools.length) tools[tools.length - 1].cache_control = { type: 'ephemeral' };
    const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: 'user', content: req.goal }];
    const usage: Usage = { inputTokens: 0, outputTokens: 0 };
    let model = req.model;

    for (let turn = 0; turn < req.maxTurns; turn++) {
      const res = await this.client.beta.messages.create({
        model: req.model,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: req.effort },
        system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
        tools,
        messages,
      });
      usage.inputTokens += res.usage.input_tokens;
      usage.outputTokens += res.usage.output_tokens;
      model = res.model;

      if (res.stop_reason === 'refusal') throw new AiRefusalError('The model declined this request.');
      const text = res.content.filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text').map((b) => b.text).join('\n');
      if (res.stop_reason !== 'tool_use') {
        return { final: text, usage, provider: this.name, model, simulated: false, stopReason: res.stop_reason ?? 'end_turn' };
      }
      messages.push({ role: 'assistant', content: res.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
      const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
      for (const block of res.content) {
        if (block.type !== 'tool_use') continue;
        const spec = req.tools.find((t) => t.name === block.name);
        const parsed = spec?.inputSchema.safeParse(block.input);
        if (!spec || !parsed?.success) {
          results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true, content: spec ? `Invalid input: ${parsed?.error?.message}` : `Unknown tool ${block.name}` });
          continue;
        }
        try {
          const out = await req.execute(block.name, parsed.data);
          results.push({ type: 'tool_result', tool_use_id: block.id, content: out.content, is_error: out.isError });
        } catch (e) {
          results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true, content: e instanceof Error ? e.message : String(e) });
        }
      }
      messages.push({ role: 'user', content: results });
    }
    this.log.warn('tool loop hit maxTurns');
    return { final: 'Stopped: turn limit reached.', usage, provider: this.name, model, simulated: false, stopReason: 'max_turns' };
  }
}

// ───────────────────────── Simulated ─────────────────────────

class SimulatedProvider implements AiProvider {
  readonly name = 'simulated';
  readonly simulated = true;

  async structured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<StructuredResult<z.infer<S>>> {
    const output = req.schema.parse(req.simulate());
    return { output, usage: { inputTokens: 0, outputTokens: 0 }, provider: this.name, model: 'simulated', simulated: true };
  }

  async toolLoop(req: ToolLoopRequest): Promise<ToolLoopResult> {
    const plan = req.simulate();
    for (const c of plan.calls) {
      const spec = req.tools.find((t) => t.name === c.name);
      if (!spec) continue;
      await req.execute(c.name, spec.inputSchema.parse(c.input));
    }
    return { final: plan.final, usage: { inputTokens: 0, outputTokens: 0 }, provider: this.name, model: 'simulated', simulated: true, stopReason: 'end_turn' };
  }
}

@Injectable()
export class AiGateway {
  private log = new Logger('AiGateway');
  readonly provider: AiProvider;

  constructor() {
    const wantClaude = (process.env.AI_PROVIDER ?? 'simulated') === 'anthropic';
    const hasKey = !!process.env.ANTHROPIC_API_KEY;
    this.provider = wantClaude && hasKey ? new ClaudeProvider() : new SimulatedProvider();
    if (wantClaude && !hasKey) this.log.warn('AI_PROVIDER=anthropic but ANTHROPIC_API_KEY is missing — using simulated provider');
    this.log.log(`provider: ${this.provider.name}${this.provider.simulated ? ' (SIMULATED)' : ''}`);
  }

  get simulated() {
    return this.provider.simulated;
  }

  /** Cost in micro-USD from configurable per-MTok prices (set AI_PRICE_IN_PER_MTOK / AI_PRICE_OUT_PER_MTOK). */
  cost(u: Usage): number {
    const pin = Number(process.env.AI_PRICE_IN_PER_MTOK ?? 0);
    const pout = Number(process.env.AI_PRICE_OUT_PER_MTOK ?? 0);
    return Math.round(u.inputTokens * pin + u.outputTokens * pout); // $/MTok × tokens = µ$
  }
}
