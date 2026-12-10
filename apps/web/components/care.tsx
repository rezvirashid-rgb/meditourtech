'use client';
import { useState } from 'react';
import { CalendarClock, Heart, ShieldCheck, Star } from 'lucide-react';
import { Alert, Button, Field, Input, Loading, Select, Textarea, fmtDay } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const dhakaDate = (offset: number) => new Date(Date.now() + 6 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' });

/** "Today 17:30", "Tomorrow 10:00", "Mon 15 Dec 10:00". */
export function nextSlotLabel(iso?: string | null) {
  if (!iso) return null;
  const day = new Date(new Date(iso).getTime() + 6 * 3600_000).toISOString().slice(0, 10);
  const prefix = day === dhakaDate(0) ? 'Today' : day === dhakaDate(1) ? 'Tomorrow' : new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short' });
  return `${prefix} ${fmtTime(iso)}`;
}

/** Shows "New" until a doctor has verified reviews, so no unearned ratings are displayed. */
export function Rating({ rating, count, size = 'sm' }: { rating: number; count: number; size?: 'sm' | 'md' }) {
  const cls = size === 'md' ? 'h-4 w-4' : 'h-3 w-3';
  if (!count) return <span className="rounded-full bg-soft px-2 py-0.5 text-xs text-muted">New</span>;
  return (
    <span className="flex items-center gap-1" aria-label={`Rated ${rating.toFixed(1)} out of 5 from ${count} verified reviews`}>
      <Star className={`${cls} fill-warning text-warning`} />
      <span className="font-medium text-charcoal">{rating.toFixed(1)}</span>
      <span className="text-muted">({count})</span>
    </span>
  );
}

export function Stars({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  return (
    <span className="inline-flex gap-1" role={onChange ? 'radiogroup' : undefined} aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={!onChange} onClick={() => onChange?.(n)} role={onChange ? 'radio' : undefined} aria-checked={onChange ? value === n : undefined} aria-label={`${n} star${n > 1 ? 's' : ''}`}>
          <Star className={`h-5 w-5 ${n <= value ? 'fill-warning text-warning' : 'text-line'}`} />
        </button>
      ))}
    </span>
  );
}

export function FavouriteButton({ doctorId, initial, signedIn, onLogin }: { doctorId: string; initial: boolean; signedIn: boolean; onLogin: () => void }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? 'Remove from my doctors' : 'Save to my doctors'}
      title={on ? 'Saved to My doctors' : 'Save to My doctors'}
      disabled={busy}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!signedIn) return onLogin();
        setBusy(true);
        try {
          if (on) await api.del(`/doctors/${doctorId}/favourite`);
          else await api.put(`/doctors/${doctorId}/favourite`, {});
          setOn(!on);
        } finally {
          setBusy(false);
        }
      }}
      className="grid h-9 w-9 place-items-center rounded-full ring-1 ring-line hover:bg-soft"
    >
      <Heart className={`h-4 w-4 ${on ? 'fill-error text-error' : 'text-muted'}`} />
    </button>
  );
}

/** Date strip + free slots. Used for booking and rescheduling. */
export function SlotPicker({ doctorId, mode, value, onChange, days = 14, initialDate }: { doctorId: string; mode: string; value: string | null; onChange: (t: string | null) => void; days?: number; initialDate?: string | null }) {
  const [date, setDate] = useState(initialDate && initialDate >= dhakaDate(0) && initialDate <= dhakaDate(days - 1) ? initialDate : dhakaDate(0));
  const slots = useApi<{ time: string; mode: string; location: string | null }[]>(`/doctors/${doctorId}/slots?date=${date}&mode=${mode}`, [date, mode]);
  return (
    <div>
      <Field label="Date">
        <Select
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            onChange(null);
          }}
          options={Array.from({ length: days }, (_, i) => {
            const v = dhakaDate(i);
            return { value: v, label: `${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAYS[new Date(v + 'T12:00:00Z').getUTCDay()]} ${v.slice(8)}/${v.slice(5, 7)}` };
          })}
        />
      </Field>
      <div className="mt-3 grid max-h-56 grid-cols-3 gap-2 overflow-y-auto">
        {slots.loading && <div className="col-span-3"><Loading /></div>}
        {slots.data?.length === 0 && <div className="col-span-3 text-sm text-muted">No free slots on this day. Try another date.</div>}
        {slots.data?.map((s) => (
          <button key={s.time} type="button" onClick={() => onChange(s.time)} className={`rounded-lg py-1.5 text-sm ring-1 ${value === s.time ? 'bg-teal text-white ring-teal' : 'ring-line hover:bg-soft'}`}>
            {fmtTime(s.time)}
          </button>
        ))}
      </div>
    </div>
  );
}

export type ReviewItem = { id: string; rating: number; text: string | null; reply: string | null; repliedAt: string | null; createdAt: string; reviewer: string; mode: string };

export function ReviewList({ items, onReply }: { items: ReviewItem[]; onReply?: (id: string, reply: string) => Promise<void> }) {
  if (!items.length) return <p className="text-sm text-muted">No reviews yet. Only patients who completed a visit can leave one.</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((r) => (
        <li key={r.id} className="py-3">
          <div className="flex items-center gap-2 text-sm">
            <Stars value={r.rating} />
            <span className="font-medium">{r.reviewer}</span>
            <span className="flex items-center gap-1 text-xs text-success"><ShieldCheck className="h-3 w-3" />Verified visit</span>
            <span className="ml-auto text-xs text-muted">{fmtDay(r.createdAt)} · {r.mode === 'online' ? 'Video' : 'Chamber'}</span>
          </div>
          {r.text && <p className="mt-1 text-sm text-charcoal">{r.text}</p>}
          {r.reply && <div className="mt-2 rounded-xl bg-soft p-3 text-sm"><span className="text-xs font-medium text-teal">Doctor’s reply</span><p>{r.reply}</p></div>}
          {!r.reply && onReply && <ReplyBox onSend={(t) => onReply(r.id, t)} />}
        </li>
      ))}
    </ul>
  );
}

