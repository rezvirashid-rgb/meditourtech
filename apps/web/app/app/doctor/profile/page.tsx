'use client';
import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Card, Field, Input, Loading, PageHeader, Select, StatusChip, Textarea, fmtDate, fmtDay } from '@/components/ui';
import { Rating, ReviewList, dhakaDate, type ReviewItem } from '@/components/care';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export default function DoctorProfile() {
  const d = useApi<any>('/doctors/me/profile');
  const [f, setF] = useState<any>(null);
  const [sched, setSched] = useState<any[]>([]);
  const a = useAction();
  const s = useAction();
  useEffect(() => {
    if (!d.data) return;
    const x = d.data;
    setF({ title: x.title, bmdcNumber: x.bmdcNumber ?? '', specialties: x.specialties.join(', '), qualifications: x.qualifications.join(', '), languages: x.languages.join(', '), yearsExperience: x.yearsExperience, bio: x.bio ?? '', city: x.city ?? '', hospitalAffiliation: x.hospitalAffiliation ?? '', fee: x.consultationFeeMinor / 100, onlineFee: x.onlineFeeMinor / 100, avg: x.avgConsultMinutes, fuDays: x.followUpWindowDays });
    setSched(x.schedules.map(({ weekday, startTime, endTime, mode, location, slotMinutes, maxPatients }: any) => ({ weekday, startTime, endTime, mode, location: location ?? '', slotMinutes, maxPatients: maxPatients ?? '' })));
  }, [d.data]);
  if (!f) return <Loading />;
  return (
    <>
      <PageHeader title="Profile & schedule" actions={<StatusChip status={d.data.verificationStatus} />} />
      {d.data.verificationStatus !== 'verified' && <Alert tone="warning">Your profile is not yet visible to patients. Our verification team checks your BMDC registration before listing you.</Alert>}
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <Card title="Public profile">
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              a.run(async () => {
                await api.patch('/doctors/me/profile', { title: f.title, bmdcNumber: f.bmdcNumber || undefined, specialties: csv(f.specialties), qualifications: csv(f.qualifications), languages: csv(f.languages), yearsExperience: +f.yearsExperience, bio: f.bio, city: f.city, hospitalAffiliation: f.hospitalAffiliation, consultationFeeMinor: Math.round(+f.fee * 100), onlineFeeMinor: Math.round(+f.onlineFee * 100), avgConsultMinutes: +f.avg, followUpWindowDays: +f.fuDays });
                d.reload();
              }, 'Profile saved');
            }}
          >
            <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label="BMDC registration no."><Input value={f.bmdcNumber} onChange={(e) => setF({ ...f, bmdcNumber: e.target.value })} /></Field>
            <Field label="Specialties (comma separated)"><Input value={f.specialties} onChange={(e) => setF({ ...f, specialties: e.target.value })} /></Field>
            <Field label="Qualifications"><Input value={f.qualifications} onChange={(e) => setF({ ...f, qualifications: e.target.value })} /></Field>
            <Field label="Languages"><Input value={f.languages} onChange={(e) => setF({ ...f, languages: e.target.value })} /></Field>
            <Field label="Years of experience"><Input type="number" value={f.yearsExperience} onChange={(e) => setF({ ...f, yearsExperience: e.target.value })} /></Field>
            <Field label="Hospital / chamber"><Input value={f.hospitalAffiliation} onChange={(e) => setF({ ...f, hospitalAffiliation: e.target.value })} /></Field>
            <Field label="City"><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
            <Field label="Chamber fee (BDT)"><Input type="number" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} /></Field>
            <Field label="Video fee (BDT)"><Input type="number" value={f.onlineFee} onChange={(e) => setF({ ...f, onlineFee: e.target.value })} /></Field>
            <Field label="Average consult (min)" hint="Used to estimate patients’ waiting time"><Input type="number" value={f.avg} onChange={(e) => setF({ ...f, avg: e.target.value })} /></Field>
            <Field label="Follow-up message window (days)" hint="Patients can message you about a visit for this many days after it. 0 turns it off."><Input type="number" min={0} max={30} value={f.fuDays} onChange={(e) => setF({ ...f, fuDays: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="About you"><Textarea value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></Field></div>
            <div><Button busy={a.busy}>Save profile</Button></div>
          </form>
          <div className="mt-3"><Alert tone="error">{a.error}</Alert><Alert tone="success">{a.ok}</Alert></div>
        </Card>
        <Availability doc={d.data} reload={d.reload} />
        <Card title="Weekly schedule" className="lg:col-span-2" actions={<Badge>Asia/Dhaka</Badge>}>
          <div className="mb-2 grid grid-cols-[1fr_1fr_1fr_1fr_6rem_7rem_2rem] gap-2 text-xs text-muted"><span>Day</span><span>From</span><span>To</span><span>Mode</span><span>Min/slot</span><span>Max patients</span><span /></div>
          <div className="space-y-2">
            {sched.map((r, i) => {
              const set = (k: string, v: any) => setSched(sched.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
              return (
                <div key={i} className="grid grid-cols-[1fr_1fr_1fr_1fr_6rem_7rem_2rem] items-center gap-2">
                  <Select value={String(r.weekday)} onChange={(e) => set('weekday', +e.target.value)} options={DAYS.map((d, k) => ({ value: String(k), label: d }))} />
                  <Input type="time" value={r.startTime} onChange={(e) => set('startTime', e.target.value)} />
                  <Input type="time" value={r.endTime} onChange={(e) => set('endTime', e.target.value)} />
                  <Select value={r.mode} onChange={(e) => set('mode', e.target.value)} options={[{ value: 'both', label: 'Both' }, { value: 'in_person', label: 'Chamber' }, { value: 'online', label: 'Video' }]} />
                  <Input type="number" value={r.slotMinutes} onChange={(e) => set('slotMinutes', +e.target.value)} aria-label="Slot minutes" title="Minutes per slot" />
                  <Input type="number" min={1} value={r.maxPatients} onChange={(e) => set('maxPatients', e.target.value)} placeholder="No cap" aria-label="Max patients" title="Maximum patients this session" />
                  <button aria-label="Remove" onClick={() => setSched(sched.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-muted" /></button>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex gap-2">
            <Button variant="ghost" onClick={() => setSched([...sched, { weekday: 0, startTime: '17:00', endTime: '21:00', mode: 'both', location: '', slotMinutes: 15, maxPatients: '' }])}><Plus className="h-4 w-4" />Add session</Button>
            <Button busy={s.busy} onClick={() => s.run(async () => { await api.put('/doctors/me/schedules', sched.map((x) => ({ ...x, location: x.location || undefined, maxPatients: x.maxPatients ? +x.maxPatients : null }))); d.reload(); }, 'Schedule saved')}>Save schedule</Button>
          </div>
          <div className="mt-3"><Alert tone="error">{s.error}</Alert><Alert tone="success">{s.ok}</Alert></div>
        </Card>
        <Assistants />
        <div className="lg:col-span-2"><MyReviews /></div>
      </div>
    </>
  );
}

function Availability({ doc, reload }: { doc: any; reload: () => void }) {
  const [ex, setEx] = useState({ startDate: dhakaDate(1), endDate: dhakaDate(1), reason: '' });
  const [affected, setAffected] = useState<any[] | null>(null);
  const [pause, setPause] = useState({ hours: '3', reason: '' });
  const a = useAction();
  const p = useAction();
  const paused = doc.bookingsPausedUntil && new Date(doc.bookingsPausedUntil) > new Date();
  return (
    <Card title="Leave & availability">
      <div className="space-y-4">
        <div>
          <div className="text-sm font-medium">Pause new bookings</div>
          <p className="text-xs text-muted">For emergencies. Existing appointments stay as they are.</p>
          {paused ? (
            <div className="mt-2 flex items-center gap-3">
              <Alert tone="warning">Paused until {fmtDate(doc.bookingsPausedUntil)}{doc.pauseReason ? ` · ${doc.pauseReason}` : ''}</Alert>
              <Button variant="secondary" busy={p.busy} onClick={() => p.run(async () => { await api.post('/doctors/me/pause', { hours: 0 }); reload(); })}>Resume bookings</Button>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <div className="w-36"><Field label="For"><Select value={pause.hours} onChange={(e) => setPause({ ...pause, hours: e.target.value })} options={[{ value: '3', label: '3 hours' }, { value: '12', label: '12 hours' }, { value: '24', label: '1 day' }, { value: '72', label: '3 days' }]} /></Field></div>
              <div className="flex-1"><Field label="Reason (shown to patients)"><Input value={pause.reason} onChange={(e) => setPause({ ...pause, reason: e.target.value })} placeholder="e.g. Emergency surgery" /></Field></div>
              <Button variant="secondary" busy={p.busy} onClick={() => p.run(async () => { await api.post('/doctors/me/pause', { hours: +pause.hours, reason: pause.reason || undefined }); reload(); })}>Pause</Button>
            </div>
          )}
          <Alert tone="error">{p.error}</Alert>
        </div>
        <div>
          <div className="text-sm font-medium">Leave, holidays and conferences</div>
          <p className="text-xs text-muted">No slots are offered on these days.</p>
          <ul className="mt-2 space-y-1 text-sm">
            {doc.exceptions?.length ? doc.exceptions.map((e: any) => (
              <li key={e.id} className="flex items-center justify-between rounded-lg p-2 ring-1 ring-line">
                <span>{e.startDate === e.endDate ? fmtDay(e.startDate) : `${fmtDay(e.startDate)} – ${fmtDay(e.endDate)}`}{e.reason ? <span className="text-muted"> · {e.reason}</span> : null}</span>
                <button aria-label="Remove leave" onClick={() => a.run(async () => { await api.del(`/doctors/me/exceptions/${e.id}`); reload(); })}><Trash2 className="h-4 w-4 text-muted" /></button>
              </li>
            )) : <li className="text-muted">No upcoming leave.</li>}
          </ul>
          <form
            className="mt-3 grid gap-2 sm:grid-cols-2 sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              a.run(async () => {
                const r = await api.post<{ affectedAppointments: any[] }>('/doctors/me/exceptions', { ...ex, reason: ex.reason || undefined });
                setAffected(r.affectedAppointments);
                reload();
              });
            }}
          >
            <Field label="From"><Input type="date" value={ex.startDate} min={dhakaDate(0)} onChange={(e) => setEx({ ...ex, startDate: e.target.value, endDate: e.target.value > ex.endDate ? e.target.value : ex.endDate })} /></Field>
            <Field label="To"><Input type="date" value={ex.endDate} min={ex.startDate} onChange={(e) => setEx({ ...ex, endDate: e.target.value })} /></Field>
            <Field label="Reason"><Input value={ex.reason} onChange={(e) => setEx({ ...ex, reason: e.target.value })} /></Field>
            <Button busy={a.busy}>Add leave</Button>
          </form>
          <Alert tone="error">{a.error}</Alert>
          {affected && affected.length > 0 && (
            <div className="mt-3"><Alert tone="warning">{affected.length} patient(s) are already booked in this period: {affected.map((x) => `${x.patient.user.fullName} (${fmtDate(x.scheduledAt)})`).join(', ')}. Open each appointment to cancel; they will get a full refund and a notification.</Alert></div>
          )}
        </div>
      </div>
    </Card>
  );
}

function MyReviews() {
  const r = useApi<{ rating: number | null; count: number; items: ReviewItem[] }>('/doctors/me/reviews');
  return (
    <Card title="Patient reviews" actions={r.data ? <Rating rating={r.data.rating ?? 0} count={r.data.count} size="md" /> : null}>
      {r.data ? <ReviewList items={r.data.items} onReply={async (id, reply) => { await api.post(`/reviews/${id}/reply`, { reply }); r.reload(); }} /> : <Loading />}
    </Card>
  );
}

function Assistants() {
  const list = useApi<any[]>('/doctors/me/assistants');
  const [f, setF] = useState({ email: '', phone: '', fullName: '' });
  const a = useAction();
  return (
    <Card title="Front-desk assistants">
      <p className="mb-3 text-sm text-muted">Assistants manage your queue, walk-ins, check-in and chamber payments. They cannot see notes, prescriptions or medical records.</p>
      <ul className="mb-3 space-y-2 text-sm">
        {(list.data ?? []).map((r) => (
          <li key={r.id} className="flex items-center justify-between rounded-xl bg-soft p-2">
            <span>{r.user?.fullName}<span className="block text-xs text-muted">{r.user?.email ?? r.user?.phone}</span></span>
            <Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.del(`/doctors/me/assistants/${r.id}`); list.reload(); })}>Remove</Button>
          </li>
        ))}
        {list.data && !list.data.length && <li className="text-muted">No assistants yet.</li>}
      </ul>
      <div className="grid gap-2 sm:grid-cols-3">
        <Input placeholder="Email" aria-label="Assistant email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <Input placeholder="or phone +8801…" aria-label="Assistant phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <Input placeholder="Full name (new accounts)" aria-label="Assistant name" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
      </div>
      <Button className="mt-2" variant="secondary" busy={a.busy} disabled={!f.email && !f.phone} onClick={() => a.run(async () => { await api.post('/doctors/me/assistants', { email: f.email || undefined, phone: f.phone || undefined, fullName: f.fullName || undefined }); setF({ email: '', phone: '', fullName: '' }); list.reload(); }, 'Assistant added.')}>Add assistant</Button>
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
    </Card>
  );
}
