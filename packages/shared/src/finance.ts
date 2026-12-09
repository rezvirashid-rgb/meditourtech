/** Indicative EMI. Not a bank approval. principal and result in minor units. */
export function calculateEmi(principalMinor: number, annualRatePercent: number, months: number) {
  if (principalMinor <= 0 || months <= 0) return { emiMinor: 0, totalMinor: 0, interestMinor: 0 };
  const r = annualRatePercent / 12 / 100;
  const emi = r === 0 ? principalMinor / months : (principalMinor * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
  const emiMinor = Math.round(emi);
  const totalMinor = emiMinor * months;
  return { emiMinor, totalMinor, interestMinor: totalMinor - principalMinor };
}

/** Indicative eligibility using a debt-to-income cap. Never presented as an approval. */
export function indicativeEligibility(input: {
  monthlyIncomeMinor: number;
  existingEmiMinor: number;
  annualRatePercent: number;
  months: number;
  maxDtiPercent?: number;
  productMaxMinor?: number;
}) {
  const dti = input.maxDtiPercent ?? 50;
  const capacity = Math.max(0, Math.floor((input.monthlyIncomeMinor * dti) / 100) - input.existingEmiMinor);
  const r = input.annualRatePercent / 12 / 100;
  const n = input.months;
  let maxPrincipal = r === 0 ? capacity * n : (capacity * (Math.pow(1 + r, n) - 1)) / (r * Math.pow(1 + r, n));
  maxPrincipal = Math.floor(maxPrincipal);
  if (input.productMaxMinor != null) maxPrincipal = Math.min(maxPrincipal, input.productMaxMinor);
  return { monthlyCapacityMinor: capacity, indicativeMaxPrincipalMinor: maxPrincipal, disclaimer: INDICATIVE_DISCLAIMER };
}

export const INDICATIVE_DISCLAIMER =
  'Indicative estimate only. This is not a loan offer or approval; the bank makes all lending decisions.';

/** Simple premium estimate for insurance product browsing. */
export function estimatePremium(input: { baseAnnualMinor: number; age: number; members: number; coverageMinor: number; baseCoverageMinor: number }) {
  const ageFactor = input.age < 30 ? 1 : input.age < 45 ? 1.3 : input.age < 60 ? 1.8 : 2.6;
  const coverFactor = input.coverageMinor / input.baseCoverageMinor;
  const memberFactor = 1 + (input.members - 1) * 0.6;
  return Math.round(input.baseAnnualMinor * ageFactor * coverFactor * memberFactor);
}

export type LedgerLineInput = { accountCode: string; debitMinor: number; creditMinor: number };

/** Double-entry invariant: each entry must balance and lines are one-sided and non-negative. */
export function assertBalanced(lines: LedgerLineInput[]): void {
  if (lines.length < 2) throw new Error('A journal entry needs at least two lines');
  let dr = 0;
  let cr = 0;
  for (const l of lines) {
    if (l.debitMinor < 0 || l.creditMinor < 0) throw new Error('Ledger amounts must be non-negative');
    if (l.debitMinor > 0 && l.creditMinor > 0) throw new Error('A ledger line is either a debit or a credit');
    if (!Number.isInteger(l.debitMinor) || !Number.isInteger(l.creditMinor)) throw new Error('Ledger amounts must be integers');
    dr += l.debitMinor;
    cr += l.creditMinor;
  }
  if (dr !== cr) throw new Error(`Unbalanced journal entry: debit ${dr} != credit ${cr}`);
  if (dr === 0) throw new Error('Journal entry has zero value');
}

export function formatMoney(minor: number, currency = 'BDT'): string {
  const major = minor / 100;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: currency === 'BDT' ? 0 : 2 }).format(major);
  } catch {
    return `${currency} ${major.toFixed(2)}`;
  }
}

/** Indicative FX table for comparing foreign quotations in BDT (POC; replace with a rates adapter). */
export const INDICATIVE_FX_TO_BDT: Record<string, number> = {
  BDT: 1,
  USD: 122,
  INR: 1.42,
  THB: 3.55,
  SGD: 92,
  MYR: 27.5,
  AED: 33.2,
};

export function toBdtMinor(minor: number, currency: string): number {
  return Math.round(minor * (INDICATIVE_FX_TO_BDT[currency] ?? 1));
}