function ReplyBox({ onSend }: { onSend: (t: string) => Promise<void> }) {
  const [t, setT] = useState('');
  const a = useAction();
  return (
    <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); a.run(() => onSend(t)); }}>
      <Input value={t} onChange={(e) => setT(e.target.value)} placeholder="Reply publicly (no medical details)" aria-label="Reply" />
      <Button variant="secondary" busy={a.busy} disabled={t.trim().length < 2}>Reply</Button>
    </form>
  );
}

export function RatingBreakdown({ breakdown, count }: { breakdown: Record<string, number>; count: number }) {
  return (
    <div className="space-y-1">
      {[5, 4, 3, 2, 1].map((r) => (
        <div key={r} className="flex items-center gap-2 text-xs">
          <span className="w-3">{r}</span>
          <div className="h-2 flex-1 rounded-full bg-soft"><div className="h-2 rounded-full bg-warning" style={{ width: `${count ? ((breakdown[r] ?? 0) / count) * 100 : 0}%` }} /></div>
          <span className="w-5 text-right text-muted">{breakdown[r] ?? 0}</span>
        </div>
      ))}
    </div>
  );
}

/** Pre-visit form. Records ticked here are shared with this doctor only, until 30 days after the visit. */
export function IntakeForm({ appt, onSaved }: { appt: any; onSaved: () => void }) {
  const recs = useApi<any[]>('/patients/me/records');
  const i = appt.intake;
  const [f, setF] = useState({ symptoms: i?.symptoms ?? appt.reason ?? '', duration: i?.duration ?? '', currentMeds: i?.currentMeds ?? '', questions: i?.questions ?? '' });
  const [ids, setIds] = useState<string[]>(i?.recordIds ?? []);
  const a = useAction();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        a.run(async () => {
          await api.put(`/appointments/${appt.id}/intake`, { ...f, duration: f.duration || undefined, currentMeds: f.currentMeds || undefined, questions: f.questions || undefined, recordIds: ids });
          onSaved();
        }, 'Saved. Your doctor will see this before the visit.');
      }}
    >
      <Field label="What is the main problem?"><Textarea value={f.symptoms} onChange={(e) => setF({ ...f, symptoms: e.target.value })} className="min-h-20" required minLength={3} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Since when?"><Input value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} placeholder="e.g. 2 weeks" /></Field>
        <Field label="Medicines you take now"><Input value={f.currentMeds} onChange={(e) => setF({ ...f, currentMeds: e.target.value })} /></Field>
      </div>
      <Field label="Questions for the doctor"><Textarea value={f.questions} onChange={(e) => setF({ ...f, questions: e.target.value })} className="min-h-16" /></Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Share reports with this doctor</legend>
        <p className="mb-2 text-xs text-muted">Only the reports you tick are shared, with this doctor only, until 30 days after the visit. You can change this any time before the visit.</p>
        {recs.loading && <Loading />}
        {recs.data?.length === 0 && <p className="text-sm text-muted">You have no reports in your records yet.</p>}
        <div className="grid gap-1 sm:grid-cols-2">
          {recs.data?.map((r) => (
            <label key={r.id} className="flex items-center gap-2 rounded-lg p-2 text-sm ring-1 ring-line">
              <input type="checkbox" checked={ids.includes(r.id)} onChange={(e) => setIds(e.target.checked ? [...ids, r.id] : ids.filter((x) => x !== r.id))} />
              <span className="flex-1">{r.title}</span>
              <span className="text-xs text-muted">{fmtDay(r.recordDate ?? r.createdAt)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      <Button busy={a.busy}>{i ? 'Update pre-visit form' : 'Send to doctor'}</Button>
    </form>
  );
}

export function IntakeSummary({ appt }: { appt: any }) {
  const i = appt.intake;
  if (!i) return <p className="text-sm text-muted">The patient has not filled in the pre-visit form.</p>;
  return (
    <div className="space-y-2 text-sm">
      <div><span className="text-xs text-muted">Main problem</span><p>{i.symptoms}</p></div>
      {i.duration && <div><span className="text-xs text-muted">Since</span><p>{i.duration}</p></div>}
      {i.currentMeds && <div><span className="text-xs text-muted">Current medicines</span><p>{i.currentMeds}</p></div>}
      {i.questions && <div><span className="text-xs text-muted">Questions</span><p>{i.questions}</p></div>}
      <div>
        <span className="text-xs text-muted">Reports shared for this visit</span>
        {appt.sharedRecords?.length ? <ul className="list-inside list-disc">{appt.sharedRecords.map((r: any) => <li key={r.id}>{r.title} <span className="text-xs text-muted">{fmtDay(r.recordDate)}</span></li>)}</ul> : <p className="text-muted">None</p>}
      </div>
    </div>
  );
}

export function NextSlotChip({ iso }: { iso?: string | null }) {
  const l = nextSlotLabel(iso);
  return l ? <span className="flex items-center gap-1 text-success"><CalendarClock className="h-3 w-3" />{l}</span> : <span className="text-muted">No free slot in 2 weeks</span>;
}
