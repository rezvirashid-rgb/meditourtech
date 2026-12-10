'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Bot, FileDown, Plus, Trash2, Video } from 'lucide-react';
import { AppointmentStatus, SPECIALTIES, nextStates } from '@medtour/shared';
import { AiSummary, ReviewBar, openRxPdf } from '@/components/clinical';
import { IntakeSummary } from '@/components/care';
import { AiNotice, Alert, Badge, Button, Card, Field, Input, Loading, PageHeader, Select, SimulatedBadge, StatusChip, Textarea, fmtDate, fmtDay } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

type RxItem = { drug: string; dose: string; frequency: string; duration: string; instructions: string };
const blankItem = (): RxItem => ({ drug: '', dose: '', frequency: '', duration: '', instructions: '' });

export default function Consult() {
  const { id } = useParams<{ id: string }>();
  const ap = useApi<any>(`/appointments/${id}`);
  const summary = useApi<any>(ap.data ? `/patients/${ap.data.patientId}/summary` : null);
  const a = useAction();
  if (!ap.data) return <Loading />;
  const x = ap.data;
  const moves = nextStates(AppointmentStatus, x.status).filter((s) => s !== 'cancelled');
  return (
    <>
      <PageHeader
        title={x.patient.user.fullName}
        subtitle={`${fmtDate(x.scheduledAt)} · ${x.mode === 'online' ? 'Video' : 'Chamber'} · token ${x.tokenNumber ?? '—'}`}
        actions={
          <>
            <StatusChip status={x.status} />
            {x.mode === 'online' && <Button variant="secondary" onClick={() => alert('Video calls are simulated in this demo.')}><Video className="h-4 w-4" />Start video <SimulatedBadge /></Button>}
            {moves.map((s) => <Button key={s} variant="secondary" busy={a.busy} onClick={() => a.run(async () => { await api.post(`/appointments/${x.id}/status`, { status: s }); ap.reload(); })}>{s.replace(/_/g, ' ')}</Button>)}
            {['booked', 'confirmed'].includes(x.status) && <Button variant="ghost" busy={a.busy} onClick={() => { const reason = prompt('Reason for cancelling (shared with the patient)'); if (reason !== null) a.run(async () => { await api.post(`/appointments/${x.id}/cancel`, { reason: reason || undefined }); ap.reload(); }); }}>Cancel (full refund)</Button>}
          </>
        }
      />
      <Alert tone="error">{a.error ?? summary.error}</Alert>
      {x.reason && <Alert>Reason for visit: {x.reason}</Alert>}
      {x.familyMember && <Alert>Patient: {x.familyMember.fullName} ({x.familyMember.relation} of {x.patient.user.fullName})</Alert>}
      {x.rescheduledFrom && <p className="text-sm text-muted">Rescheduled by the patient from {fmtDate(x.rescheduledFrom)}.</p>}
      <div className="mt-4 grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Notes appt={x} reload={ap.reload} />
          <Prescription appt={x} />
          <Refer patientId={x.patientId} />
        </div>
        <div className="space-y-6">
          <Card title="Pre-visit form"><IntakeSummary appt={x} /></Card>
          <Assistant patientId={x.patientId} appointmentId={x.id} />
          <PatientSummary s={summary.data} />
        </div>
      </div>
    </>
  );
}

function PatientSummary({ s }: { s: any }) {
  const [open, setOpen] = useState<string | null>(null);
  const rec = useApi<any>(open ? `/ai/records/${open}/summary` : null);
  if (!s) return <Card title="Patient history"><Loading /></Card>;
  const p = s.profile;
  return (
    <Card title="Patient history">
      <div className="space-y-2 text-sm">
        <div>{p.gender ?? '—'} · {p.dateOfBirth ? `${new Date().getFullYear() - new Date(p.dateOfBirth).getFullYear()} y` : 'age —'} · blood {p.bloodGroup ?? '—'}</div>
        {p.allergies.length > 0 && <Alert tone="error">Allergies: {p.allergies.map((x: any) => `${x.substance}${x.reaction ? ` (${x.reaction})` : ''}`).join(', ')}</Alert>}
        <div><span className="text-xs text-muted">Conditions</span><div>{p.conditions.map((c: any) => c.name).join(', ') || '—'}</div></div>
        <div><span className="text-xs text-muted">Medications</span><div>{p.medications.filter((m: any) => m.active !== false).map((m: any) => [m.name, m.dosage].filter(Boolean).join(' ')).join(', ') || '—'}</div></div>
      </div>
      <div className="mt-4 text-xs font-medium uppercase text-muted">Reports</div>
      <ul className="mt-1 space-y-1 text-sm">
        {s.records.map((r: any) => (
          <li key={r.id}>
            <button className="text-left text-teal" onClick={() => setOpen(open === r.id ? null : r.id)}>{r.title}</button> <span className="text-xs text-muted">{fmtDay(r.recordDate ?? r.createdAt)}</span> <StatusChip status={r.aiStatus} />
            {open === r.id && <div className="mt-2 rounded-xl border border-line p-3">{rec.data ? <AiSummary data={rec.data} reviewable /> : <Loading />}</div>}
          </li>
        ))}
      </ul>
      {s.prescriptions.length > 0 && (
        <>
          <div className="mt-4 text-xs font-medium uppercase text-muted">Previous prescriptions</div>
          <ul className="mt-1 space-y-1 text-sm">{s.prescriptions.map((r: any) => <li key={r.id}>{r.diagnosis ?? 'Prescription'} · {r.doctor.user.fullName} · {fmtDay(r.createdAt)}</li>)}</ul>
        </>
      )}
    </Card>
  );
}

