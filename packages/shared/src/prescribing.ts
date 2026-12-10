/**
 * Prescribing safety helpers. These are clinical decision support only: they flag
 * possible problems from a curated, non-exhaustive reference list. The prescribing
 * doctor remains responsible for every decision.
 */

export interface DrugRef {
  name: string;
  drugClass: string;
  allergyGroups: string[];
}
export interface InteractionRef {
  a: string;
  b: string;
  severity: 'major' | 'moderate' | 'minor' | string;
  note: string;
}
export interface AllergyHit {
  drug: string;
  allergy: string;
  matchedOn: 'name' | 'group' | 'class';
}
export interface InteractionHit {
  drugA: string;
  drugB: string;
  severity: string;
  note: string;
  withCurrentMedication: boolean;
}
export interface RxCheckResult {
  allergies: AllergyHit[];
  interactions: InteractionHit[];
  duplicates: string[];
  /** Signing is blocked until each allergy hit is acknowledged with a reason. */
  blocking: boolean;
  disclaimer: string;
}

export const RX_CHECK_DISCLAIMER =
  'Decision support only. Checks use a limited reference list and are not exhaustive; use your clinical judgement.';

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Resolve a free-text drug line ("Amoxicillin 500 mg") to a reference drug, by longest matching generic name. */
export function resolveDrug(text: string, refs: DrugRef[]): DrugRef | undefined {
  const t = norm(text);
  let best: DrugRef | undefined;
  for (const r of refs) {
    const n = norm(r.name);
    if ((t === n || t.startsWith(n + ' ') || t.includes(n)) && (!best || n.length > best.name.length)) best = r;
  }
  return best;
}

/** Does an allergy entry (e.g. "Penicillin", "NSAIDs", "sulfa") match a drug? */
export function matchAllergy(allergy: string, drugText: string, ref?: DrugRef): AllergyHit['matchedOn'] | null {
  const a = norm(allergy).replace(/s$/, '');
  const aliases: Record<string, string> = { sulfa: 'sulfonamide', sulpha: 'sulfonamide', 'sulfa drug': 'sulfonamide', aspirin: 'aspirin', nsaid: 'nsaid' };
  const key = aliases[a] ?? a;
  if (!key) return null;
  const name = norm(ref?.name ?? drugText);
  if (name === key || name.includes(key) || (key.length >= 4 && key.includes(name))) return 'name';
  if (ref?.allergyGroups.some((g) => norm(g) === key || norm(g).replace(/s$/, '') === key)) return 'group';
  if (ref && norm(ref.drugClass).includes(key)) return 'class';
  return null;
}

/** Interaction lookup by generic name or class, in either order. */
export function findInteraction(x: DrugRef, y: DrugRef, table: InteractionRef[]): InteractionRef | undefined {
  const keysX = [norm(x.name), norm(x.drugClass), ...x.allergyGroups.map(norm)];
  const keysY = [norm(y.name), norm(y.drugClass), ...y.allergyGroups.map(norm)];
  return table.find((i) => {
    const a = norm(i.a);
    const b = norm(i.b);
    return (keysX.includes(a) && keysY.includes(b)) || (keysX.includes(b) && keysY.includes(a));
  });
}

export function checkPrescription(input: {
  items: { drug: string }[];
  allergies: string[];
  currentMedications: string[];
  drugs: DrugRef[];
  interactions: InteractionRef[];
}): RxCheckResult {
  const lines = input.items.filter((i) => i.drug?.trim());
  const resolved = lines.map((i) => ({ text: i.drug.trim(), ref: resolveDrug(i.drug, input.drugs) }));
  const allergies: AllergyHit[] = [];
  for (const r of resolved)
    for (const a of input.allergies) {
      const m = matchAllergy(a, r.text, r.ref);
      if (m) allergies.push({ drug: r.ref?.name ?? r.text, allergy: a, matchedOn: m });
    }

  const interactions: InteractionHit[] = [];
  const seen = new Set<string>();
  const push = (x: DrugRef, y: DrugRef, current: boolean) => {
    const hit = findInteraction(x, y, input.interactions);
    const k = [x.name, y.name].sort().join('|');
    if (hit && !seen.has(k) && norm(x.name) !== norm(y.name)) {
      seen.add(k);
      interactions.push({ drugA: x.name, drugB: y.name, severity: hit.severity, note: hit.note, withCurrentMedication: current });
    }
  };
  const refs = resolved.map((r) => r.ref).filter((r): r is DrugRef => !!r);
  for (let i = 0; i < refs.length; i++) for (let j = i + 1; j < refs.length; j++) push(refs[i]!, refs[j]!, false);
  const meds = input.currentMedications.map((m) => resolveDrug(m, input.drugs)).filter((r): r is DrugRef => !!r);
  for (const r of refs) for (const m of meds) push(r, m, true);

  const counts = new Map<string, number>();
  for (const r of resolved) {
    const k = r.ref?.name ?? norm(r.text);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const duplicates = [...counts].filter(([, n]) => n > 1).map(([k]) => k);

  return { allergies, interactions, duplicates, blocking: allergies.length > 0, disclaimer: RX_CHECK_DISCLAIMER };
}

/** Follow-up messaging window: patients may message until completedAt + windowDays. 0 = off. */
export function followUpOpenUntil(completedAt: Date | string | null | undefined, windowDays: number): Date | null {
  if (!completedAt || windowDays <= 0) return null;
  return new Date(new Date(completedAt).getTime() + windowDays * 86_400_000);
}
export function isFollowUpOpen(completedAt: Date | string | null | undefined, windowDays: number, now = new Date()): boolean {
  const until = followUpOpenUntil(completedAt, windowDays);
  return !!until && now.getTime() <= until.getTime();
}

export const CONSULTATION_PLATFORM_FEE_BPS = 1000;

/** Earnings maths for a doctor: platform fee applies to online payments only; chamber cash is the doctor's own. */
export function earningsTotals(rows: { amountMinor: number; channel: 'online' | 'chamber' }[], feeBps = CONSULTATION_PLATFORM_FEE_BPS) {
  let online = 0;
  let chamber = 0;
  let fee = 0;
  for (const r of rows) {
    if (r.channel === 'online') {
      online += r.amountMinor;
      fee += Math.floor((r.amountMinor * feeBps) / 10000);
    } else chamber += r.amountMinor;
  }
  return { grossMinor: online + chamber, onlineMinor: online, chamberMinor: chamber, platformFeeMinor: fee, netMinor: online + chamber - fee };
}
