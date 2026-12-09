import { describe, expect, it } from 'vitest';
import {
  assertBalanced,
  assertTransition,
  calculateEmi,
  CaseStatus,
  CommissionRuleInput,
  CommissionStatus,
  computeCommission,
  can,
  indicativeEligibility,
  validateRule,
  detectRedFlags,
} from './index';

const baseRule: CommissionRuleInput = {
  id: 'r1',
  name: 'Treatment 5%',
  eventType: 'treatment_booking',
  basis: 'percent',
  poolBps: 500,
  levelSplitsBps: [7000, 2000, 1000],
  priority: 0,
  active: true,
};
const event = { type: 'treatment_booking', amountMinor: 1_000_000_00, currency: 'BDT', hospitalId: 'h1', country: 'IN', occurredAt: new Date('2026-12-01') };
const chain = [
  { partnerId: 'a', category: 'doctor' as const, level: 0 },
  { partnerId: 'b', category: 'agency' as const, level: 1 },
  { partnerId: 'c', category: 'agency' as const, level: 2 },
];

describe('commission engine', () => {
  it('splits the pool across approved levels', () => {
    const r = computeCommission(event, chain, [baseRule]);
    expect(r.poolMinor).toBe(5_000_000);
    expect(r.lines.map((l) => l.amountMinor)).toEqual([3_500_000, 1_000_000, 500_000]);
    expect(r.unallocatedMinor).toBe(0);
  });

  it('never pays commission for recruiting an affiliate', () => {
    const r = computeCommission({ ...event, type: 'affiliate_signup' }, chain, [baseRule]);
    expect(r.lines).toHaveLength(0);
    expect(r.reason).toBe('not_a_qualifying_revenue_event');
  });

  it('applies caps and keeps missing-level share with the platform', () => {
    const r = computeCommission(event, chain.slice(0, 1), [{ ...baseRule, capMinor: 100_000 }]);
    expect(r.poolMinor).toBe(100_000);
    expect(r.lines).toEqual([{ partnerId: 'a', level: 0, amountMinor: 70_000, ruleId: 'r1' }]);
    expect(r.unallocatedMinor).toBe(30_000);
  });

  it('prefers the more specific / higher priority rule', () => {
    const special: CommissionRuleInput = { ...baseRule, id: 'r2', hospitalId: 'h1', poolBps: 800, priority: 10 };
    const r = computeCommission(event, chain, [baseRule, special]);
    expect(r.rule?.id).toBe('r2');
  });

  it('returns nothing without a direct referrer or matching rule', () => {
    expect(computeCommission(event, [], [baseRule]).reason).toBe('no_attributed_partner');
    expect(computeCommission({ ...event, type: 'consultation' }, chain, [baseRule]).reason).toBe('no_matching_rule');
  });

  it('validates rule splits', () => {
    expect(validateRule({ ...baseRule, levelSplitsBps: [8000, 3000] })).toContain('Level splits exceed 100% of the pool');
    expect(validateRule(baseRule)).toEqual([]);
  });

  it('assigns rounding remainder to the direct referrer', () => {
    const r = computeCommission({ ...event, amountMinor: 333 }, chain, [{ ...baseRule, poolBps: 10000, levelSplitsBps: [3333, 3333, 3334] }]);
    const total = r.lines.reduce((s, l) => s + l.amountMinor, 0);
    expect(total).toBe(333);
  });
});

describe('ledger', () => {
  it('accepts balanced entries and rejects unbalanced', () => {
    expect(() => assertBalanced([{ accountCode: 'a', debitMinor: 100, creditMinor: 0 }, { accountCode: 'b', debitMinor: 0, creditMinor: 100 }])).not.toThrow();
    expect(() => assertBalanced([{ accountCode: 'a', debitMinor: 100, creditMinor: 0 }, { accountCode: 'b', debitMinor: 0, creditMinor: 90 }])).toThrow(/Unbalanced/);
    expect(() => assertBalanced([{ accountCode: 'a', debitMinor: 100, creditMinor: 100 }, { accountCode: 'b', debitMinor: 0, creditMinor: 0 }])).toThrow();
  });
});

describe('state machines', () => {
  it('allows valid and blocks invalid case transitions', () => {
    expect(() => assertTransition(CaseStatus, 'draft', 'submitted')).not.toThrow();
    expect(() => assertTransition(CaseStatus, 'draft', 'booked')).toThrow();
    expect(() => assertTransition(CommissionStatus, 'paid', 'pending')).toThrow();
  });
});

describe('finance calculators', () => {
  it('computes EMI', () => {
    const r = calculateEmi(1_000_000_00, 12, 12);
    expect(r.emiMinor).toBe(8_884_879);
    expect(calculateEmi(1200, 0, 12).emiMinor).toBe(100);
  });
  it('returns an indicative eligibility with disclaimer', () => {
    const r = indicativeEligibility({ monthlyIncomeMinor: 100_000_00, existingEmiMinor: 10_000_00, annualRatePercent: 12, months: 24 });
    expect(r.monthlyCapacityMinor).toBe(40_000_00);
    expect(r.indicativeMaxPrincipalMinor).toBeGreaterThan(0);
    expect(r.disclaimer).toMatch(/not a loan offer/);
  });
});

describe('permissions and safety', () => {
  it('denies affiliates access to medical records', () => {
    expect(can(['affiliate'], 'records.read.consented')).toBe(false);
    expect(can(['doctor'], 'prescriptions.sign')).toBe(true);
    expect(can(['patient'], 'prescriptions.sign')).toBe(false);
  });
  it('detects red flags', () => {
    expect(detectRedFlags('I have crushing chest pain and shortness of breath')).toEqual(['chest pain', 'shortness of breath']);
  });
});
