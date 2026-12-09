export type StateMachine<S extends string> = {
  initial: S;
  states: readonly S[];
  transitions: Partial<Record<S, readonly S[]>>;
  terminal: readonly S[];
};

function machine<S extends string>(m: StateMachine<S>) {
  return m;
}

export const CaseStatus = machine({
  initial: 'draft',
  states: [
    'draft',
    'submitted',
    'docs_pending',
    'under_review',
    'quotes_requested',
    'quotes_received',
    'patient_deciding',
    'hospital_selected',
    'financing',
    'booked',
    'travelling',
    'in_treatment',
    'discharged',
    'follow_up',
    'closed',
    'on_hold',
    'cancelled',
  ] as const,
  transitions: {
    draft: ['submitted', 'cancelled'],
    submitted: ['docs_pending', 'under_review', 'cancelled', 'on_hold'],
    docs_pending: ['under_review', 'cancelled', 'on_hold'],
    under_review: ['docs_pending', 'quotes_requested', 'cancelled', 'on_hold'],
    quotes_requested: ['quotes_received', 'cancelled', 'on_hold'],
    quotes_received: ['quotes_requested', 'patient_deciding', 'cancelled', 'on_hold'],
    patient_deciding: ['hospital_selected', 'quotes_requested', 'cancelled', 'on_hold'],
    hospital_selected: ['financing', 'booked', 'cancelled', 'on_hold'],
    financing: ['booked', 'hospital_selected', 'cancelled', 'on_hold'],
    booked: ['travelling', 'in_treatment', 'cancelled', 'on_hold'],
    travelling: ['in_treatment', 'cancelled'],
    in_treatment: ['discharged'],
    discharged: ['follow_up', 'closed'],
    follow_up: ['closed'],
    on_hold: ['submitted', 'under_review', 'quotes_requested', 'patient_deciding', 'hospital_selected', 'booked', 'cancelled'],
  },
  terminal: ['closed', 'cancelled'],
});
export type CaseStatusT = (typeof CaseStatus.states)[number];

export const AppointmentStatus = machine({
  initial: 'booked',
  states: ['booked', 'confirmed', 'checked_in', 'in_consultation', 'completed', 'cancelled', 'no_show'] as const,
  transitions: {
    booked: ['confirmed', 'cancelled', 'checked_in'],
    confirmed: ['checked_in', 'cancelled', 'no_show', 'in_consultation'],
    checked_in: ['in_consultation', 'no_show'],
    in_consultation: ['completed'],
  },
  terminal: ['completed', 'cancelled', 'no_show'],
});
export type AppointmentStatusT = (typeof AppointmentStatus.states)[number];

export const QuotationStatus = machine({
  initial: 'requested',
  states: ['requested', 'submitted', 'accepted', 'declined', 'expired', 'withdrawn'] as const,
  transitions: {
    requested: ['submitted', 'withdrawn', 'expired'],
    submitted: ['accepted', 'declined', 'expired', 'withdrawn'],
  },
  terminal: ['accepted', 'declined', 'expired', 'withdrawn'],
});
export type QuotationStatusT = (typeof QuotationStatus.states)[number];

export const LeadStatus = machine({
  initial: 'new',
  states: ['new', 'contacted', 'qualified', 'converted', 'lost', 'duplicate'] as const,
  transitions: {
    new: ['contacted', 'qualified', 'lost', 'duplicate', 'converted'],
    contacted: ['qualified', 'lost', 'converted'],
    qualified: ['converted', 'lost'],
  },
  terminal: ['converted', 'lost', 'duplicate'],
});
export type LeadStatusT = (typeof LeadStatus.states)[number];

export const CommissionStatus = machine({
  initial: 'pending',
  states: ['pending', 'approved', 'earned', 'paid', 'rejected', 'reversed'] as const,
  transitions: {
    pending: ['approved', 'rejected', 'reversed'],
    approved: ['earned', 'reversed'],
    earned: ['paid', 'reversed'],
  },
  terminal: ['paid', 'rejected', 'reversed'],
});
export type CommissionStatusT = (typeof CommissionStatus.states)[number];

export const PaymentStatus = machine({
  initial: 'pending',
  states: ['pending', 'succeeded', 'failed', 'partially_refunded', 'refunded', 'cancelled'] as const,
  transitions: {
    pending: ['succeeded', 'failed', 'cancelled'],
    succeeded: ['partially_refunded', 'refunded'],
    partially_refunded: ['partially_refunded', 'refunded'],
  },
  terminal: ['failed', 'refunded', 'cancelled'],
});
export type PaymentStatusT = (typeof PaymentStatus.states)[number];

export const ApplicationStatus = machine({
  initial: 'draft',
  states: ['draft', 'submitted', 'under_review', 'info_requested', 'approved', 'rejected', 'issued', 'disbursed', 'withdrawn'] as const,
  transitions: {
    draft: ['submitted', 'withdrawn'],
    submitted: ['under_review', 'withdrawn'],
    under_review: ['info_requested', 'approved', 'rejected'],
    info_requested: ['under_review', 'withdrawn'],
    approved: ['issued', 'disbursed'],
  },
  terminal: ['rejected', 'issued', 'disbursed', 'withdrawn'],
});
export type ApplicationStatusT = (typeof ApplicationStatus.states)[number];

export const PayoutStatus = machine({
  initial: 'requested',
  states: ['requested', 'approved', 'processing', 'paid', 'rejected', 'failed'] as const,
  transitions: {
    requested: ['approved', 'rejected'],
    approved: ['processing', 'rejected'],
    processing: ['paid', 'failed'],
  },
  terminal: ['paid', 'rejected', 'failed'],
});
export type PayoutStatusT = (typeof PayoutStatus.states)[number];

export function canTransition<S extends string>(m: StateMachine<S>, from: S, to: S): boolean {
  return (m.transitions[from] ?? []).includes(to);
}

export function assertTransition<S extends string>(m: StateMachine<S>, from: S, to: S): void {
  if (!canTransition(m, from, to)) {
    throw new Error(`Invalid status transition ${from} -> ${to}`);
  }
}

export function nextStates<S extends string>(m: StateMachine<S>, from: S): readonly S[] {
  return m.transitions[from] ?? [];
}