function Assistant({ patientId, appointmentId }: { patientId: string; appointmentId: string }) {
  const [q, setQ] = useState('');
  const [r, setR] = useState<any>(null);
  const a = useAction();
  return (
    <Card title={<span className="flex items-center gap-2"><Bot className="h-4 w-4 text-teal" />Clinical assistant</span>}>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); a.run(async () => setR(await api.post('/ai/clinical-assistant', { patientId, appointmentId, question: q || undefined }))); }}>
        <Textarea value={q} onChange={(e) => setQ(e.target.value)} placeholder="Optional question, e.g. what follow-up tests should I consider?" className="min-h-16" />
        <Button busy={a.busy}>{q ? 'Ask' : 'Summarise history'}</Button>
      </form>
      <Alert tone="error">{a.error}</Alert>
      {r && (
        <div className="mt-4 space-y-3 text-sm">
          <AiNotice text={r.disclaimer} simulated={r.simulated} />
          <p>{r.output.historySummary}</p>
          {r.output.redFlags.length > 0 && <Alert tone="error">{r.output.redFlags.join('; ')}</Alert>}
          {r.output.differentials.length > 0 && (
            <div><div className="text-xs font-medium uppercase text-muted">Possibilities to consider</div>
              <ul className="mt-1 space-y-1">{r.output.differentials.map((d: any) => <li key={d.condition}><b>{d.condition}</b> <Badge tone={d.likelihood === 'high' ? 'warning' : 'info'}>{d.likelihood}</Badge><div className="text-xs text-muted">{d.rationale}</div></li>)}</ul>
            </div>
          )}
          {r.output.suggestedInvestigations.length > 0 && <div><div className="text-xs font-medium uppercase text-muted">Investigations</div><ul className="mt-1 list-disc pl-5">{r.output.suggestedInvestigations.map((i: any) => <li key={i.test}>{i.test} <span className="text-xs text-muted">({i.reason})</span></li>)}</ul></div>}
          {r.output.internationalOptions.length > 0 && <div><div className="text-xs font-medium uppercase text-muted">If treatment abroad is considered</div><ul className="mt-1 list-disc pl-5">{r.output.internationalOptions.map((i: any) => <li key={i.treatment}>{i.treatment}: {i.whenToConsider}</li>)}</ul></div>}
          {r.output.references.length > 0 && <div className="text-xs text-muted">Sources: {r.output.references.join('; ')}</div>}
          <ReviewBar runId={r.runId} />
        </div>
      )}
    </Card>
  );
}

