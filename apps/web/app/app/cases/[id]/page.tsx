'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Award, Bot, CheckCircle2, MessageSquare, Trophy } from 'lucide-react';
import { ReviewBar } from '@/components/clinical';
import { CompanionsCard } from '@/components/companions-card';
import { JourneyBar, positionOf } from '@/components/journey-bar';
import { PayButton } from '@/components/pay';
import { AiNotice, Alert, Badge, Button, Card, Empty, Loading, PageHeader, Select, StatusChip, Textarea, Timeline, fmtDate, fmtDay } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';
import { countryName } from '@/lib/types';

type Access = 'owner' | 'staff' | 'manager' | 'agency' | 'referrer' | 'hospital';

export default function CaseDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { me } = useSession();
  const c = useApi<any>(`/cases/${id}`);
  const a = useAction();
  const [note, setNote] = useState('');

  useEffect(() => {
    if (c.data?.access === 'hospital') router.replace(`/app/hospital/cases/${id}`);
  }, [c.data, id, router]);

  if (c.error) return <Alert tone="error">{c.error}</Alert>;
  if (!c.data || c.data.access === 'hospital') return <Loading />;
  const x = c.data;
  const access = x.access as Access;
  const isOwner = access === 'owner';
  const manages = ['staff', 'manager', 'agency'].includes(access);
  const ownerMoves = ['submitted', 'cancelled'];
  const moves: string[] = (x.nextStates ?? []).filter((s: string) => (isOwner ? ownerMoves.includes(s) : access === 'referrer' ? s === 'submitted' : s !== 'hospital_selected'));

  return (
    <>
      <PageHeader
        title={x.title}
        subtitle={`${x.reference} · ${x.specialty} · opened ${fmtDay(x.createdAt)}`}
        actions={
          <>
            <StatusChip status={x.status} />
            <Button variant="secondary" onClick={() => a.run(async () => { const t = await api.post<{ id: string }>(`/cases/${x.id}/thread`); router.push(`/app/messages/${t.id}`); })}><MessageSquare className="h-4 w-4" />Case chat</Button>
          </>
        }
      />
      <Alert tone="error">{a.error}</Alert>
      {isOwner && (() => { const p = positionOf(x.status, x.events); return <Card className="mb-6"><JourneyBar index={p.index} paused={p.paused} /></Card>; })()}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Overview">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted">Patient</dt><dd>{x.patient.fullName}{x.patient.age != null && `, ${x.patient.age}`}{x.patient.gender && ` · ${x.patient.gender}`}{x.patient.phone && <div className="text-xs text-muted">{x.patient.phone}</div>}</dd></div>
              <div><dt className="text-xs text-muted">Preferred countries</dt><dd>{x.preferredCountries.map(countryName).join(', ') || 'Any'}</dd></div>
              <div><dt className="text-xs text-muted">Budget</dt><dd>{x.budgetMaxMinor ? `Up to ${money(x.budgetMaxMinor, x.budgetCurrency)}` : 'Not set'}</dd></div>
              <div><dt className="text-xs text-muted">Priority</dt><dd><StatusChip status={x.priority} /></dd></div>
            </dl>
            {x.summary && <p className="mt-4 whitespace-pre-line text-sm">{x.summary}</p>}
            {moves.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                {moves.map((s) => (
                  <Button key={s} variant={s === 'cancelled' ? 'ghost' : 'secondary'} busy={a.busy} onClick={() => a.run(async () => { c.setData(await api.post(`/cases/${x.id}/status`, { to: s })); })}>
                    {s === 'submitted' ? 'Submit to care team' : `Move to ${s.replace(/_/g, ' ')}`}
                  </Button>
                ))}
              </div>
            )}
          </Card>

          <Documents c={x} isOwner={isOwner} reload={c.reload} />
          {manages && <Coordinator c={x} reload={c.reload} canDecide={!!me?.permissions.some((p) => ['ai.approvals.review', 'cases.manage.all'].includes(p))} />}
          {(x.quotations?.length ?? 0) > 0 && <Quotes c={x} isOwner={isOwner} reload={c.reload} />}
          {x.booking && <Booking c={x} isOwner={isOwner} canEdit={isOwner || manages} reload={c.reload} />}
        </div>

        <div className="space-y-6">
          {isOwner && <ShareConsent c={x} reload={c.reload} />}
          {isOwner && <CompanionsCard caseId={x.id} />}
          <Card title="Timeline">
            <Timeline items={[...x.events].reverse()} />
            <form className="mt-4 space-y-2" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api.post(`/cases/${x.id}/notes`, { message: note }); setNote(''); c.reload(); }); }}>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note to the case timeline" className="min-h-16" />
              <Button variant="secondary" disabled={!note} busy={a.busy}>Add note</Button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}

