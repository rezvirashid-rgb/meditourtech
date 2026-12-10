'use client';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { BadgeCheck, CalendarOff, Languages, MapPin } from 'lucide-react';
import { Footer, PublicNav } from '@/components/shell';
import { Alert, Button, Card, Field, Loading, Select, Textarea, fmtDay } from '@/components/ui';
import { DAYS, FavouriteButton, NextSlotChip, Rating, RatingBreakdown, ReviewList, SlotPicker, type ReviewItem } from '@/components/care';
import { api, money } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';
import type { DoctorCard } from '@/lib/types';

function DoctorProfile() {
  const { slug } = useParams<{ slug: string }>();
  const { me } = useSession();
  const router = useRouter();
  const sp = useSearchParams();
  const followUpOf = sp.get('followUpOf');
  const d = useApi<DoctorCard>(`/doctors/${slug}`, [me?.id]);
  const reviews = useApi<ReviewItem[]>(d.data ? `/doctors/${d.data.id}/reviews` : null);
  const isPatient = !!me?.roles.includes('patient');
  const profile = useApi<any>(isPatient ? '/patients/me' : null);
  const [mode, setMode] = useState<'in_person' | 'online'>('in_person');
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [forWhom, setForWhom] = useState('');
  const a = useAction();

  if (!d.data) return <><PublicNav /><Loading /></>;
  const doc = d.data;
  const paused = doc.bookingsPausedUntil && new Date(doc.bookingsPausedUntil) > new Date();
  const login = () => router.push(`/login?next=${encodeURIComponent(`/doctors/${slug}${followUpOf ? `?followUpOf=${followUpOf}` : ''}`)}`);

  return (
    <>
      <PublicNav />
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="flex gap-5">
              <div className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-turquoise-100 text-2xl font-semibold text-teal">{doc.user.fullName.split(' ').slice(-1)[0][0]}</div>
              <div className="flex-1">
                <div className="flex items-start justify-between gap-3">
                  <h1 className="flex items-center gap-2 text-2xl font-semibold text-navy">{doc.user.fullName} <BadgeCheck className="h-5 w-5 text-teal" aria-label="BMDC verified" /></h1>
                  <FavouriteButton doctorId={doc.id} initial={!!doc.isFavourite} signedIn={!!me} onLogin={login} />
                </div>
                <div className="text-teal">{doc.specialties.join(' · ')}</div>
                <div className="mt-1 text-sm text-muted">{doc.qualifications.join(', ')}</div>
                <div className="mt-3 flex flex-wrap gap-4 text-sm text-muted">
                  <span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{doc.hospitalAffiliation}, {doc.city}</span>
                  <Rating rating={doc.rating} count={doc.reviewCount} size="md" />
                  <span className="flex items-center gap-1"><Languages className="h-4 w-4" />{doc.languages.join(', ')}</span>
                  <span>{doc.yearsExperience} years experience</span>
                  {doc.bmdcNumber && <span>BMDC {doc.bmdcNumber}</span>}
                </div>
                <div className="mt-2 flex gap-1 text-sm">Next available: <NextSlotChip iso={doc.nextSlot?.time} /></div>
              </div>
            </div>
            {doc.bio && <p className="mt-5 text-sm leading-relaxed text-charcoal">{doc.bio}</p>}
          </Card>
          {(doc.exceptions?.length ?? 0) > 0 && (
            <Alert tone="warning">
              <span className="flex items-center gap-2"><CalendarOff className="h-4 w-4" />Not available {doc.exceptions!.map((e) => (e.startDate === e.endDate ? fmtDay(e.startDate) : `${fmtDay(e.startDate)} – ${fmtDay(e.endDate)}`)).join(', ')}</span>
            </Alert>
          )}
          <Card title="Chamber hours">
            <table className="w-full text-sm">
              <tbody>
                {[...doc.schedules].sort((x, y) => x.weekday - y.weekday).map((s, i) => (
                  <tr key={i} className="border-b border-line/60 last:border-0">
                    <td className="py-2 font-medium">{DAYS[s.weekday]}</td>
                    <td>{s.startTime}–{s.endTime}</td>
                    <td className="capitalize text-muted">{s.mode === 'both' ? 'Chamber & video' : s.mode.replace('_', ' ')}</td>
                    <td className="text-muted">{s.location}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card title={`Patient reviews${doc.reviewCount ? ` (${doc.reviewCount})` : ''}`}>
            {doc.reviewCount > 0 && (
              <div className="mb-4 grid items-center gap-4 sm:grid-cols-3">
                <div className="text-center">
                  <div className="text-4xl font-semibold text-navy">{doc.rating.toFixed(1)}</div>
                  <div className="text-xs text-muted">from {doc.reviewCount} verified visits</div>
                </div>
                <div className="sm:col-span-2"><RatingBreakdown breakdown={doc.ratingBreakdown ?? {}} count={doc.reviewCount} /></div>
              </div>
            )}
            {reviews.data ? <ReviewList items={reviews.data} /> : <Loading />}
          </Card>
        </div>

        <Card title="Book an appointment" className="h-fit lg:sticky lg:top-20">
          {paused && <div className="mb-3"><Alert tone="warning">New bookings are paused until {new Date(doc.bookingsPausedUntil!).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}{doc.pauseReason ? ` (${doc.pauseReason})` : ''}.</Alert></div>}
          <div className="mb-4 grid grid-cols-2 gap-2 text-sm">
            {(['in_person', 'online'] as const).map((m) => (
              <button key={m} onClick={() => { setMode(m); setSlot(null); }} className={`rounded-xl p-3 text-left ring-1 ${mode === m ? 'bg-turquoise-100 ring-teal' : 'ring-line'}`}>
                <div className="font-medium">{m === 'online' ? 'Video' : 'Chamber'}</div>
                <div className="text-xs text-muted">{money(m === 'online' ? doc.onlineFeeMinor : doc.consultationFeeMinor, doc.currency)}</div>
              </button>
            ))}
          </div>
          {followUpOf && <div className="mb-3"><Alert tone="success">Follow-up visit: half the chamber fee ({money(Math.round(doc.consultationFeeMinor / 2), doc.currency)}).{sp.get('date') ? ` Your doctor suggested ${fmtDay(sp.get('date')!)}.` : ''}</Alert></div>}
          <SlotPicker doctorId={doc.id} mode={mode} value={slot} onChange={setSlot} initialDate={sp.get('date')} />
          {isPatient && !followUpOf && (
            <div className="mt-3">
              <Field label="Who is this appointment for?" hint="Add family members under My health">
                <Select value={forWhom} onChange={(e) => setForWhom(e.target.value)} options={[{ value: '', label: 'Myself' }, ...((profile.data?.family ?? []) as any[]).map((f) => ({ value: f.id, label: `${f.fullName} (${f.relation})` }))]} />
              </Field>
            </div>
          )}
          <div className="mt-3"><Field label="Reason (optional)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" /></Field></div>
          <div className="mt-3"><Alert tone="error">{a.error}</Alert></div>
          <Button
            className="mt-3 w-full"
            disabled={!slot}
            busy={a.busy}
            onClick={() => {
              if (!me) return login();
              a.run(async () => {
                const appt = await api.post<{ id: string }>('/appointments', { doctorId: doc.id, scheduledAt: slot, mode, reason: reason || undefined, familyMemberId: forWhom || undefined, followUpOf: followUpOf || undefined });
                router.push(`/app/patient/appointments/${appt.id}?booked=1`);
              });
            }}
          >
            {me ? 'Confirm booking' : 'Sign in to book'}
          </Button>
          <p className="mt-2 text-xs text-muted">Pay online after booking or at the chamber. Full refund if you cancel 24+ hours before; 50% from 2 to 24 hours before.</p>
        </Card>
      </div>
      <Footer />
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<><PublicNav /><Loading /></>}>
      <DoctorProfile />
    </Suspense>
  );
}
