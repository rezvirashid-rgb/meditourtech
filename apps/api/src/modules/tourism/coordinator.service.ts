import { Injectable, OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../core/prisma.service';
import type { AuthUser } from '../../core/auth.decorators';
import { orThrow } from '../../core/util';
import { AgentsService } from '../ai/agents.service';
import { CasesService } from './cases.service';
import { HospitalsService } from './hospitals.service';
import { QuotationsService } from './quotations.service';

/**
 * Case Coordinator agent wiring. Tools are thin wrappers over domain services; the only
 * side-effecting tool (request_quotations) always waits for a human case manager.
 */
@Injectable()
export class CoordinatorService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private agents: AgentsService,
    private cases: CasesService,
    private hospitals: HospitalsService,
    private quotations: QuotationsService,
  ) {}

  onModuleInit() {
    this.agents.registerTool({
      name: 'case_get',
      description: 'Get the de-identified summary of a medical-tourism case: specialty, treatment, preferred countries, budget, document titles, status and existing quotations.',
      inputSchema: z.object({ caseId: z.string() }),
      requiresApproval: false,
      execute: async ({ caseId }: { caseId: string }) => this.caseBrief(caseId),
    });
    this.agents.registerTool({
      name: 'hospital_search',
      description: 'Rank verified international hospitals for a specialty using clinical fit, preferred countries, accreditation, budget fit of published packages and responsiveness. Returns scores with reasons.',
      inputSchema: z.object({ specialty: z.string(), preferredCountries: z.array(z.string()), budgetMaxMinor: z.number().int().nullable().optional(), budgetCurrency: z.string().optional(), treatmentId: z.string().nullable().optional() }),
      requiresApproval: false,
      execute: async (i: { specialty: string; preferredCountries: string[]; budgetMaxMinor?: number | null; budgetCurrency?: string; treatmentId?: string | null }) => this.hospitals.match(i),
    });
    this.agents.registerTool({
      name: 'request_quotations',
      description: 'Request quotations from the chosen hospitals for this case. Shares a de-identified summary (and documents, only if the patient consented). Requires approval by a human case manager.',
      inputSchema: z.object({ caseId: z.string(), hospitalIds: z.array(z.string()).min(1).max(5), rationale: z.string() }),
      requiresApproval: true,
      summarize: (i: { caseId: string; hospitalIds: string[]; rationale: string }) => `Request quotations from ${i.hospitalIds.length} hospital(s) for case ${i.caseId}: ${i.rationale}`.slice(0, 500),
      execute: async (i: { caseId: string; hospitalIds: string[]; rationale: string }, ctx) => {
        const qs = await this.quotations.request(ctx.actorUserId ?? 'system', i.caseId, i.hospitalIds, `via Case Coordinator: ${i.rationale}`);
        return { requested: qs.map((q) => q.id) };
      },
    });
  }

  private async caseBrief(caseId: string) {
    const c = orThrow(await this.prisma.medicalTourismCase.findUnique({ where: { id: caseId }, include: { documents: true, quotations: { select: { hospitalId: true, status: true } }, patient: { select: { gender: true, dateOfBirth: true } } } }), 'Case');
    const recs = await this.prisma.medicalRecord.findMany({ where: { id: { in: c.documents.map((d) => d.recordId) } }, select: { title: true, type: true, aiStatus: true } });
    return {
      caseId: c.id,
      reference: c.reference,
      title: c.title,
      specialty: c.specialty,
      treatmentId: c.treatmentId,
      summary: c.summary,
      status: c.status,
      preferredCountries: c.preferredCountries,
      budgetMaxMinor: c.budgetMaxMinor,
      budgetCurrency: c.budgetCurrency,
      patient: { gender: c.patient.gender, ageBand: c.patient.dateOfBirth ? `${Math.floor((Date.now() - c.patient.dateOfBirth.getTime()) / (3652.5 * 86400_000)) * 10}s` : null },
      documents: recs,
      documentsShareConsent: !!c.shareConsentAt,
      existingQuotations: c.quotations,
    };
  }

  /** Run the Case Coordinator on a case. Results: ranked matches saved on the case + a queued approval. */
  async run(user: AuthUser, caseId: string) {
    const { c } = await this.cases.load(user, caseId, ['staff', 'manager', 'agency']);
    const ranked = await this.hospitals.match({ specialty: c.specialty, treatmentId: c.treatmentId, preferredCountries: c.preferredCountries, budgetMaxMinor: c.budgetMaxMinor, budgetCurrency: c.budgetCurrency });
    const already = new Set((await this.prisma.quotation.findMany({ where: { caseId: c.id }, select: { hospitalId: true } })).map((q) => q.hospitalId));
    const picks = ranked.filter((r) => !already.has(r.hospitalId)).slice(0, 3);

    const result = await this.agents.runWithTools(
      'case_coordinator',
      { trigger: 'user', actorUserId: user.id, subjectType: 'MedicalTourismCase', subjectId: c.id, inputSummary: `coordinate ${c.reference}` },
      {
        goal: `Coordinate case ${c.id}. Review it, find the best-suited hospitals (avoid hospitals that already have a quotation on this case), and request quotations from up to 3 of them with a short rationale.`,
        toolNames: ['case_get', 'hospital_search', 'request_quotations'],
        simulate: () => ({
          calls: [
            { name: 'case_get', input: { caseId: c.id } },
            { name: 'hospital_search', input: { specialty: c.specialty, preferredCountries: c.preferredCountries, budgetMaxMinor: c.budgetMaxMinor, budgetCurrency: c.budgetCurrency, treatmentId: c.treatmentId } },
            ...(picks.length ? [{ name: 'request_quotations', input: { caseId: c.id, hospitalIds: picks.map((p) => p.hospitalId), rationale: picks.map((p) => `${p.name}: ${p.reasons.slice(0, 2).join('; ')}`).join(' | ') } }] : []),
          ],
          final: picks.length
            ? `[SIMULATED AI] Proposed ${picks.length} hospital(s): ${picks.map((p) => `${p.name} (${p.country}, score ${p.score})`).join(', ')}. Quotation request is waiting for case-manager approval.`
            : '[SIMULATED AI] No additional suitable verified hospitals found for this specialty.',
        }),
      },
    );
    await this.prisma.$transaction([
      this.prisma.medicalTourismCase.update({ where: { id: c.id }, data: { aiMatchJson: { ranked, runId: result.runId, at: new Date().toISOString() } as object } }),
      this.prisma.caseEvent.create({ data: { caseId: c.id, actorId: user.id, type: 'agent', message: `Case Coordinator: ${result.final}`.slice(0, 2000), data: { runId: result.runId } } }),
    ]);
    return { ...result, ranked };
  }
}
