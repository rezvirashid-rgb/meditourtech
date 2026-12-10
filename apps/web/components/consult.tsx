'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CalendarPlus, FileDown, FlaskConical, MessageCircle, Plus, Repeat, Save, Sparkles, Trash2 } from 'lucide-react';
import { openRxPdf } from '@/components/clinical';
import { AiNotice, Alert, Badge, Button, Card, Field, Input, Loading, Select, StatusChip, Textarea, fmtDate, fmtDay } from '@/components/ui';
import { ApiError, api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export type RxItem = { drug: string; dose: string; frequency: string; duration: string; instructions: string };
export const blankItem = (): RxItem => ({ drug: '', dose: '', frequency: '', duration: '', instructions: '' });
/** "1 cap 3 times daily for 7 days" → "1 cap 3 times daily" (duration has its own field). */
export const frequencyOnly = (dose?: string) => (dose ?? '').replace(/\s+for\s+\d+\s+\w+$/i, '');
type Drug = { id: string; name: string; drugClass: string; strengths: string[]; commonDoses: string[]; forms: string[] };
type Check = { allergies: { drug: string; allergy: string; matchedOn: string }[]; interactions: { drugA: string; drugB: string; severity: string; note: string; withCurrentMedication: boolean }[]; duplicates: string[]; blocking: boolean; disclaimer: string };

/** Drug name input with generic-name autocomplete from the reference list. */
function DrugInput({ value, onChange, onPick }: { value: string; onChange: (v: string) => void; onPick: (d: Drug, strength?: string) => void }) {
  const [opts, setOpts] = useState<Drug[]>([]);
  const [open, setOpen] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    clearTimeout(t.current);
    const q = value.trim();
    if (q.length < 2 || !open) return setOpts([]);
    t.current = setTimeout(() => api.get<Drug[]>(`/drugs?q=${encodeURIComponent(q)}`).then(setOpts).catch(() => setOpts([])), 200);
  }, [value, open]);
  return (
    <div className="relative md:col-span-2">
      <Input placeholder="Medicine (generic name)" aria-label="Medicine" value={value} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => onChange(e.target.value)} />
      {open && opts.length > 0 && (
        <ul role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-line bg-white p-1 text-sm shadow-lg">
          {opts.flatMap((d) =>
            (d.strengths.length ? d.strengths : ['']).map((s) => (
              <li key={d.id + s}>
                <button type="button" role="option" aria-selected={false} className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-soft" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(d, s); setOpen(false); }}>
                  <span className="font-medium">{d.name}</span> {s} <span className="text-xs text-muted">· {d.drugClass}</span>
                </button>
              </li>
            )),
          )}
        </ul>
      )}
    </div>
  );
}

export function RxWarnings({ check, override, setOverride }: { check: Check | null; override: { on: boolean; reason: string }; setOverride: (o: { on: boolean; reason: string }) => void }) {
  if (!check) return null;
  const none = !check.allergies.length && !check.interactions.length && !check.duplicates.length;
  return (
    <div className="mt-3 space-y-2" aria-live="polite">
      {none ? (
        <p className="text-xs text-muted">No allergy, interaction or duplicate warnings found in the reference list.</p>
      ) : (
        <>
          {check.allergies.map((h) => (
            <Alert key={h.drug + h.allergy} tone="error">
              <b>Allergy warning:</b> {h.drug} may conflict with the recorded allergy to <b>{h.allergy}</b> (matched by {h.matchedOn}).
            </Alert>
          ))}
          {check.interactions.map((i) => (
            <Alert key={i.drugA + i.drugB} tone="warning">
              <b className="capitalize">{i.severity} interaction:</b> {i.drugA} + {i.drugB}{i.withCurrentMedication ? ' (current medication)' : ''}. {i.note}
            </Alert>
          ))}
          {check.duplicates.length > 0 && <Alert tone="warning"><b>Duplicate:</b> {check.duplicates.join(', ')} appears more than once.</Alert>}
          {check.blocking && (
            <div className="rounded-xl border border-error/40 p-3 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={override.on} onChange={(e) => setOverride({ ...override, on: e.target.checked })} />
                I have reviewed the allergy warning and want to prescribe anyway
              </label>
              {override.on && <Input className="mt-2" placeholder="Reason (recorded in the audit log)" aria-label="Override reason" value={override.reason} onChange={(e) => setOverride({ ...override, reason: e.target.value })} />}
            </div>
          )}
        </>
      )}
      <p className="text-xs text-muted">{check.disclaimer}</p>
    </div>
  );
}

