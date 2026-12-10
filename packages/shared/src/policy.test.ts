import { describe, expect, it } from 'vitest';
import { canReschedule, cancellationRefund, canReview, generateSlots } from './index';

const NOW = new Date('2026-12-14T00:00:00Z').getTime(); // Monday 06:00 Dhaka
const inHours = (h: number) => new Date(NOW + h * 3600_000);

describe('reschedule policy', () => {
  it('allows upcoming appointments outside the 2h window', () => {
    expect(canReschedule({ status: 'booked', scheduledAt: inHours(5) }, NOW).ok).toBe(true);
  });
  it('blocks late, completed or repeatedly moved appointments', () => {
    expect(canReschedule({ status: 'booked', scheduledAt: inHours(1) }, NOW).ok).toBe(false);
    expect(canReschedule({ status: 'completed', scheduledAt: inHours(5) }, NOW).ok).toBe(false);
    expect(canReschedule({ status: 'confirmed', scheduledAt: inHours(48), rescheduleCount: 2 }, NOW).ok).toBe(false);
  });
});

describe('cancellation refund', () => {
  const base = { status: 'booked', feeMinor: 100000, paymentStatus: 'paid' };
  it('refunds in full 24h+ ahead, half within 2-24h, nothing under 2h', () => {
    expect(cancellationRefund({ ...base, scheduledAt: inHours(30) }, false, NOW).refundMinor).toBe(100000);
    expect(cancellationRefund({ ...base, scheduledAt: inHours(10) }, false, NOW).refundMinor).toBe(50000);
    expect(cancellationRefund({ ...base, scheduledAt: inHours(1) }, false, NOW).refundMinor).toBe(0);
  });
  it('always refunds in full when the doctor cancels, and never when unpaid', () => {
    expect(cancellationRefund({ ...base, scheduledAt: inHours(1) }, true, NOW).refundPercent).toBe(100);
    expect(cancellationRefund({ ...base, paymentStatus: 'unpaid', scheduledAt: inHours(30) }, false, NOW).refundMinor).toBe(0);
  });
});

describe('reviews', () => {
  it('only after completion, once, within 30 days', () => {
    expect(canReview({ status: 'booked', scheduledAt: inHours(-1) }, false, NOW).ok).toBe(false);
    expect(canReview({ status: 'completed', scheduledAt: inHours(-1) }, false, NOW).ok).toBe(true);
    expect(canReview({ status: 'completed', scheduledAt: inHours(-1) }, true, NOW).ok).toBe(false);
    expect(canReview({ status: 'completed', scheduledAt: inHours(-24 * 31) }, false, NOW).ok).toBe(false);
  });
});

describe('slot generation', () => {
  const schedules = [{ weekday: 1, startTime: '17:00', endTime: '18:00', mode: 'both', slotMinutes: 15 }];
  it('creates slots for the matching weekday', () => {
    expect(generateSlots({ date: '2026-12-14', schedules, exceptions: [], takenTimes: new Set(), now: NOW })).toHaveLength(4);
  });
  it('returns nothing on leave days', () => {
    expect(generateSlots({ date: '2026-12-14', schedules, exceptions: [{ startDate: '2026-12-13', endDate: '2026-12-15' }], takenTimes: new Set(), now: NOW })).toHaveLength(0);
  });
  it('respects booking pauses and session caps', () => {
    const first = new Date('2026-12-14T17:00:00+06:00').getTime();
    expect(generateSlots({ date: '2026-12-14', schedules, exceptions: [], takenTimes: new Set(), pausedUntil: new Date(first + 30 * 60_000), now: NOW })).toHaveLength(2);
    const capped = [{ ...schedules[0], maxPatients: 2 }];
    expect(generateSlots({ date: '2026-12-14', schedules: capped, exceptions: [], takenTimes: new Set([first]), now: NOW })).toHaveLength(1);
    expect(generateSlots({ date: '2026-12-14', schedules: capped, exceptions: [], takenTimes: new Set([first, first + 15 * 60_000]), now: NOW })).toHaveLength(0);
  });
});
