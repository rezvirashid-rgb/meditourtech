'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { BadgeCheck, Languages, MapPin, Star } from 'lucide-react';
import { Footer, PublicNav } from '@/components/shell';
import { Alert, Button, Card, Field, Loading, Select, Textarea } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';
import type { DoctorCard } from '@/lib/types';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dhakaDate = (offset: number) => new Date(Date.now() + 6 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);

export default function DoctorProfile() {
  const { slug } = useParams<{ slug: string }>();
  const { me } = useSession();
  const router = useRouter();
  const d = useApi<DoctorCard>(`/doctors/${slug}`);
  const [date, setDate] = useState(dhakaDate(0));
  const [mode, setMode] = useState<'in_person' | 'online'>('in_person');
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const slots = useApi<{ time: string; mode: string; location: string | null }[]>(d.data ? `/doctors/${d.data.id}/slots?date=${date}&mode=${mode}` : null, [date, mode]);
  const a = useAction();

  if (!d.data) return <><PublicNav /><Loading /></>;
  const doc = d.data;

  return (
    <>
      <PublicNav />
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="flex gap-5">
              <div className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-turquoise-100 text-2xl font-semibold text-teal">{doc.user.fullName.split(' ').slice(-1)[0][0]}</div>
              <div>
                <h1 className="flex items-center gap-2 text-2xl font-semibold text-navy">{doc.title} {doc.user.fullName} <BadgeCheck className="h-5 w-5 text-teal" /></h1>
                <div className="text-teal">{doc.specialties.join(' · ')}</div>
                <div className="mt-1 text-sm text-muted">{doc.qualifications.join(', ')}</div>
                <div className="mt-3 flex flex-wrap gap-4 text-sm text-muted">
                  <span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{doc.hospitalAffiliation}, {doc.city}</span>
                  <span className="flex items-center gap-1"><Star className="h-4 w-4 text-warning" />{doc.rating.toFixed(1)}</span>
                  <span className="flex items-center gap-1"><Languages className="h-4 w-4" />{doc.languages.join(', ')}</span>
                  <span>{doc.yearsExperience} years experience</span>
                  {doc.bmdcNumber && <span>BMDC {doc.bmdcNumber}</span>}
                </div>
              </div>
            </div>
            {doc.bio && <p className="mt-5 text-sm leading-relaxed text-charcoal">{doc.bio}</p>}
          </Card>
          <Card title="Chamber hours">
            <table className="w-full text-sm">
              <tbody>
                {doc.schedules.sort((x, y) => x.weekday - y.weekday).map((s, i) => (
                  <tr key={i} className="border-b border-line/60 last:border-0">
                    <td className="py-2 font-medium">{DAYS[s.weekday]}</td>
                    <td>{s.startTime}–{s.endTime}</td>
                    <td className="capitalize text-muted">{s.mode.replace('_', ' ')}</td>
                    <td className="text-muted">{s.location}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        <Card title="Book an appointment" className="h-fit lg:sticky lg:top-20">
          <div className="mb-4 grid grid-cols-2 gap-2 text-sm">
            {(['in_person', 'online'] as const).map((m) => (
              <button key={m} onClick={() => { setMode(m); setSlot(null); }} className={`rounded-xl p-3 text-left ring-1 ${mode === m ? 'bg-turquoise-100 ring-teal' : 'ring-line'}`}>
                <div className="font-medium">{m === 'online' ? 'Video' : 'Chamber'}</div>
                <div className="text-xs text-muted">{money(m === 'online' ? doc.onlineFeeMinor : doc.consultationFeeMinor, doc.currency)}</div>
              </button>
            ))}
          </div>
          <Field label="Date">
            <Select value={date} onChange={(e) => { setDate(e.target.value); setSlot(null); }} options={Array.from({ length: 10 }, (_, i) => { const v = dhakaDate(i); return { value: v, label: `${DAYS[new Date(v + 'T12:00:00Z').getUTCDay()]} ${v.slice(8)}/${v.slice(5, 7)}` }; })} />
          </Field>
          <div className="mt-3 grid max-h-56 grid-cols-3 gap-2 overflow-y-auto">
            {slots.loading && <div className="col-span-3"><Loading /></div>}
            {slots.data?.length === 0 && <div className="col-span-3 text-sm text-muted">No free slots on this day.</div>}
            {slots.data?.map((s) => (
              <button key={s.time} onClick={() => setSlot(s.time)} className={`rounded-lg py-1.5 text-sm ring-1 ${slot === s.time ? 'bg-teal text-white ring-teal' : 'ring-line hover:bg-soft'}`}>
                {new Date(s.time).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' })}
              </button>
            ))}
          </div>
          <div className="mt-3"><Field label="Reason (optional)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" /></Field></div>
          <div className="mt-3"><Alert tone="error">{a.error}</Alert></div>
          <Button
            className="mt-3 w-full"
            disabled={!slot}
            busy={a.busy}
            onClick={() => {
              if (!me) return router.push(`/login?next=/doctors/${slug}`);
              a.run(async () => {
                const appt = await api.post<{ id: string }>('/appointments', { doctorId: doc.id, scheduledAt: slot, mode, reason: reason || undefined });
                router.push(`/app/patient/appointments/${appt.id}`);
              });
            }}
          >
            {me ? 'Confirm booking' : 'Sign in to book'}
          </Button>
          <p className="mt-2 text-xs text-muted">You can pay online after booking or at the chamber.</p>
        </Card>
      </div>
      <Footer />
    </>
  );
}
