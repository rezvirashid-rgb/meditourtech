import { useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { AiNotice, Alert, Badge, Button, Card, Input, Loading, P, Pills, Row, colors } from '@/components/ui';
import { api, fmtDate, fmtDay, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export type Check = { allergies: { drug: string; allergy: string; matchedOn: string }[]; interactions: { drugA: string; drugB: string; severity: string; note: string; withCurrentMedication: boolean }[]; duplicates: string[]; blocking: boolean; disclaimer: string };
/** "1 cap 3 times daily for 7 days" → "1 cap 3 times daily" (duration has its own field). */
export const frequencyOnly = (dose?: string) => (dose ?? '').replace(/\s+for\s+\d+\s+\w+$/i, '');
type Drug = { id: string; name: string; drugClass: string; strengths: string[]; commonDoses: string[] };

/** Generic-name suggestions shown under a medicine field. */
export function DrugSuggestions({ q, onPick }: { q: string; onPick: (name: string, frequency?: string) => void }) {
  const [opts, setOpts] = useState<Drug[]>([]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2 || /\d/.test(term)) return setOpts([]);
    const t = setTimeout(() => api.get<Drug[]>(`/drugs?q=${encodeURIComponent(term)}`).then((r) => setOpts(r.slice(0, 4))).catch(() => setOpts([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  if (!opts.length) return null;
  return (
    <Row wrap gap={6}>
      {opts.flatMap((d) => (d.strengths.length ? d.strengths.slice(0, 2) : ['']).map((s) => (
        <Pressable key={d.id + s} accessibilityRole="button" onPress={() => onPick([d.name, s].filter(Boolean).join(' '), frequencyOnly(d.commonDoses[0]))} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
          <Text style={{ fontSize: 12, color: colors.navy }}>{d.name} {s}</Text>
        </Pressable>
      )))}
    </Row>
  );
}

export function useRxCheck(patientId: string, drugs: string[]) {
  const [check, setCheck] = useState<Check | null>(null);
  const key = drugs.map((d) => d.trim()).filter(Boolean).join('|');
  useEffect(() => {
    if (!key) return setCheck(null);
    const t = setTimeout(() => api.post<Check>('/prescriptions/check', { patientId, items: key.split('|').map((drug) => ({ drug })) }).then(setCheck).catch(() => setCheck(null)), 400);
    return () => clearTimeout(t);
  }, [key, patientId]);
  return [check, setCheck] as const;
}

export function RxWarnings({ check, override, setOverride }: { check: Check | null; override: { on: boolean; reason: string }; setOverride: (o: { on: boolean; reason: string }) => void }) {
  if (!check) return null;
  const none = !check.allergies.length && !check.interactions.length && !check.duplicates.length;
  return (
    <View style={{ gap: 6 }}>
      {none && <P small muted>No allergy, interaction or duplicate warnings in the reference list.</P>}
      {check.allergies.map((h) => <Alert key={h.drug + h.allergy} tone="error">Allergy warning: {h.drug} may conflict with the recorded allergy to {h.allergy}.</Alert>)}
      {check.interactions.map((i) => <Alert key={i.drugA + i.drugB} tone="warning">{i.severity} interaction: {i.drugA} + {i.drugB}{i.withCurrentMedication ? ' (current medication)' : ''}. {i.note}</Alert>)}
      {check.duplicates.length > 0 && <Alert tone="warning">Duplicate: {check.duplicates.join(', ')}</Alert>}
      {check.blocking && (
        <View style={{ gap: 6 }}>
          <Row><Switch value={override.on} onValueChange={(on) => setOverride({ ...override, on })} accessibilityLabel="Override allergy warning" /><View style={{ flex: 1 }}><P small>I reviewed the allergy warning and want to prescribe anyway</P></View></Row>
          {override.on && <Input placeholder="Reason (recorded in the audit log)" value={override.reason} onChangeText={(reason) => setOverride({ ...override, reason })} />}
        </View>
      )}
      <P small muted>{check.disclaimer}</P>
    </View>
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
    <Card title={approved ? 'Visit summary · approved' : 'Visit summary for the patient'}>
      <P small muted>Nothing reaches the patient until you approve it.</P>
      {meta?.disclaimer && <AiNotice text={meta.disclaimer} simulated={meta.simulated} />}
      <Input value={text} onChangeText={setText} multiline placeholder="Draft with AI, or write it yourself." accessibilityLabel="Visit summary" style={{ minHeight: 160, textAlignVertical: 'top' }} />
      {!approved && <Button variant="secondary" title="Draft with AI" busy={a.busy} onPress={() => a.run(async () => { const r = await api.post(`/ai/visit-summary/${appt.id}/draft`); setText(r.draft); setMeta({ simulated: r.simulated, disclaimer: r.disclaimer }); onChange(); })} />}
      {!approved && <Button title="Approve & send" disabled={text.trim().length < 10} busy={a.busy} onPress={() => a.run(async () => { if (text !== (vs?.draft ?? '')) await api.put(`/ai/visit-summary/${appt.id}`, { text }); await api.post(`/ai/visit-summary/${appt.id}/approve`); onChange(); }, 'Sent to the patient.')} />}
      {approved && <Button variant="secondary" title="Save changes" disabled={text === vs?.draft} busy={a.busy} onPress={() => a.run(async () => { await api.put(`/ai/visit-summary/${appt.id}`, { text }); onChange(); }, 'Updated.')} />}
      <Alert>{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
    </Card>
  );
}

export function PatientVisitSummary({ vs }: { vs: any }) {
  if (!vs?.body) return null;
  return (
    <Card title="Your visit summary">
      <P>{vs.body}</P>
      <P small muted>Approved by your doctor {fmtDate(vs.approvedAt)}{vs.aiAssisted ? ' (drafted with AI assistance)' : ''}.</P>
    </Card>
  );
}

export function FollowUpCard({ appt, followUpDate }: { appt: any; followUpDate?: string | null }) {
  const a = useAction();
  const fu = appt.followUp;
  if (!fu) return null;
  return (
    <Card title="After your visit">
      {fu.threadId ? (
        <Button title="Open follow-up chat" onPress={() => router.push(`/messages/${fu.threadId}`)} />
      ) : fu.open ? (
        <Button title="Ask a follow-up question" busy={a.busy} onPress={() => a.run(async () => { const r = await api.post(`/appointments/${appt.id}/thread`); router.push(`/messages/${r.threadId}`); })} />
      ) : null}
      <Button variant="secondary" title="Book follow-up visit (half fee)" onPress={() => router.push({ pathname: '/doctor/[slug]', params: { slug: appt.doctor.slug, followUpOf: appt.id, ...(followUpDate ? { date: followUpDate.slice(0, 10) } : {}) } })} />
      <P small muted>
        {fu.open ? `You can message your doctor until ${fmtDate(fu.openUntil)}.` : 'The follow-up chat window has closed.'}
        {followUpDate ? ` Suggested follow-up: ${fmtDay(followUpDate)}.` : ''}
      </P>
      <Alert>{a.error}</Alert>
    </Card>
  );
}

/** Patient: book the tests on a prescription. */
export function BookTests({ rxId }: { rxId: string }) {
  const o = useApi<any>(`/prescriptions/${rxId}/test-options`);
  const [pick, setPick] = useState<Record<string, string>>({});
  const a = useAction();
  if (!o.data) return <Loading />;
  const chosen = Object.values(pick).filter(Boolean);
  return (
    <View style={{ gap: 10 }}>
      {o.data.items.map((it: any) => (
        <View key={it.investigation} style={{ gap: 6 }}>
          <Row><View style={{ flex: 1 }}><P bold>{it.investigation}</P></View>{it.booking && <Badge tone="success">Booked</Badge>}</Row>
          {!it.booking && (it.options.length ? (
            <Pills value={pick[it.investigation] ?? ''} onChange={(v) => setPick({ ...pick, [it.investigation]: v })} options={it.options.slice(0, 3).map((op: any) => ({ value: op.testId, label: `${op.centre.split(' ')[0]} · ${money(op.priceMinor)}` }))} />
          ) : <P small muted>No partner centre lists this test yet.</P>)}
        </View>
      ))}
      <Alert>{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      {chosen.length > 0 && <Button title={`Book ${chosen.length} test${chosen.length > 1 ? 's' : ''} for tomorrow`} busy={a.busy} onPress={() => a.run(async () => {
        const when = new Date(Date.now() + 86400_000);
        when.setUTCHours(3, 0, 0, 0);
        for (const testId of chosen) await api.post('/diagnostics/bookings', { testId, prescriptionId: rxId, scheduledAt: when.toISOString() });
        setPick({});
        o.reload();
      }, 'Booked. Your doctor will be told when the report is ready.')} />}
    </View>
  );
}