function Notes({ appt, reload }: { appt: any; reload: () => void }) {
  const [f, setF] = useState({ subjective: '', objective: '', assessment: '', plan: '' });
  const a = useAction();
  return (
    <Card title="Clinical notes (SOAP)">
      {appt.notes?.length > 0 && (
        <div className="mb-4 space-y-2">
          {appt.notes.map((n: any) => (
            <div key={n.id} className="rounded-xl bg-soft p-3 text-sm">
              <div className="mb-1 text-xs text-muted">{fmtDate(n.createdAt)}{n.aiAssisted && ' · AI-assisted'}</div>
              {(['subjective', 'objective', 'assessment', 'plan'] as const).map((k) => n.body?.[k] && <div key={k}><b className="capitalize">{k[0].toUpperCase()}:</b> {n.body[k]}</div>)}
            </div>
          ))}
        </div>
      )}
      <form className="grid gap-3 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api.post(`/appointments/${appt.id}/notes`, f); setF({ subjective: '', objective: '', assessment: '', plan: '' }); reload(); }); }}>
        {(Object.keys(f) as (keyof typeof f)[]).map((k) => <Field key={k} label={k[0].toUpperCase() + k.slice(1)}><Textarea value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="min-h-20" /></Field>)}
        <div><Button variant="secondary" busy={a.busy}>Save note</Button></div>
      </form>
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}

function Prescription({ appt }: { appt: any }) {
  const [items, setItems] = useState<RxItem[]>([blankItem()]);
  const [f, setF] = useState({ diagnosis: '', advice: '', followUpDate: '', investigations: '' });
  const [rx, setRx] = useState<any>(null);
  const a = useAction();
  const save = (sign: boolean) =>
    a.run(async () => {
      setRx(await api.post('/prescriptions', { appointmentId: appt.id, diagnosis: f.diagnosis || undefined, advice: f.advice || undefined, followUpDate: f.followUpDate || undefined, investigations: f.investigations ? f.investigations.split(',').map((s) => s.trim()).filter(Boolean) : [], items: items.filter((i) => i.drug), sign }));
    });
  if (rx?.signedAt) return <Card title="Prescription"><Alert tone="success">Signed and sent to the patient.</Alert><Button className="mt-3" variant="secondary" onClick={() => openRxPdf(rx.id)}><FileDown className="h-4 w-4" />View PDF</Button></Card>;
  return (
    <Card title="Prescription">
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Diagnosis"><Input value={f.diagnosis} onChange={(e) => setF({ ...f, diagnosis: e.target.value })} /></Field>
        <Field label="Investigations (comma separated)"><Input value={f.investigations} onChange={(e) => setF({ ...f, investigations: e.target.value })} /></Field>
        <Field label="Follow-up date"><Input type="date" value={f.followUpDate} onChange={(e) => setF({ ...f, followUpDate: e.target.value })} /></Field>
      </div>
      <div className="mt-4 space-y-2">
        {items.map((it, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 md:grid-cols-6">
            {(Object.keys(it) as (keyof RxItem)[]).map((k) => <Input key={k} placeholder={k} value={it[k]} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} className={k === 'instructions' ? 'md:col-span-1' : ''} />)}
            <button aria-label="Remove line" onClick={() => setItems(items.filter((_, j) => j !== i))} className="justify-self-start"><Trash2 className="h-4 w-4 text-muted" /></button>
          </div>
        ))}
        <Button variant="ghost" onClick={() => setItems([...items, blankItem()])}><Plus className="h-4 w-4" />Add medicine</Button>
      </div>
      <div className="mt-3"><Field label="Advice"><Textarea value={f.advice} onChange={(e) => setF({ ...f, advice: e.target.value })} className="min-h-16" /></Field></div>
      <div className="mt-3 flex gap-2">
        <Button busy={a.busy} onClick={() => save(true)}>Sign & send</Button>
        <Button variant="secondary" busy={a.busy} onClick={() => save(false)}>Save draft</Button>
        {rx && !rx.signedAt && <Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => setRx(await api.post(`/prescriptions/${rx.id}/sign`)))}>Sign saved draft</Button>}
      </div>
      <p className="mt-2 text-xs text-muted">Only you can sign. AI suggestions are never added to a prescription automatically.</p>
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}

function Refer({ patientId }: { patientId: string }) {
  const [f, setF] = useState({ type: 'specialist', toSpecialty: 'Cardiology', reason: '' });
  const a = useAction();
  return (
    <Card title="Refer">
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={[{ value: 'specialist', label: 'Specialist (Bangladesh)' }, { value: 'diagnostic', label: 'Diagnostic' }, { value: 'international', label: 'Treatment abroad' }]} /></Field>
        <Field label="Specialty"><Select value={f.toSpecialty} onChange={(e) => setF({ ...f, toSpecialty: e.target.value })} options={[...SPECIALTIES]} /></Field>
        <Field label="Reason"><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      </div>
      <div className="mt-3 flex gap-2">
        <Button variant="secondary" busy={a.busy} disabled={f.reason.length < 3} onClick={() => a.run(async () => { await api.post('/referrals', { patientId, ...f }); }, 'Referral recorded and the patient has been notified.')}>Create referral</Button>
        {f.type === 'international' && <Link href={`/app/cases/new?patientId=${patientId}`} className="self-center text-sm text-teal">Open a treatment-abroad case →</Link>}
      </div>
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
    </Card>
  );
}
