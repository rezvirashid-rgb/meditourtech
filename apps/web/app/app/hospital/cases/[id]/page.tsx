'use client';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Alert, Button, Card, Empty, Field, Input, Loading, PageHeader, Select, StatusChip, Textarea, fmtDate, fmtDay } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const CURRENCIES = ['INR', 'THB', 'SGD', 'MYR', 'AED', 'USD', 'BDT'];

export default function HospitalCase() {
  const { id } = useParams<{ id: string }>();
  const c = useApi<any>(`/cases/${id}`);
  const a = useAction();
  if (c.error) return <Alert tone="error">{c.error}</Alert>;
  if (!c.data) return <Loading />;
  const x = c.data;
  const q = x.quotation;
  return (
    <>
      <PageHeader title={x.title} subtitle={`${x.reference} · ${x.specialty}`} actions={<StatusChip status={x.status} />} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card title="Patient (de-identified)">
            <div className="text-sm">{x.patient.age ?? '?'} years · {x.patient.gender ?? '—'} · {x.patient.country}</div>
            {x.summary && <p className="mt-3 whitespace-pre-line text-sm">{x.summary}</p>}
          </Card>
          <Card title="Documents">
            {!x.documentsShared ? <Alert tone="warning">The patient has not yet agreed to share documents with hospitals. You can still give an indicative quote.</Alert> : !x.documents.length ? <Empty>No documents attached.</Empty> : (
              <ul className="space-y-2 text-sm">
                {x.documents.map((d: any) => (
                  <li key={d.id} className="flex items-center justify-between">
                    <span>{d.title} <span className="text-xs text-muted">{fmtDay(d.recordDate)}</span></span>
                    <Button variant="ghost" onClick={() => a.run(async () => { const r = await api.raw(`/patients/records/${d.id}/file?inline=1`); window.open(URL.createObjectURL(await r.blob())); })}>View</Button>
                  </li>
                ))}
              </ul>
            )}
            <Alert tone="error">{a.error}</Alert>
          </Card>
          {q?.status === 'accepted' && (
            <Card title="Admission">
              <p className="text-sm text-muted">The patient chose your hospital. Update the case as treatment progresses.</p>
              <div className="mt-3 flex gap-2">
                {['in_treatment', 'discharged'].map((s) => <Button key={s} variant="secondary" busy={a.busy} onClick={() => a.run(async () => { await api.post(`/cases/${x.id}/status`, { to: s }); c.reload(); })}>{s.replace('_', ' ')}</Button>)}
              </div>
            </Card>
          )}
        </div>
        <div className="lg:col-span-2">{q ? <QuoteBuilder q={q} reload={c.reload} /> : <Empty>Your hospital has not been asked to quote on this case.</Empty>}</div>
      </div>
    </>
  );
}

function QuoteBuilder({ q, reload }: { q: any; reload: () => void }) {
  const editable = q.status === 'requested';
  const [items, setItems] = useState<{ description: string; amount: string }[]>(((q.items as any[]) ?? [{ description: 'Treatment package', amountMinor: 0 }]).map((i) => ({ description: i.description, amount: String(i.amountMinor / 100) })));
  const [f, setF] = useState({ currency: q.currency ?? 'INR', lengthOfStayDays: String(q.lengthOfStayDays ?? 7), inclusions: (q.inclusions ?? []).join(', '), exclusions: (q.exclusions ?? []).join(', '), doctorName: q.doctorName ?? '', assessment: q.assessment ?? '', validDays: '30' });
  const a = useAction();
  const total = items.reduce((s, i) => s + (+i.amount || 0), 0);
  const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
  if (!editable)
    return (
      <Card title="Your quotation" actions={<StatusChip status={q.status} />}>
        <div className="text-2xl font-semibold">{money(q.totalMinor, q.currency)}</div>
        <div className="text-sm text-muted">Submitted {fmtDate(q.submittedAt)} · valid until {fmtDay(q.validUntil)}</div>
        <ul className="mt-3 text-sm">{(q.items ?? []).map((i: any, k: number) => <li key={k} className="flex justify-between border-b border-line/60 py-1"><span>{i.description}</span><span>{money(i.amountMinor, q.currency)}</span></li>)}</ul>
        {q.status === 'submitted' && <Button className="mt-4" variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.post(`/quotations/${q.id}/withdraw`); reload(); })}>Withdraw quotation</Button>}
        <Alert tone="error">{a.error}</Alert>
      </Card>
    );
  return (
    <Card title="Build quotation">
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Currency"><Select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} options={CURRENCIES} /></Field>
        <Field label="Length of stay (days)"><Input type="number" value={f.lengthOfStayDays} onChange={(e) => setF({ ...f, lengthOfStayDays: e.target.value })} /></Field>
        <Field label="Lead doctor"><Input value={f.doctorName} onChange={(e) => setF({ ...f, doctorName: e.target.value })} /></Field>
        <Field label="Valid for (days)"><Input type="number" value={f.validDays} onChange={(e) => setF({ ...f, validDays: e.target.value })} /></Field>
      </div>
      <div className="mt-4 space-y-2">
        {items.map((it, i) => (
          <div key={i} className="flex gap-2">
            <Input placeholder="Line item" value={it.description} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
            <Input type="number" placeholder="Amount" className="w-40" value={it.amount} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
            <button aria-label="Remove line" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-muted" /></button>
          </div>
        ))}
        <div className="flex items-center justify-between">
          <Button variant="ghost" onClick={() => setItems([...items, { description: '', amount: '' }])}><Plus className="h-4 w-4" />Add line</Button>
          <div className="font-semibold">Total: {money(Math.round(total * 100), f.currency)}</div>
        </div>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Field label="Included (comma separated)"><Input value={f.inclusions} onChange={(e) => setF({ ...f, inclusions: e.target.value })} placeholder="Surgeon fee, implant, 5 nights room, medicines" /></Field>
        <Field label="Not included"><Input value={f.exclusions} onChange={(e) => setF({ ...f, exclusions: e.target.value })} placeholder="Flights, extra nights" /></Field>
      </div>
      <div className="mt-3"><Field label="Medical assessment"><Textarea value={f.assessment} onChange={(e) => setF({ ...f, assessment: e.target.value })} placeholder="Your doctor’s view on the treatment plan, based on the documents shared" /></Field></div>
      <Button
        className="mt-4"
        busy={a.busy}
        disabled={!items.some((i) => i.description && +i.amount > 0)}
        onClick={() => a.run(async () => {
          await api.post(`/quotations/${q.id}/submit`, { currency: f.currency, items: items.filter((i) => i.description).map((i) => ({ description: i.description, amountMinor: Math.round(+i.amount * 100) })), lengthOfStayDays: +f.lengthOfStayDays, inclusions: csv(f.inclusions), exclusions: csv(f.exclusions), doctorName: f.doctorName || undefined, assessment: f.assessment || undefined, validDays: +f.validDays });
          reload();
        })}
      >Submit quotation</Button>
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}
