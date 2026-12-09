'use client';
import { useState } from 'react';
import { Alert, Button, Card, Field, Input, Loading, PageHeader, Select, Table } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export default function Catalogue() {
  const h = useApi<any>('/hospitals/me/profile');
  const treatments = useApi<any[]>('/treatments');
  const [prof, setProf] = useState<any>(null);
  const [pkg, setPkg] = useState<any>({ treatmentSlug: '', name: '', min: '', max: '', currency: 'INR', los: '5', inclusions: '', exclusions: '' });
  const [dept, setDept] = useState({ name: '', headDoctor: '' });
  const a = useAction();
  if (!h.data) return <Loading />;
  const x = h.data;
  const p = prof ?? { description: x.description, accreditations: x.accreditations.join(', '), languages: x.languages.join(', '), intlServices: x.intlServices.join(', '), responseHours: x.responseHours, beds: x.beds ?? '' };
  return (
    <>
      <PageHeader title={x.org.name} subtitle="Your public profile, departments and treatment packages." />
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <Card title="Profile">
          <div className="grid gap-3">
            <Field label="Description"><Input value={p.description} onChange={(e) => setProf({ ...p, description: e.target.value })} /></Field>
            <Field label="Accreditations"><Input value={p.accreditations} onChange={(e) => setProf({ ...p, accreditations: e.target.value })} /></Field>
            <Field label="Languages"><Input value={p.languages} onChange={(e) => setProf({ ...p, languages: e.target.value })} /></Field>
            <Field label="International services"><Input value={p.intlServices} onChange={(e) => setProf({ ...p, intlServices: e.target.value })} placeholder="visa_assistance, airport_pickup, interpreter" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Typical reply (hours)"><Input type="number" value={p.responseHours} onChange={(e) => setProf({ ...p, responseHours: e.target.value })} /></Field>
              <Field label="Beds"><Input type="number" value={p.beds} onChange={(e) => setProf({ ...p, beds: e.target.value })} /></Field>
            </div>
            <div><Button busy={a.busy} onClick={() => a.run(async () => { await api.patch('/hospitals/me/profile', { description: p.description, accreditations: csv(p.accreditations), languages: csv(p.languages), intlServices: csv(p.intlServices), responseHours: +p.responseHours, beds: p.beds ? +p.beds : undefined }); h.reload(); setProf(null); }, 'Profile saved')}>Save profile</Button></div>
          </div>
        </Card>
        <Card title="Departments">
          <ul className="mb-3 space-y-1 text-sm">{x.departments.map((d: any) => <li key={d.id} className="rounded-lg bg-soft px-3 py-1.5">{d.name}{d.headDoctor && <span className="text-muted"> · {d.headDoctor}</span>}</li>)}</ul>
          <div className="flex gap-2">
            <Input placeholder="Department" value={dept.name} onChange={(e) => setDept({ ...dept, name: e.target.value })} />
            <Input placeholder="Head doctor" value={dept.headDoctor} onChange={(e) => setDept({ ...dept, headDoctor: e.target.value })} />
            <Button variant="secondary" disabled={dept.name.length < 2} busy={a.busy} onClick={() => a.run(async () => { await api.put('/hospitals/me/departments', { name: dept.name, headDoctor: dept.headDoctor || undefined }); setDept({ name: '', headDoctor: '' }); h.reload(); })}>Add</Button>
          </div>
        </Card>
      </div>
      <Card title="Treatment packages" className="mt-6">
        <Table
          rows={x.packages}
          columns={[
            { key: 'n', header: 'Package', render: (r) => <>{r.name}<div className="text-xs text-muted">{r.treatment.name}</div></> },
            { key: 'p', header: 'Price range', render: (r) => `${money(r.priceMinMinor, r.currency)} – ${money(r.priceMaxMinor, r.currency)}` },
            { key: 'l', header: 'Stay', render: (r) => `${r.lengthOfStayDays} d` },
            { key: 'a', header: 'Listed', render: (r) => <Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.put('/hospitals/me/packages', { id: r.id, name: r.name, priceMinMinor: r.priceMinMinor, priceMaxMinor: r.priceMaxMinor, currency: r.currency, lengthOfStayDays: r.lengthOfStayDays, inclusions: r.inclusions, exclusions: r.exclusions, active: !r.active }); h.reload(); })}>{r.active ? 'Active — hide' : 'Hidden — show'}</Button> },
          ]}
        />
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <Field label="Treatment"><Select value={pkg.treatmentSlug} onChange={(e) => setPkg({ ...pkg, treatmentSlug: e.target.value })} options={[{ value: '', label: 'Choose…' }, ...(treatments.data ?? []).map((t) => ({ value: t.slug, label: t.name }))]} /></Field>
          <Field label="Package name"><Input value={pkg.name} onChange={(e) => setPkg({ ...pkg, name: e.target.value })} /></Field>
          <Field label="Currency"><Select value={pkg.currency} onChange={(e) => setPkg({ ...pkg, currency: e.target.value })} options={['INR', 'THB', 'SGD', 'MYR', 'AED', 'USD']} /></Field>
          <Field label="Stay (days)"><Input type="number" value={pkg.los} onChange={(e) => setPkg({ ...pkg, los: e.target.value })} /></Field>
          <Field label="Price from"><Input type="number" value={pkg.min} onChange={(e) => setPkg({ ...pkg, min: e.target.value })} /></Field>
          <Field label="Price to"><Input type="number" value={pkg.max} onChange={(e) => setPkg({ ...pkg, max: e.target.value })} /></Field>
          <Field label="Inclusions"><Input value={pkg.inclusions} onChange={(e) => setPkg({ ...pkg, inclusions: e.target.value })} /></Field>
          <Field label="Exclusions"><Input value={pkg.exclusions} onChange={(e) => setPkg({ ...pkg, exclusions: e.target.value })} /></Field>
        </div>
        <Button className="mt-3" disabled={!pkg.treatmentSlug || !pkg.name || !pkg.min || !pkg.max} busy={a.busy} onClick={() => a.run(async () => { await api.put('/hospitals/me/packages', { treatmentSlug: pkg.treatmentSlug, name: pkg.name, currency: pkg.currency, lengthOfStayDays: +pkg.los, priceMinMinor: Math.round(+pkg.min * 100), priceMaxMinor: Math.round(+pkg.max * 100), inclusions: csv(pkg.inclusions), exclusions: csv(pkg.exclusions) }); setPkg({ ...pkg, name: '', min: '', max: '' }); h.reload(); }, 'Package saved')}>Add package</Button>
      </Card>
    </>
  );
}
