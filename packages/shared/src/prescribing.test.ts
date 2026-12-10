import { describe, expect, it } from 'vitest';
import { checkPrescription, earningsTotals, findInteraction, isFollowUpOpen, matchAllergy, resolveDrug } from './prescribing';

const drugs = [
  { name: 'Amoxicillin', drugClass: 'Penicillin antibiotic', allergyGroups: ['penicillin', 'beta-lactam'] },
  { name: 'Ibuprofen', drugClass: 'NSAID', allergyGroups: ['nsaid'] },
  { name: 'Warfarin', drugClass: 'Anticoagulant', allergyGroups: [] },
  { name: 'Paracetamol', drugClass: 'Analgesic', allergyGroups: [] },
  { name: 'Co-trimoxazole', drugClass: 'Sulfonamide antibiotic', allergyGroups: ['sulfonamide'] },
];
const interactions = [{ a: 'Warfarin', b: 'nsaid', severity: 'major', note: 'Bleeding risk' }];

describe('prescribing checks', () => {
  it('resolves free text to the longest generic name', () => {
    expect(resolveDrug('Amoxicillin 500 mg', drugs)?.name).toBe('Amoxicillin');
    expect(resolveDrug('unknown', drugs)).toBeUndefined();
  });
  it('matches allergies by name, group and alias', () => {
    expect(matchAllergy('Penicillin', 'Amoxicillin', drugs[0])).toBe('group');
    expect(matchAllergy('NSAIDs', 'Ibuprofen', drugs[1])).toBe('group');
    expect(matchAllergy('sulfa', 'Co-trimoxazole', drugs[4])).toBe('group');
    expect(matchAllergy('Ibuprofen', 'Ibuprofen 400', drugs[1])).toBe('name');
    expect(matchAllergy('Peanuts', 'Paracetamol', drugs[3])).toBeNull();
  });
  it('finds interactions symmetrically by name or class', () => {
    expect(findInteraction(drugs[2]!, drugs[1]!, interactions)?.severity).toBe('major');
    expect(findInteraction(drugs[1]!, drugs[2]!, interactions)?.severity).toBe('major');
    expect(findInteraction(drugs[3]!, drugs[2]!, interactions)).toBeUndefined();
  });
  it('combines allergy, interaction (incl. current meds) and duplicate checks', () => {
    const r = checkPrescription({
      items: [{ drug: 'Amoxicillin 500mg' }, { drug: 'Ibuprofen' }, { drug: 'ibuprofen 200' }],
      allergies: ['Penicillin'],
      currentMedications: ['Warfarin 5 mg'],
      drugs,
      interactions,
    });
    expect(r.allergies).toHaveLength(1);
    expect(r.blocking).toBe(true);
    expect(r.interactions[0]).toMatchObject({ severity: 'major', withCurrentMedication: true });
    expect(r.duplicates).toEqual(['Ibuprofen']);
  });
  it('follow-up window opens and closes', () => {
    const done = new Date('2026-12-01T10:00:00Z');
    expect(isFollowUpOpen(done, 7, new Date('2026-12-08T09:00:00Z'))).toBe(true);
    expect(isFollowUpOpen(done, 7, new Date('2026-12-08T11:00:00Z'))).toBe(false);
    expect(isFollowUpOpen(done, 0, new Date('2026-12-01T11:00:00Z'))).toBe(false);
    expect(isFollowUpOpen(null, 7)).toBe(false);
  });
  it('earnings: fee on online payments only', () => {
    const t = earningsTotals([
      { amountMinor: 100000, channel: 'online' },
      { amountMinor: 50000, channel: 'chamber' },
    ]);
    expect(t).toEqual({ grossMinor: 150000, onlineMinor: 100000, chamberMinor: 50000, platformFeeMinor: 10000, netMinor: 140000 });
  });
});
