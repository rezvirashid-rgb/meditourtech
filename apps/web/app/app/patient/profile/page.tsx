'use client';
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Alert, Button, Card, Field, Input, Loading, PageHeader, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const KINDS = {
  conditions: { title: 'Conditions', fields: ['name', 'status'], label: (x: any) => `${x.name}${x.status ? ` (${x.status})` : ''}` },
  allergies: { title: 'Allergies', fields: ['substance', 'reaction', 'severity'], label: (x: any) => `${x.substance}${x.reaction ? ` — ${x.reaction}` : ''}` },
  medications: { title: 'Current medications', fields: ['name', 'dosage', 'frequency'], label: (x: any) => [x.name, x.dosage, x.frequency].filter(Boolean).join(' · ') },
  family: { title: 'Family members (you manage their care)', fields: ['fullName', 'relation'], label: (x: any) => `${x.fullName} (${x.relation})` },
} as const;

function ItemList({ kind, items, reload }: { kind: keyof typeof KINDS; items: any[]; reload: () => void }) {
  const k = KINDS[kind];
  const [f, setF] = useState<Record<string, string>>({});
  const a = useAction();
  return (
    <Card title={k.title}>
      <ul className="mb-3 space-y-1 text-sm">
        {items.map((x) => (
          <li key={x.id} className="flex items-center justify-between rounded-lg bg-soft px-3 py-1.5">
            {k.label(x)}
            <button aria-label="Remove" onClick={() => a.run(async () => { await api.del(`/patients/me/${kind}/${x.id}`); reload(); })}><Trash2 className="h-4 w-4 text-muted" /></button>
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api.post(`/patients/me/${kind}`, Object.fromEntries(Object.entries(f).filter(([, v]) => v))); setF({}); reload(); }); }}>
        {k.fields.map((fl) => <Input key={fl} required={fl === k.fields[0]} placeholder={fl} value={f[fl] ?? ''} onChange={(e) => setF({ ...f, [fl]: e.target.value })} className="w-36 flex-1" />)}
        <Button variant="secondary" busy={a.busy}>Add</Button>
      </form>
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}

export default function Profile() {
  const p = useApi<any>('/patients/me');
  const [f, setF] = useState<any>({});
  const a = useAction();
  useEffect(() => {
    if (p.data) setF({ dateOfBirth: p.data.dateOfBirth?.slice(0, 10) ?? '', gender: p.data.gender ?? '', bloodGroup: p.data.bloodGroup ?? '', heightCm: p.data.heightCm ?? '', weightKg: p.data.weightKg ?? '', city: p.data.city ?? '', emergencyContact: p.data.emergencyContact ?? '' });
  }, [p.data]);
  if (!p.data) return <Loading />;
  return (
    <>
      <PageHeader title="Health profile" subtitle="Doctors you consult see this summary (with your consent) so you don’t have to repeat yourself." />
      <Card title="Basics" className="mb-6">
        <form
          className="grid gap-3 md:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            a.run(async () => {
              await api.patch('/patients/me', { ...f, dateOfBirth: f.dateOfBirth || undefined, heightCm: f.heightCm ? +f.heightCm : undefined, weightKg: f.weightKg ? +f.weightKg : undefined, gender: f.gender || undefined, bloodGroup: f.bloodGroup || undefined });
              p.reload();
            }, 'Saved');
          }}
        >
          <Field label="Date of birth"><Input type="date" value={f.dateOfBirth ?? ''} onChange={(e) => setF({ ...f, dateOfBirth: e.target.value })} /></Field>
          <Field label="Gender"><Select value={f.gender ?? ''} onChange={(e) => setF({ ...f, gender: e.target.value })} options={[{ value: '', label: '—' }, 'female', 'male', 'other']} /></Field>
          <Field label="Blood group"><Select value={f.bloodGroup ?? ''} onChange={(e) => setF({ ...f, bloodGroup: e.target.value })} options={[{ value: '', label: '—' }, 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-']} /></Field>
          <Field label="City"><Input value={f.city ?? ''} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
          <Field label="Height (cm)"><Input type="number" value={f.heightCm ?? ''} onChange={(e) => setF({ ...f, heightCm: e.target.value })} /></Field>
          <Field label="Weight (kg)"><Input type="number" value={f.weightKg ?? ''} onChange={(e) => setF({ ...f, weightKg: e.target.value })} /></Field>
          <Field label="Emergency contact"><Input value={f.emergencyContact ?? ''} onChange={(e) => setF({ ...f, emergencyContact: e.target.value })} /></Field>
          <div className="flex items-end"><Button busy={a.busy}>Save</Button></div>
        </form>
        <div className="mt-3"><Alert tone="error">{a.error}</Alert><Alert tone="success">{a.ok}</Alert></div>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => <ItemList key={k} kind={k} items={p.data[k] ?? []} reload={p.reload} />)}
      </div>
    </>
  );
}
