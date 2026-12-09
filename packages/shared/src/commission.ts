/**
 * Commission engine. Pure and deterministic so web previews, the API and tests share it.
 * Money is always integer minor units (paisa / cents).
 */

export const QUALIFYING_EVENT_TYPES = [
  'consultation',
  'diagnostic_test',
  'treatment_booking',
  'insurance_policy',
  'loan_disbursement',
] as const;
export type QualifyingEventType = (typeof QUALIFYING_EVENT_TYPES)[number];

export const PARTNER_CATEGORIES = [
  'doctor',
  'nurse',
  'consultant',
  'agency',
  'independent_agent',
  'student',
  'corporate',
  'diagnostic_centre',
  'hospital',
  'other',
] as const;
export type PartnerCategory = (typeof PARTNER_CATEGORIES)[number];

export interface RevenueEvent {
  type: string;
  amountMinor: number;
  currency: string;
  hospitalId?: string | null;
  country?: string | null;
  occurredAt: Date;
}

export interface Participant {
  partnerId: string;
  category: PartnerCategory;
  /** 0 = direct referrer, 1 = its approved parent, ... */
  level: number;
}

export interface CommissionRuleInput {
  id: string;
  name: string;
  eventType: QualifyingEventType;
  hospitalId?: string | null;
  partnerCategory?: PartnerCategory | null;
  country?: string | null;
  validFrom?: Date | null;
  validTo?: Date | null;
  basis: 'percent' | 'flat';
  /** basis points of revenue when basis=percent (1000 = 10%) */
  poolBps?: number | null;
  flatMinor?: number | null;
  capMinor?: number | null;
  /** share of the pool per hierarchy level, in basis points of the pool; must total <= 10000 */
  levelSplitsBps: number[];
  priority: number;
  active: boolean;
}

export interface CommissionLine {
  partnerId: string;
  level: number;
  amountMinor: number;
  ruleId: string;
}

export interface CommissionResult {
  rule: CommissionRuleInput | null;
  poolMinor: number;
  lines: CommissionLine[];
  /** pool value not allocated (missing levels) that stays with the platform */
  unallocatedMinor: number;
  reason?: string;
}

export function isQualifyingEvent(type: string): type is QualifyingEventType {
  return (QUALIFYING_EVENT_TYPES as readonly string[]).includes(type);
}

function specificity(rule: CommissionRuleInput): number {
  return (rule.hospitalId ? 4 : 0) + (rule.partnerCategory ? 2 : 0) + (rule.country ? 1 : 0);
}

export function selectRule(
  event: RevenueEvent,
  direct: Participant,
  rules: CommissionRuleInput[],
): CommissionRuleInput | null {
  const t = event.occurredAt.getTime();
  const candidates = rules.filter(
    (r) =>
      r.active &&
      r.eventType === event.type &&
      (!r.hospitalId || r.hospitalId === event.hospitalId) &&
      (!r.partnerCategory || r.partnerCategory === direct.category) &&
      (!r.country || r.country === event.country) &&
      (!r.validFrom || r.validFrom.getTime() <= t) &&
      (!r.validTo || r.validTo.getTime() >= t),
  );
  candidates.sort((a, b) => b.priority - a.priority || specificity(b) - specificity(a));
  return candidates[0] ?? null;
}

export function validateRule(rule: CommissionRuleInput): string[] {
  const errors: string[] = [];
  const total = rule.levelSplitsBps.reduce((s, x) => s + x, 0);
  if (total > 10000) errors.push('Level splits exceed 100% of the pool');
  if (rule.levelSplitsBps.some((x) => x < 0)) errors.push('Level splits must be non-negative');
  if (rule.basis === 'percent' && (rule.poolBps == null || rule.poolBps < 0 || rule.poolBps > 10000))
    errors.push('Percent rules need poolBps between 0 and 10000');
  if (rule.basis === 'flat' && (rule.flatMinor == null || rule.flatMinor < 0)) errors.push('Flat rules need flatMinor >= 0');
  return errors;
}

/**
 * Compute commission lines for a qualifying revenue event.
 * Participants must come from an approved referral chain ordered by level.
 * Non-revenue events (e.g. a new affiliate signing up) never produce commission.
 */
export function computeCommission(
  event: RevenueEvent,
  participants: Participant[],
  rules: CommissionRuleInput[],
): CommissionResult {
  if (!isQualifyingEvent(event.type)) {
    return { rule: null, poolMinor: 0, lines: [], unallocatedMinor: 0, reason: 'not_a_qualifying_revenue_event' };
  }
  if (!Number.isInteger(event.amountMinor) || event.amountMinor <= 0) {
    return { rule: null, poolMinor: 0, lines: [], unallocatedMinor: 0, reason: 'non_positive_amount' };
  }
  const ordered = [...participants].sort((a, b) => a.level - b.level);
  const direct = ordered.find((p) => p.level === 0);
  if (!direct) return { rule: null, poolMinor: 0, lines: [], unallocatedMinor: 0, reason: 'no_attributed_partner' };

  const rule = selectRule(event, direct, rules);
  if (!rule) return { rule: null, poolMinor: 0, lines: [], unallocatedMinor: 0, reason: 'no_matching_rule' };

  let pool = rule.basis === 'percent' ? Math.floor((event.amountMinor * (rule.poolBps ?? 0)) / 10000) : (rule.flatMinor ?? 0);
  if (rule.capMinor != null) pool = Math.min(pool, rule.capMinor);
  pool = Math.min(pool, event.amountMinor);

  const lines: CommissionLine[] = [];
  let allocated = 0;
  rule.levelSplitsBps.forEach((bps, level) => {
    const p = ordered.find((x) => x.level === level);
    if (!p || bps <= 0) return;
    const amt = Math.floor((pool * bps) / 10000);
    if (amt > 0) {
      lines.push({ partnerId: p.partnerId, level, amountMinor: amt, ruleId: rule.id });
      allocated += amt;
    }
  });

  // Rounding remainder of present levels goes to the direct referrer.
  const presentBps = rule.levelSplitsBps.reduce((s, bps, level) => (ordered.some((x) => x.level === level) ? s + bps : s), 0);
  const expected = Math.floor((pool * presentBps) / 10000);
  const remainder = expected - allocated;
  if (remainder > 0) {
    const d = lines.find((l) => l.level === 0);
    if (d) {
      d.amountMinor += remainder;
      allocated += remainder;
    }
  }

  return { rule, poolMinor: pool, lines, unallocatedMinor: pool - allocated };
}
