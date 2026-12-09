import { z } from 'zod';

export const AI_DISCLAIMER_CLINICAL =
  'AI-generated suggestions for clinician review only. Not a diagnosis or prescription. The treating physician must verify every item.';
export const AI_DISCLAIMER_PATIENT =
  'This assistant gives general guidance and helps you find the right doctor. It does not diagnose. In an emergency, call 999 or go to the nearest hospital.';

export const RED_FLAG_TERMS = [
  'chest pain',
  'shortness of breath',
  'difficulty breathing',
  'unconscious',
  'fainting',
  'seizure',
  'stroke',
  'slurred speech',
  'face drooping',
  'severe bleeding',
  'vomiting blood',
  'suicidal',
  'severe head injury',
  'sudden weakness',
  'not breathing',
];

export const NavigatorResult = z.object({
  urgent: z.boolean(),
  urgentMessage: z.string().nullable(),
  suggestedSpecialties: z.array(z.object({ specialty: z.string(), reason: z.string() })),
  explanation: z.string(),
  questionsToAskDoctor: z.array(z.string()),
});
export type NavigatorResultT = z.infer<typeof NavigatorResult>;

export const ReportSummary = z.object({
  documentType: z.string(),
  summary: z.string(),
  keyFindings: z.array(z.object({ finding: z.string(), value: z.string().nullable(), flag: z.enum(['normal', 'high', 'low', 'abnormal', 'unknown']), source: z.string() })),
  medications: z.array(z.string()),
  diagnosesMentioned: z.array(z.string()),
  redFlags: z.array(z.string()),
  missingInformation: z.array(z.string()),
  confidence: z.enum(['low', 'medium', 'high']),
});
export type ReportSummaryT = z.infer<typeof ReportSummary>;

export const ClinicalSuggestions = z.object({
  historySummary: z.string(),
  differentials: z.array(z.object({ condition: z.string(), rationale: z.string(), likelihood: z.enum(['low', 'moderate', 'high']) })),
  suggestedInvestigations: z.array(z.object({ test: z.string(), reason: z.string() })),
  redFlags: z.array(z.string()),
  internationalOptions: z.array(z.object({ treatment: z.string(), whenToConsider: z.string() })),
  references: z.array(z.string()),
});
export type ClinicalSuggestionsT = z.infer<typeof ClinicalSuggestions>;

export const HospitalMatch = z.object({
  matches: z.array(z.object({ hospitalId: z.string(), score: z.number(), reasons: z.array(z.string()) })),
  enquirySummary: z.string(),
  missingDocuments: z.array(z.string()),
});
export type HospitalMatchT = z.infer<typeof HospitalMatch>;

export const QuoteExtraction = z.object({
  hospitalName: z.string().nullable(),
  currency: z.string(),
  items: z.array(z.object({ description: z.string(), amountMinor: z.number().int() })),
  totalMinor: z.number().int(),
  lengthOfStayDays: z.number().int().nullable(),
  inclusions: z.array(z.string()),
  exclusions: z.array(z.string()),
  validityDays: z.number().int().nullable(),
});
export type QuoteExtractionT = z.infer<typeof QuoteExtraction>;

export const AGENT_KEYS = [
  'patient_navigator',
  'clinical_assistant',
  'document_intake',
  'case_coordinator',
  'quotation_analyst',
  'hospital_liaison',
  'partner_ops_fraud',
  'finance_reconciliation',
  'insurance_financing_assistant',
  'support_agent',
  'travel_visa_coordinator',
  'compliance_audit',
  'growth_content',
  'ops_analyst',
] as const;
export type AgentKey = (typeof AGENT_KEYS)[number];

export function detectRedFlags(text: string): string[] {
  const t = text.toLowerCase();
  return RED_FLAG_TERMS.filter((term) => t.includes(term));
}

export const QuoteComparison = z.object({
  narrative: z.string(),
  keyDifferences: z.array(z.string()),
  questionsToAsk: z.array(z.string()),
});
export type QuoteComparisonT = z.infer<typeof QuoteComparison>;
