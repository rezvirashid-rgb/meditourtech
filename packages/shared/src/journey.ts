import type { CaseStatusT } from './status';

/** The seven stages patients and their companions see, in order. Staff keep using CaseStatus. */
export const JOURNEY_STAGES = ['reach_out', 'understand', 'choose', 'prepare', 'treatment', 'recover', 'bloom'] as const;
export type JourneyStage = (typeof JOURNEY_STAGES)[number];

const STAGE_OF: Record<Exclude<CaseStatusT, 'on_hold' | 'cancelled'>, JourneyStage> = {
  draft: 'reach_out',
  submitted: 'reach_out',
  docs_pending: 'understand',
  under_review: 'understand',
  quotes_requested: 'choose',
  quotes_received: 'choose',
  patient_deciding: 'choose',
  hospital_selected: 'prepare',
  financing: 'prepare',
  booked: 'prepare',
  travelling: 'prepare',
  in_treatment: 'treatment',
  discharged: 'recover',
  follow_up: 'recover',
  closed: 'bloom',
};

export interface JourneyPosition {
  /** null when the case was cancelled: there is no stage to show. */
  stage: JourneyStage | null;
  /** 0..6, or -1 when there is no stage. */
  index: number;
  paused: boolean;
}

/**
 * Where a case is on the journey. A case on hold stays at the last stage it reached,
 * so pass the status it had before the hold (from its latest status_changed event).
 */
export function stageForStatus(status: CaseStatusT, statusBeforeHold?: CaseStatusT | null): JourneyPosition {
  if (status === 'cancelled') return { stage: null, index: -1, paused: false };
  const paused = status === 'on_hold';
  const s = paused ? (statusBeforeHold ?? 'submitted') : status;
  const stage = s === 'on_hold' || s === 'cancelled' ? 'reach_out' : STAGE_OF[s];
  return { stage, index: JOURNEY_STAGES.indexOf(stage), paused };
}
