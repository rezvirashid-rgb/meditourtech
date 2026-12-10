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

/**
 * Patient-facing appointment policy (Release 1). Pure functions so web, mobile and API agree.
 * Times are compared in epoch ms; `now` is injectable for tests.
 */
export const APPOINTMENT_POLICY = {
  rescheduleMinHours: 2,
  maxReschedules: 2,
  fullRefundHours: 24,
  partialRefundHours: 2,
  partialRefundPercent: 50,
  reviewWindowDays: 30,
} as const;

const ACTIVE_BOOKING = ['booked', 'confirmed'];
const hoursUntil = (scheduledAt: Date | string, now: number) => (new Date(scheduledAt).getTime() - now) / 3600_000;

export function canReschedule(a: { status: string; scheduledAt: Date | string; rescheduleCount?: number }, now = Date.now()): { ok: boolean; reason?: string } {
  if (!ACTIVE_BOOKING.includes(a.status)) return { ok: false, reason: 'Only upcoming appointments can be rescheduled' };
  if ((a.rescheduleCount ?? 0) >= APPOINTMENT_POLICY.maxReschedules) return { ok: false, reason: `An appointment can be rescheduled at most ${APPOINTMENT_POLICY.maxReschedules} times` };
  if (hoursUntil(a.scheduledAt, now) < APPOINTMENT_POLICY.rescheduleMinHours) return { ok: false, reason: `Reschedule at least ${APPOINTMENT_POLICY.rescheduleMinHours} hours before the appointment` };
  return { ok: true };
}

/** Refund owed if the patient cancels now. Doctor-side cancellations always refund in full. */
export function cancellationRefund(a: { status: string; scheduledAt: Date | string; feeMinor: number; paymentStatus: string }, byDoctor = false, now = Date.now()): { refundPercent: number; refundMinor: number; label: string } {
  if (a.paymentStatus !== 'paid') return { refundPercent: 0, refundMinor: 0, label: 'Nothing has been paid, so no refund is due.' };
  const h = hoursUntil(a.scheduledAt, now);
  const pct = byDoctor || h >= APPOINTMENT_POLICY.fullRefundHours ? 100 : h >= APPOINTMENT_POLICY.partialRefundHours ? APPOINTMENT_POLICY.partialRefundPercent : 0;
  const refundMinor = Math.round((a.feeMinor * pct) / 100);
  const label = pct === 100 ? 'Full refund' : pct > 0 ? `${pct}% refund (less than ${APPOINTMENT_POLICY.fullRefundHours} hours before)` : `No refund (less than ${APPOINTMENT_POLICY.partialRefundHours} hours before)`;
  return { refundPercent: pct, refundMinor, label };
}

export function canReview(a: { status: string; scheduledAt: Date | string; updatedAt?: Date | string }, hasReview: boolean, now = Date.now()): { ok: boolean; reason?: string } {
  if (a.status !== 'completed') return { ok: false, reason: 'You can review a doctor after the consultation is completed' };
  if (hasReview) return { ok: false, reason: 'You have already reviewed this visit' };
  const ref = new Date(a.updatedAt ?? a.scheduledAt).getTime();
  if (now - ref > APPOINTMENT_POLICY.reviewWindowDays * 86400_000) return { ok: false, reason: `Reviews close ${APPOINTMENT_POLICY.reviewWindowDays} days after the visit` };
  return { ok: true };
}

/** Slot generation shared by search (next available) and the booking calendar. */
export function generateSlots(input: {
  date: string; // YYYY-MM-DD, Asia/Dhaka
  schedules: { weekday: number; startTime: string; endTime: string; mode: string; location?: string | null; slotMinutes: number; maxPatients?: number | null }[];
  exceptions: { startDate: string; endDate: string }[];
  takenTimes: Set<number>;
  pausedUntil?: Date | string | null;
  mode?: string;
  now?: number;
}): { time: string; mode: string; location: string | null }[] {
  const now = input.now ?? Date.now();
  if (input.exceptions.some((e) => e.startDate <= input.date && input.date <= e.endDate)) return [];
  const pausedUntil = input.pausedUntil ? new Date(input.pausedUntil).getTime() : 0;
  const weekday = new Date(`${input.date}T12:00:00+06:00`).getUTCDay();
  const out: { time: string; mode: string; location: string | null }[] = [];
  for (const s of input.schedules) {
    if (s.weekday !== weekday) continue;
    if (input.mode && s.mode !== 'both' && s.mode !== input.mode) continue;
    const start = new Date(`${input.date}T${s.startTime}:00+06:00`).getTime();
    const end = new Date(`${input.date}T${s.endTime}:00+06:00`).getTime();
    const step = s.slotMinutes * 60_000;
    let bookedInSession = 0;
    for (let t = start; t + step <= end; t += step) if (input.takenTimes.has(t)) bookedInSession++;
    if (s.maxPatients != null && bookedInSession >= s.maxPatients) continue;
    let free = s.maxPatients != null ? s.maxPatients - bookedInSession : Infinity;
    for (let t = start; t + step <= end && free > 0; t += step) {
      if (input.takenTimes.has(t) || t <= now || t < pausedUntil) continue;
      out.push({ time: new Date(t).toISOString(), mode: s.mode, location: s.location ?? null });
      free--;
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}
