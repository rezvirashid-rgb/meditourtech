import { describe, expect, it } from 'vitest';
import { CaseStatus, JOURNEY_STAGES, stageForStatus } from './index';

describe('journey stages', () => {
  it('maps every case status', () => {
    for (const s of CaseStatus.states) {
      const p = stageForStatus(s);
      if (s === 'cancelled') expect(p).toEqual({ stage: null, index: -1, paused: false });
      else expect(JOURNEY_STAGES[p.index]).toBe(p.stage);
    }
  });
  it('never moves backwards along the normal path', () => {
    const path = ['draft', 'submitted', 'docs_pending', 'under_review', 'quotes_requested', 'quotes_received', 'patient_deciding', 'hospital_selected', 'financing', 'booked', 'travelling', 'in_treatment', 'discharged', 'follow_up', 'closed'] as const;
    const idx = path.map((s) => stageForStatus(s).index);
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
    expect(idx.at(-1)).toBe(6);
  });
  it('keeps a held case at the stage it had reached', () => {
    expect(stageForStatus('on_hold', 'booked')).toEqual({ stage: 'prepare', index: 3, paused: true });
    expect(stageForStatus('on_hold')).toEqual({ stage: 'reach_out', index: 0, paused: true });
  });
});
