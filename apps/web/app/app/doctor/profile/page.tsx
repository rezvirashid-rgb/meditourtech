'use client';
import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Card, Field, Input, Loading, PageHeader, Select, StatusChip, Textarea } from '@/components/ui';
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
    setF({ title: x.title, bmdcNumber: x.bmdcNumber ?? '', specialties: x.specialties.join(', '), qualifications: x.qualifications.join(', '), languages: x.languages.join(', '), yearsExperience: x.yearsExperience, bio: x.bio ?? '', city: x.city ?? '', hospitalAffiliation: x.hospitalAffiliation ?? '', fee: x.consultationFeeMinor / 100, onlineFee: x.onlineFeeMinor / 100, avg: x.avgConsultMinutes });
    setSched(x.schedules.map(({ weekday, startTime, endTime, mode, location, slotMinutes }: any) => ({ weekday, startTime, endTime, mode, location: location ?? '', slotMinutes })));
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
                await api.patch('/doctors/me/profile', { title: f.title, bmdcNumber: f.bmdcNumber || undefined, specialties: csv(f.specialties), qualifications: csv(f.qualifications), languages: csv(f.languages), yearsExperience: +f.yearsExperience, bio: f.bio, city: f.city, hospitalAffiliation: f.hospitalAffiliation, consultationFeeMinor: Math.round(+f.fee * 100), onlineFeeMinor: Math.round(+f.onlineFee * 100), avgConsultMinutes: +f.avg });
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
            <div className="sm:col-span-2"><Field label="About you"><Textarea value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></Field></div>
            <div><Button busy={a.busy}>Save profile</Button></div>
          </form>
          <div className="mt-3"><Alert tone="error">{a.error}</Alert><Alert tone="success">{a.ok}</Alert></div>
        </Card>
        <Card title="Weekly schedule" actions={<Badge>Asia/Dhaka</Badge>}>
          <div className="space-y-2">
            {sched.map((r, i) => {
              const set = (k: string, v: any) => setSched(sched.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
              return (
                <div key={i} className="grid grid-cols-6 items-center gap-2">
                  <Select value={String(r.weekday)} onChange={(e) => set('weekday', +e.target.value)} options={DAYS.map((d, k) => ({ value: String(k), label: d }))} />
                  <Input type="time" value={r.startTime} onChange={(e) => set('startTime', e.target.value)} />
                  <Input type="time" value={r.endTime} onChange={(e) => set('endTime', e.target.value)} />
                  <Select value={r.mode} onChange={(e) => set('mode', e.target.value)} options={[{ value: 'both', label: 'Both' }, { value: 'in_person', label: 'Chamber' }, { value: 'online', label: 'Video' }]} />
                  <Input type="number" value={r.slotMinutes} onChange={(e) => set('slotMinutes', +e.target.value)} aria-label="Slot minutes" />
                  <button aria-label="Remove" onClick={() => setSched(sched.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-muted" /></button>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex gap-2">
            <Button variant="ghost" onClick={() => setSched([...sched, { weekday: 0, startTime: '17:00', endTime: '21:00', mode: 'both', location: '', slotMinutes: 15 }])}><Plus className="h-4 w-4" />Add session</Button>
            <Button busy={s.busy} onClick={() => s.run(async () => { await api.put('/doctors/me/schedules', sched.map((x) => ({ ...x, location: x.location || undefined }))); d.reload(); }, 'Schedule saved')}>Save schedule</Button>
          </div>
          <div className="mt-3"><Alert tone="error">{s.error}</Alert><Alert tone="success">{s.ok}</Alert></div>
        </Card>
      </div>
    </>
  );
}