function ShareConsent({ c, reload }: { c: any; reload: () => void }) {
  const a = useAction();
  const on = !!c.shareConsentAt;
  return (
    <Card title="Sharing with hospitals">
      <p className="text-sm text-muted">{on ? `Hospitals asked to quote can see your attached documents (since ${fmtDate(c.shareConsentAt)}).` : 'Hospitals only see a de-identified summary. Without your documents, quotations may be less accurate.'}</p>
      <Button className="mt-3" variant={on ? 'secondary' : 'primary'} busy={a.busy} onClick={() => a.run(async () => { await api.post(`/cases/${c.id}/share-consent`, { share: !on }); reload(); })}>{on ? 'Stop sharing documents' : 'Allow hospitals to see my documents'}</Button>
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}

function Documents({ c, isOwner, reload }: { c: any; isOwner: boolean; reload: () => void }) {
  const recs = useApi<any[]>(isOwner ? '/patients/me/records' : null);
  const [rid, setRid] = useState('');
  const a = useAction();
  const attached = new Set(c.documents.map((d: any) => d.id));
  const available = (recs.data ?? []).filter((r) => !attached.has(r.id));
  return (
    <Card title="Medical documents">
      {!c.documents.length ? <Empty>No documents attached yet.</Empty> : (
        <ul className="divide-y divide-line text-sm">
          {c.documents.map((d: any) => (
            <li key={d.id} className="flex items-center justify-between py-2">
              {isOwner ? <Link className="text-teal" href={`/app/patient/records/${d.id}`}>{d.title}</Link> : <span>{d.title}</span>}
              <span className="flex items-center gap-2 text-xs text-muted">{d.type.replace(/_/g, ' ')} · {fmtDay(d.recordDate)} <StatusChip status={d.aiStatus} /></span>
            </li>
          ))}
        </ul>
      )}
      {isOwner && available.length > 0 && (
        <div className="mt-3 flex gap-2">
          <Select value={rid} onChange={(e) => setRid(e.target.value)} options={[{ value: '', label: 'Attach a record from your vault…' }, ...available.map((r) => ({ value: r.id, label: r.title }))]} />
          <Button variant="secondary" disabled={!rid} busy={a.busy} onClick={() => a.run(async () => { await api.post(`/cases/${c.id}/documents`, { recordId: rid }); setRid(''); reload(); })}>Attach</Button>
        </div>
      )}
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}

function Coordinator({ c, reload, canDecide }: { c: any; reload: () => void; canDecide: boolean }) {
  const a = useAction();
  const [run, setRun] = useState<any>(null);
  const approvals = useApi<any[]>(canDecide ? '/ai/approvals' : null, [run]);
  const hospitals = useApi<any[]>(`/hospitals?specialty=${encodeURIComponent(c.specialty)}`);
  const [pick, setPick] = useState<string[]>([]);
  const ranked: any[] = run?.ranked ?? c.aiMatchJson?.ranked ?? [];
  const mine = (approvals.data ?? []).filter((p) => p.input?.caseId === c.id);
  const asked = new Set(c.quotations.map((q: any) => q.hospital.id));
  return (
    <Card title={<span className="flex items-center gap-2"><Bot className="h-4 w-4 text-teal" />Case coordination</span>} actions={<Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => { setRun(await api.post(`/cases/${c.id}/coordinate`)); reload(); })}>Run Case Coordinator</Button>}>
      {run && <div className="mb-3"><AiNotice text={`${run.final ?? ''} Any message to hospitals waits for human approval.`} simulated={run.simulated} /></div>}
      {ranked.length > 0 && (
        <div className="mb-4 space-y-2">
          <div className="text-xs font-medium uppercase text-muted">Hospital match (rules-based score)</div>
          {ranked.slice(0, 6).map((h) => (
            <div key={h.hospitalId} className="flex items-start justify-between gap-3 rounded-xl bg-soft p-3 text-sm">
              <div><b>{h.name}</b> · {countryName(h.country)}<div className="text-xs text-muted">{h.reasons.join(' · ')}</div></div>
              <div className="text-right"><div className="font-semibold text-teal">{h.score}</div>{h.fromPriceBdtMinor && <div className="text-xs text-muted">from {money(h.fromPriceBdtMinor)}</div>}</div>
            </div>
          ))}
        </div>
      )}
      {mine.length > 0 && (
        <div className="mb-4 space-y-2">
          <div className="text-xs font-medium uppercase text-muted">Waiting for your approval</div>
          {mine.map((p) => (
            <div key={p.id} className="rounded-xl border border-warning/40 bg-warning/5 p-3 text-sm">
              <div>{p.summary}</div>
              <div className="mt-2 flex gap-2">
                <Button busy={a.busy} onClick={() => a.run(async () => { await api.post(`/ai/approvals/${p.id}/decide`, { decision: 'approved' }); approvals.reload(); reload(); })}>Approve & send</Button>
                <Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.post(`/ai/approvals/${p.id}/decide`, { decision: 'rejected' }); approvals.reload(); })}>Reject</Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="text-xs font-medium uppercase text-muted">Request quotations manually</div>
      <div className="mt-2 grid gap-1 sm:grid-cols-2">
        {(hospitals.data ?? []).map((h) => (
          <label key={h.id} className={`flex items-center gap-2 text-sm ${asked.has(h.id) ? 'opacity-50' : ''}`}>
            <input type="checkbox" disabled={asked.has(h.id)} checked={pick.includes(h.id)} onChange={() => setPick(pick.includes(h.id) ? pick.filter((p) => p !== h.id) : [...pick, h.id])} />
            {h.org.name} <span className="text-xs text-muted">{countryName(h.country)}</span>
          </label>
        ))}
      </div>
      <Button className="mt-3" disabled={!pick.length} busy={a.busy} onClick={() => a.run(async () => { await api.post(`/cases/${c.id}/quotations`, { hospitalIds: pick }); setPick([]); reload(); })}>Request {pick.length || ''} quotation{pick.length === 1 ? '' : 's'}</Button>
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}

function Quotes({ c, isOwner, reload }: { c: any; isOwner: boolean; reload: () => void }) {
  const cmp = useApi<any>(`/cases/${c.id}/quotations/compare`, [c.quotations.length, c.status]);
  const a = useAction();
  const pending = c.quotations.filter((q: any) => q.status === 'requested');
  const canSelect = isOwner && ['quotes_received', 'patient_deciding'].includes(c.status);
  return (
    <Card title="Quotations">
      {pending.length > 0 && <p className="mb-3 text-sm text-muted">Waiting for: {pending.map((q: any) => q.hospital.org.name).join(', ')}</p>}
      {!cmp.data ? <Loading /> : !cmp.data.matrix.length ? <Empty>No quotations received yet.</Empty> : (
        <>
          {cmp.data.analysis && (
            <div className="mb-4 space-y-2">
              <AiNotice text={cmp.data.analysis.narrative} simulated={cmp.data.analysis.simulated} />
              {cmp.data.analysis.keyDifferences.length > 0 && <ul className="list-disc pl-5 text-sm">{cmp.data.analysis.keyDifferences.map((k: string) => <li key={k}>{k}</li>)}</ul>}
              {cmp.data.analysis.questionsToAsk.length > 0 && <div className="text-sm"><b>Questions to ask:</b> {cmp.data.analysis.questionsToAsk.join(' ')}</div>}
              {!isOwner && <ReviewBar runId={cmp.data.analysis.runId} />}
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {cmp.data.matrix.map((q: any) => (
              <div key={q.quotationId} className={`flex flex-col rounded-2xl border p-4 ${c.selectedQuotationId === q.quotationId ? 'border-success bg-success/5' : 'border-line'}`}>
                <div className="flex items-start justify-between">
                  <div><div className="font-semibold text-navy">{q.hospital.name}</div><div className="text-xs text-muted">{q.hospital.city}, {countryName(q.hospital.country)}</div></div>
                  {q.lowestPrice && <Badge tone="success"><Trophy className="h-3 w-3" />Lowest</Badge>}
                </div>
                <div className="mt-1 flex gap-1">{q.hospital.accreditations.map((x: string) => <Badge key={x}><Award className="h-3 w-3" />{x}</Badge>)}</div>
                <div className="mt-3 text-xl font-semibold">{money(q.totalMinor, q.currency)}</div>
                <div className="text-xs text-muted">≈ {money(q.indicativeBdtMinor)}{q.vsLowestPct > 0 && ` · +${q.vsLowestPct}%`} · {q.lengthOfStayDays ?? '?'} days</div>
                {q.doctorName && <div className="mt-2 text-sm">Lead doctor: {q.doctorName}</div>}
                {q.assessment && <p className="mt-1 text-xs text-muted">{q.assessment}</p>}
                <ul className="mt-2 space-y-0.5 text-xs">{cmp.data.allInclusions.map((inc: string) => <li key={inc} className={q.inclusions.includes(inc) ? '' : 'text-muted line-through'}>{q.inclusions.includes(inc) && <CheckCircle2 className="mr-1 inline h-3 w-3 text-success" />}{inc}</li>)}</ul>
                <div className="mt-2 text-xs text-muted">Valid until {fmtDay(q.validUntil)}{q.expired && ' (expired)'}</div>
                {canSelect && !q.expired && <Button className="mt-auto" busy={a.busy} onClick={() => confirm(`Choose ${q.hospital.name}? You can still discuss with your doctor before paying.`) && a.run(async () => { await api.post(`/cases/${c.id}/quotations/${q.quotationId}/select`); reload(); })}>Choose this hospital</Button>}
                {c.selectedQuotationId === q.quotationId && <div className="mt-3 text-sm font-medium text-success">Selected</div>}
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">{cmp.data.fxNote}</p>
        </>
      )}
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}

function Booking({ c, isOwner, canEdit, reload }: { c: any; isOwner: boolean; canEdit: boolean; reload: () => void }) {
  const b = c.booking;
  const a = useAction();
  return (
    <Card title="Treatment booking & travel" actions={<StatusChip status={b.status} />}>
      <div className="text-sm">Total quoted: <b>{money(b.totalMinor, b.currency)}</b>. A 20% deposit confirms your admission; the hospital invoices the balance.</div>
      {isOwner && (
        <div className="mt-3 flex gap-2">
          {b.status === 'pending_payment' && <PayButton purpose="treatment_deposit" purposeId={b.id} label="Pay 20% deposit" onPaid={reload} />}
          {b.status === 'confirmed' && <PayButton purpose="treatment_balance" purposeId={b.id} label="Pay balance" onPaid={reload} />}
        </div>
      )}
      <div className="mt-4 space-y-2">
        {b.travelItems.map((t: any) => (
          <div key={t.id} className="flex items-center justify-between gap-3 rounded-xl bg-soft p-3 text-sm">
            <div><div className="font-medium capitalize">{t.type.replace(/_/g, ' ')}</div>{t.details && <div className="text-xs text-muted">{t.details}</div>}</div>
            {canEdit ? (
              <Select className="w-36" value={t.status} onChange={(e) => a.run(async () => { await api.patch(`/cases/${c.id}/travel/${t.id}`, { status: e.target.value }); reload(); })} options={[{ value: 'todo', label: 'To do' }, { value: 'in_progress', label: 'In progress' }, { value: 'done', label: 'Done' }]} />
            ) : <StatusChip status={t.status} />}
          </div>
        ))}
      </div>
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}