/** Prescription editor with autocomplete, templates, repeat-last-Rx and live safety checks. */
export function RxEditor({ appt, onSigned }: { appt: any; onSigned?: () => void }) {
  const signed = (appt.prescriptions ?? []).filter((p: any) => p.signedAt);
  const [writing, setWriting] = useState(!signed.length);
  const [items, setItems] = useState<RxItem[]>([blankItem()]);
  const [f, setF] = useState({ diagnosis: '', advice: '', followUpDate: '', investigations: '' });
  const [rx, setRx] = useState<any>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [override, setOverride] = useState({ on: false, reason: '' });
  const templates = useApi<any[]>('/doctors/me/rx-templates');
  const [tpl, setTpl] = useState('');
  const a = useAction();
  const drugsKey = items.map((i) => i.drug.trim()).filter(Boolean).join('|');

  useEffect(() => {
    if (!drugsKey) return setCheck(null);
    const t = setTimeout(() => {
      api.post<Check>('/prescriptions/check', { patientId: appt.patientId, items: drugsKey.split('|').map((drug) => ({ drug })) }).then(setCheck).catch(() => setCheck(null));
    }, 400);
    return () => clearTimeout(t);
  }, [drugsKey, appt.patientId]);

  const apply = (src: { diagnosis?: string | null; advice?: string | null; items: any[]; investigations?: string[] }) => {
    setItems(src.items.length ? src.items.map((i: any) => ({ ...blankItem(), ...i })) : [blankItem()]);
    setF((x) => ({ ...x, diagnosis: src.diagnosis ?? x.diagnosis, advice: src.advice ?? x.advice, investigations: (src.investigations ?? []).join(', ') }));
  };
  const payload = (sign: boolean) => ({
    appointmentId: appt.id,
    diagnosis: f.diagnosis || undefined,
    advice: f.advice || undefined,
    followUpDate: f.followUpDate || undefined,
    investigations: f.investigations ? f.investigations.split(',').map((s) => s.trim()).filter(Boolean) : [],
    items: items.filter((i) => i.drug.trim()),
    sign,
    allergyOverrideReason: override.on ? override.reason : undefined,
  });
  const save = (sign: boolean) =>
    a.run(async () => {
      try {
        const r = await api.post('/prescriptions', payload(sign));
        setRx(r);
        if (r.signedAt) onSigned?.();
      } catch (e) {
        if (e instanceof ApiError && (e.body as any)?.code === 'RX_ALLERGY_BLOCK') {
          setCheck((e.body as any).check);
          throw new Error('Signing blocked: review the allergy warning below and give an override reason.');
        }
        throw e;
      }
    });

  if (!writing || rx?.signedAt) {
    const list = rx?.signedAt ? [rx, ...signed] : signed;
    return (
      <Card title="Prescription" actions={<Button variant="ghost" onClick={() => { setRx(null); setWriting(true); }}><Plus className="h-4 w-4" />Write another</Button>}>
        {rx?.signedAt && <Alert tone="success">Signed and sent to the patient.</Alert>}
        <ul className="mt-2 space-y-2 text-sm">
          {list.map((p: any) => (
            <li key={p.id} className="flex items-center justify-between rounded-xl bg-soft p-3">
              <span><b>{p.diagnosis ?? 'Prescription'}</b> · {(p.items as any[]).map((i) => i.drug).join(', ')}<span className="block text-xs text-muted">Signed {fmtDate(p.signedAt)}</span></span>
              <Button variant="secondary" onClick={() => openRxPdf(p.id)}><FileDown className="h-4 w-4" />PDF</Button>
            </li>
          ))}
        </ul>
      </Card>
    );
  }
  return (
    <Card
      title="Prescription"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Template" value={tpl} onChange={(e) => setTpl(e.target.value)} options={[{ value: '', label: 'Templates…' }, ...(templates.data ?? []).map((t) => ({ value: t.id, label: t.name }))]} className="w-44" />
          <Button variant="ghost" disabled={!tpl} onClick={() => { const t = templates.data?.find((x) => x.id === tpl); if (t) apply(t); }}>Apply</Button>
          <Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { const last = await api.get<any>(`/prescriptions/last?patientId=${appt.patientId}`); if (!last) throw new Error('No earlier prescription from you for this patient.'); apply(last); })}><Repeat className="h-4 w-4" />Repeat last Rx</Button>
        </div>
      }
    >
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Diagnosis"><Input value={f.diagnosis} onChange={(e) => setF({ ...f, diagnosis: e.target.value })} /></Field>
        <Field label="Investigations (comma separated)"><Input value={f.investigations} onChange={(e) => setF({ ...f, investigations: e.target.value })} /></Field>
        <Field label="Follow-up date"><Input type="date" value={f.followUpDate} onChange={(e) => setF({ ...f, followUpDate: e.target.value })} /></Field>
      </div>
      <div className="mt-4 space-y-2">
        <div className="hidden grid-cols-7 gap-2 text-xs text-muted md:grid"><span className="col-span-2">Medicine</span><span>Dose</span><span>Frequency</span><span>Duration</span><span>Instructions</span></div>
        {items.map((it, i) => {
          const set = (patch: Partial<RxItem>) => setItems((all) => all.map((x, j) => (j === i ? { ...x, ...patch } : x)));
          return (
            <div key={i} className="grid grid-cols-2 gap-2 md:grid-cols-7">
              <DrugInput value={it.drug} onChange={(drug) => set({ drug })} onPick={(d, s) => set({ drug: [d.name, s].filter(Boolean).join(' '), frequency: it.frequency || frequencyOnly(d.commonDoses[0]) })} />
              <Input placeholder="dose" aria-label="Dose" value={it.dose} onChange={(e) => set({ dose: e.target.value })} />
              <Input placeholder="frequency" aria-label="Frequency" value={it.frequency} onChange={(e) => set({ frequency: e.target.value })} />
              <Input placeholder="duration" aria-label="Duration" value={it.duration} onChange={(e) => set({ duration: e.target.value })} />
              <Input placeholder="instructions" aria-label="Instructions" value={it.instructions} onChange={(e) => set({ instructions: e.target.value })} />
              <button type="button" aria-label="Remove line" onClick={() => setItems(items.filter((_, j) => j !== i))} className="justify-self-start"><Trash2 className="h-4 w-4 text-muted" /></button>
            </div>
          );
        })}
        <Button variant="ghost" onClick={() => setItems([...items, blankItem()])}><Plus className="h-4 w-4" />Add medicine</Button>
      </div>
      <RxWarnings check={check} override={override} setOverride={setOverride} />
      <div className="mt-3"><Field label="Advice"><Textarea value={f.advice} onChange={(e) => setF({ ...f, advice: e.target.value })} className="min-h-16" /></Field></div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button busy={a.busy} disabled={!!check?.blocking && (!override.on || override.reason.trim().length < 5)} onClick={() => save(true)}>Sign & send</Button>
        <Button variant="secondary" busy={a.busy} onClick={() => save(false)}>Save draft</Button>
        {rx && !rx.signedAt && <Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => { const r = await api.post(`/prescriptions/${rx.id}/sign`, { allergyOverrideReason: override.on ? override.reason : undefined }); setRx(r); onSigned?.(); })}>Sign saved draft</Button>}
        <Button
          variant="ghost"
          busy={a.busy}
          onClick={() => {
            const name = prompt('Template name');
            if (name) a.run(async () => { await api.post('/doctors/me/rx-templates', { name, diagnosis: f.diagnosis || undefined, advice: f.advice || undefined, items: items.filter((i) => i.drug.trim()), investigations: payload(false).investigations }); templates.reload(); }, 'Template saved.');
          }}
        >
          <Save className="h-4 w-4" />Save as template
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">Only you can sign. AI suggestions are never added to a prescription automatically.</p>
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
    </Card>
  );
}

