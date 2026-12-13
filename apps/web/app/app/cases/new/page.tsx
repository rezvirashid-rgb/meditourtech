'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { DESTINATIONS, SPECIALTIES } from '@medtour/shared';
import { Alert, Button, Card, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';

function NewCase() {
  const sp = useSearchParams();
  const router = useRouter();
  const { me } = useSession();
  const isPatient = me?.portal === 'patient';
  const treatments = useApi<{ id: string; slug: string; name: string; specialty: string }[]>('/treatments');
  const records = useApi<any[]>(isPatient ? '/patients/me/records' : null);
  const [f, setF] = useState({ patientId: sp.get('patientId') ?? '', title: sp.get('title')?.slice(0, 160) ?? '', specialty: 'Cardiology', treatmentId: sp.get('treatment') ?? '', summary: '', countries: DESTINATIONS.some((d) => d.code === sp.get('country')) ? [sp.get('country')!] : ([] as string[]), budget: '', recordIds: [] as string[], share: false });
  const a = useAction();
  const askedFor = sp.get('treatmentSlug');
  useEffect(() => {
    const t = askedFor && treatments.data?.find((x) => x.slug === askedFor);
    if (t) setF((x) => ({ ...x, treatmentId: t.id, specialty: t.specialty }));
  }, [treatments.data, askedFor]);
  useEffect(() => {
    const t = treatments.data?.find((x) => x.id === f.treatmentId);
    if (t && !f.title) setF((x) => ({ ...x, title: t.name, specialty: t.specialty }));
  }, [treatments.data, f.treatmentId, f.title]);
  const toggle = (k: 'countries' | 'recordIds', v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });

  const submit = (submitNow: boolean) =>
    a.run(async () => {
      const c = await api.post<{ id: string }>('/cases', {
        patientId: isPatient ? undefined : f.patientId,
        title: f.title,
        specialty: f.specialty,
        treatmentId: f.treatmentId || undefined,
        summary: f.summary || undefined,
        preferredCountries: f.countries,
        budgetMaxMinor: f.budget ? Math.round(+f.budget * 100) : undefined,
        recordIds: f.recordIds,
        shareWithHospitals: isPatient ? f.share : undefined,
        submit: submitNow,
      });
      router.push(`/app/cases/${c.id}`);
    });

  return (
    <>
      <PageHeader title="New treatment-abroad case" subtitle="Tell us what treatment is being considered. A doctor’s recommendation always comes first: this case collects options, it does not decide for you." />
      <Card>
        <div className="grid gap-4 md:grid-cols-2">
          {!isPatient && <Field label="Patient ID" hint="From the patient’s appointment or lead. The patient must have authorised you to act for them."><Input required value={f.patientId} onChange={(e) => setF({ ...f, patientId: e.target.value })} /></Field>}
          <Field label="Treatment (optional)"><Select value={f.treatmentId} onChange={(e) => { const t = treatments.data?.find((x) => x.id === e.target.value); setF({ ...f, treatmentId: e.target.value, title: t?.name ?? f.title, specialty: t?.specialty ?? f.specialty }); }} options={[{ value: '', label: 'Not sure yet' }, ...(treatments.data ?? []).map((t) => ({ value: t.id, label: `${t.name} (${t.specialty})` }))]} /></Field>
          <Field label="Case title"><Input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Knee replacement, right knee" /></Field>
          <Field label="Specialty"><Select value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })} options={[...new Set<string>([...SPECIALTIES, f.specialty])]} /></Field>
          <Field label="Budget up to (BDT, optional)"><Input type="number" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} /></Field>
          <div className="md:col-span-2"><Field label="Medical background"><Textarea value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} placeholder="Diagnosis so far, what your doctor recommended, current medicines…" /></Field></div>
          <div className="md:col-span-2">
            <div className="mb-1 text-sm font-medium">Preferred countries</div>
            <div className="flex flex-wrap gap-2">{DESTINATIONS.filter((d) => d.code !== 'BD').map((d) => <button type="button" key={d.code} onClick={() => toggle('countries', d.code)} className={`rounded-full px-3 py-1 text-sm ring-1 ${f.countries.includes(d.code) ? 'bg-teal text-white ring-teal' : 'ring-line'}`}>{d.name}</button>)}</div>
          </div>
          {isPatient && (
            <div className="md:col-span-2">
              <div className="mb-1 text-sm font-medium">Attach records</div>
              <div className="grid gap-1 md:grid-cols-2">{(records.data ?? []).map((r) => <label key={r.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.recordIds.includes(r.id)} onChange={() => toggle('recordIds', r.id)} />{r.title}</label>)}</div>
              <label className="mt-3 flex items-start gap-2 rounded-xl bg-turquoise-100 p-3 text-sm"><input type="checkbox" className="mt-1" checked={f.share} onChange={(e) => setF({ ...f, share: e.target.checked })} />I agree that the attached records may be shared with the hospitals asked to quote on this case, including hospitals outside Bangladesh. I can withdraw this at any time.</label>
            </div>
          )}
        </div>
        <div className="mt-4"><Alert tone="error">{a.error}</Alert></div>
        <div className="mt-4 flex gap-2">
          <Button busy={a.busy} onClick={() => submit(true)} disabled={!f.title}>Submit to care team</Button>
          <Button variant="secondary" busy={a.busy} onClick={() => submit(false)} disabled={!f.title}>Save draft</Button>
        </div>
      </Card>
    </>
  );
}

export default function NewCasePage() {
  return <Suspense><NewCase /></Suspense>;
}