/** Doctor: draft with AI → edit → approve & send. */
export function VisitSummaryEditor({ appt, onChange }: { appt: any; onChange: () => void }) {
  const vs = appt.visitSummary;
  const [text, setText] = useState<string>(vs?.draft ?? '');
  const [meta, setMeta] = useState<{ simulated?: boolean; disclaimer?: string } | null>(null);
  const a = useAction();
  useEffect(() => setText(vs?.draft ?? ''), [vs?.draft]);
  const approved = vs?.status === 'approved';
  return (
    <Card title={<span className="flex items-center gap-2">Visit summary for the patient {approved ? <StatusChip status="approved" /> : vs ? <StatusChip status="draft" /> : null}</span>}>
      <p className="mb-3 text-sm text-muted">A plain-language summary the patient can keep. AI can draft it from your note and signed prescription; nothing reaches the patient until you approve it.</p>
      {meta?.disclaimer && <AiNotice text={meta.disclaimer} simulated={meta.simulated} />}
      <Textarea aria-label="Visit summary" value={text} onChange={(e) => setText(e.target.value)} className="mt-2 min-h-48 font-[inherit]" placeholder="Draft with AI, or write the summary yourself." />
      <div className="mt-3 flex flex-wrap gap-2">
        {!approved && (
          <Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => { const r = await api.post(`/ai/visit-summary/${appt.id}/draft`); setText(r.draft); setMeta({ simulated: r.simulated, disclaimer: r.disclaimer }); onChange(); })}>
            <Sparkles className="h-4 w-4" />Draft with AI
          </Button>
        )}
        <Button variant="secondary" busy={a.busy} disabled={text.trim().length < 10 || text === (vs?.draft ?? '')} onClick={() => a.run(async () => { await api.put(`/ai/visit-summary/${appt.id}`, { text }); onChange(); }, approved ? 'Updated. The patient sees the new text.' : 'Draft saved.')}>Save</Button>
        {!approved && (
          <Button busy={a.busy} disabled={text.trim().length < 10} onClick={() => a.run(async () => { if (text !== (vs?.draft ?? '')) await api.put(`/ai/visit-summary/${appt.id}`, { text }); await api.post(`/ai/visit-summary/${appt.id}/approve`); onChange(); }, 'Approved and sent to the patient.')}>
            Approve & send
          </Button>
        )}
      </div>
      {approved && <p className="mt-2 text-xs text-muted">Approved {fmtDate(vs.approvedAt)}.</p>}
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
    </Card>
  );
}

/** Doctor: reports from tests they ordered. */
export function OrderedReports({ appointmentId }: { appointmentId: string }) {
  const r = useApi<any[]>(`/appointments/${appointmentId}/ordered-reports`);
  if (!r.data?.length) return null;
  return (
    <Card title={<span className="flex items-center gap-2"><FlaskConical className="h-4 w-4 text-teal" />Tests you ordered</span>}>
      <ul className="space-y-2 text-sm">
        {r.data.map((b) => (
          <li key={b.id} className="flex items-center justify-between">
            <span>{b.test.name}<span className="block text-xs text-muted">{fmtDay(b.scheduledAt)}</span></span>
            <StatusChip status={b.status} />
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">Ready reports appear in the patient history (opened under your care relationship).</p>
    </Card>
  );
}

/** Patient: approved visit summary. */
export function PatientVisitSummary({ vs }: { vs: any }) {
  if (!vs?.body) return null;
  return (
    <Card className="mt-6" title="Your visit summary">
      <div className="whitespace-pre-line text-sm leading-relaxed">{vs.body}</div>
      <p className="mt-3 text-xs text-muted">Reviewed and approved by your doctor {fmtDate(vs.approvedAt)}{vs.aiAssisted ? ' (drafted with AI assistance)' : ''}. If anything is unclear, ask a follow-up question.</p>
    </Card>
  );
}

/** Patient: ask a follow-up question, book a follow-up visit. */
export function FollowUpCard({ appt, followUpDate }: { appt: any; followUpDate?: string | null }) {
  const a = useAction();
  const fu = appt.followUp;
  if (!fu) return null;
  const url = `/doctors/${appt.doctor.slug}?followUpOf=${appt.id}${followUpDate ? `&date=${followUpDate.slice(0, 10)}` : ''}`;
  return (
    <Card className="mt-6" title="After your visit">
      <div className="flex flex-wrap gap-2">
        {fu.threadId ? (
          <Link href={`/app/messages/${fu.threadId}`} className="inline-flex items-center gap-2 rounded-xl bg-teal px-4 py-2 text-sm font-medium text-white"><MessageCircle className="h-4 w-4" />Open follow-up chat</Link>
        ) : (
          fu.open && (
            <Button busy={a.busy} onClick={() => a.run(async () => { const r = await api.post(`/appointments/${appt.id}/thread`); window.location.href = `/app/messages/${r.threadId}`; })}>
              <MessageCircle className="h-4 w-4" />Ask a follow-up question
            </Button>
          )
        )}
        <Link href={url} className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm font-medium text-navy"><CalendarPlus className="h-4 w-4" />Book follow-up visit</Link>
      </div>
      <p className="mt-2 text-xs text-muted">
        {fu.open ? `You can message your doctor about this visit until ${fmtDate(fu.openUntil)}.` : fu.windowDays ? 'The follow-up chat window for this visit has closed. Book a follow-up visit (half fee) if you need more help.' : 'This doctor does not take follow-up messages. Book a follow-up visit (half fee) if you need more help.'}
        {followUpDate ? ` Your doctor suggested a follow-up on ${fmtDay(followUpDate)}.` : ''}
      </p>
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}

/** Patient: book the tests on a prescription, choosing a centre per test. */
export function BookTests({ rxId }: { rxId: string }) {
  const o = useApi<any>(`/prescriptions/${rxId}/test-options`);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [when, setWhen] = useState(() => new Date(Date.now() + 6 * 3600_000 + 86400_000).toISOString().slice(0, 10));
  const [home, setHome] = useState(false);
  const [address, setAddress] = useState('');
  const a = useAction();
  if (!o.data) return <Loading />;
  if (!o.data.items.length) return null;
  const chosen = Object.entries(pick).filter(([, v]) => v);
  return (
    <div className="space-y-3">
      {o.data.items.map((it: any) => (
        <div key={it.investigation} className="rounded-xl border border-line p-3 text-sm">
          <div className="flex items-center justify-between"><b>{it.investigation}</b>{it.booking && <Badge tone="success">Booked · {it.booking.status.replace(/_/g, ' ')}</Badge>}</div>
          {!it.booking && (it.options.length ? (
            <Select aria-label={`Centre for ${it.investigation}`} className="mt-2" value={pick[it.investigation] ?? ''} onChange={(e) => setPick({ ...pick, [it.investigation]: e.target.value })}
              options={[{ value: '', label: 'Choose a centre…' }, ...it.options.map((op: any) => ({ value: op.testId, label: `${op.centre} (${op.city ?? ''}) · ${money(op.priceMinor)} · report in ~${op.turnaroundHours}h${op.homeCollection ? ' · home collection' : ''}` }))]} />
          ) : <p className="mt-1 text-xs text-muted">No partner centre lists this test yet. Ask your doctor or the support team.</p>)}
        </div>
      ))}
      {chosen.length > 0 && (
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Date"><Input type="date" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
          <Field label="Home sample collection"><label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={home} onChange={(e) => setHome(e.target.checked)} />Collect at home</label></Field>
          {home && <Field label="Address"><Input value={address} onChange={(e) => setAddress(e.target.value)} /></Field>}
        </div>
      )}
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      <Button disabled={!chosen.length || (home && !address)} busy={a.busy} onClick={() => a.run(async () => {
        for (const [, testId] of chosen) await api.post('/diagnostics/bookings', { testId, prescriptionId: rxId, scheduledAt: new Date(`${when}T09:00:00+06:00`).toISOString(), homeCollection: home, address: home ? address : undefined });
        setPick({});
        o.reload();
      }, 'Booked. Your doctor will be told when the report is ready. Pay from My tests.')}>
        <FlaskConical className="h-4 w-4" />Book {chosen.length || ''} test{chosen.length === 1 ? '' : 's'}
      </Button>
    </div>
  );
}
