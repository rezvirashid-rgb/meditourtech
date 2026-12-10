import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { AppointmentStatus, nextStates } from '@medtour/shared';
import { AiSummary, ReviewBar, type RecordSummary } from '@/components/clinical';
import { NEXT_LABEL } from '@/components/doctor';
import { IntakeSummary } from '@/components/care';
import { DrugSuggestions, RxWarnings, VisitSummaryEditor, useRxCheck } from '@/components/consult';
import { AiNotice, Alert, Badge, Button, Card, Divider, H1, Input, Loading, P, Row, Screen, SectionLabel, SimulatedBadge, StatusChip, colors } from '@/components/ui';
import { ApiError, api, fmtDate, fmtDay, notify } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Consult() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ap = useApi<any>(`/appointments/${id}`);
  const summary = useApi<any>(ap.data ? `/patients/${ap.data.patientId}/summary` : null);
  const a = useAction();
  if (!ap.data) return ap.error ? <Screen><Alert>{ap.error}</Alert></Screen> : <Loading />;
  const x = ap.data;
  const moves = nextStates(AppointmentStatus, x.status).filter((s) => s !== 'cancelled');

  return (
    <Screen onRefresh={() => { ap.reload(); summary.reload(); }} refreshing={ap.loading}>
      <Stack.Screen options={{ title: x.patient.user.fullName }} />
      <Card>
        <Row><View style={{ flex: 1 }}><H1>{x.patient.user.fullName}</H1></View><StatusChip status={x.status} /></Row>
        <P muted>{fmtDate(x.scheduledAt)} · {x.mode === 'online' ? 'Video' : 'Chamber'} · token {x.tokenNumber ?? '—'}</P>
        {x.reason && <P small>Reason: {x.reason}</P>}
        {x.familyMember && <P small>Patient: {x.familyMember.fullName} ({x.familyMember.relation} of {x.patient.user.fullName})</P>}
        <Row wrap>
          {moves.map((s) => <Button key={s} small variant="secondary" title={NEXT_LABEL[s] ?? s} busy={a.busy} onPress={() => a.run(async () => { await api.post(`/appointments/${x.id}/status`, { status: s }); ap.reload(); })} />)}
          {x.mode === 'online' && <Button small variant="secondary" title="Start video" onPress={() => notify('Video consultation', 'Video calls are simulated in this demo.')} />}
        </Row>
        {x.mode === 'online' && <SimulatedBadge text="SIMULATED VIDEO" />}
        <Alert>{a.error ?? summary.error}</Alert>
      </Card>
      <Card title="Pre-visit form"><IntakeSummary appt={x} /></Card>
      <History s={summary.data} />
      <Assistant patientId={x.patientId} appointmentId={x.id} />
      <Notes appt={x} reload={ap.reload} />
      <Prescription appt={x} reload={ap.reload} />
      {['in_consultation', 'completed'].includes(x.status) && <VisitSummaryEditor appt={x} onChange={ap.reload} />}
    </Screen>
  );
}

function History({ s }: { s: any }) {
  const [open, setOpen] = useState<string | null>(null);
  const rec = useApi<RecordSummary>(open ? `/ai/records/${open}/summary` : null);
  if (!s) return <Card title="Patient history"><Loading /></Card>;
  const p = s.profile;
  return (
    <Card title="Patient history">
      <P small>{p.gender ?? '—'} · {p.dateOfBirth ? `${new Date().getFullYear() - new Date(p.dateOfBirth).getFullYear()} y` : 'age —'} · blood {p.bloodGroup ?? '—'}</P>
      {p.allergies.length > 0 && <Alert>Allergies: {p.allergies.map((x: any) => `${x.substance}${x.reaction ? ` (${x.reaction})` : ''}`).join(', ')}</Alert>}
      <SectionLabel>Conditions</SectionLabel>
      <P small>{p.conditions.map((c: any) => c.name).join(', ') || '—'}</P>
      <SectionLabel>Medications</SectionLabel>
      <P small>{p.medications.filter((m: any) => m.active !== false).map((m: any) => [m.name, m.dosage].filter(Boolean).join(' ')).join(', ') || '—'}</P>
      <SectionLabel>Reports (tap to review the AI summary)</SectionLabel>
      {s.records.map((r: any) => (
        <View key={r.id} style={{ gap: 6 }}>
          <Pressable onPress={() => setOpen(open === r.id ? null : r.id)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 4 }}>
            <Text style={{ flex: 1, color: colors.teal }}>{r.title} <Text style={{ color: colors.muted, fontSize: 12 }}>{fmtDay(r.recordDate ?? r.createdAt)}</Text></Text>
            <StatusChip status={r.aiStatus} />
          </Pressable>
          {open === r.id && <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10 }}>{rec.data ? <AiSummary data={rec.data} reviewable /> : <Loading />}</View>}
        </View>
      ))}
      {s.prescriptions.length > 0 && (
        <>
          <SectionLabel>Previous prescriptions</SectionLabel>
          {s.prescriptions.slice(0, 5).map((r: any) => <P key={r.id} small>{r.diagnosis ?? 'Prescription'} · {r.doctor.user.fullName} · {fmtDay(r.createdAt)}</P>)}
        </>
      )}
    </Card>
  );
}

/** Clinical Assistant: suggestions for the treating doctor to review. Nothing here is applied automatically. */
function Assistant({ patientId, appointmentId }: { patientId: string; appointmentId: string }) {
  const [q, setQ] = useState('');
  const [r, setR] = useState<any>(null);
  const a = useAction();
  return (
    <Card title="Clinical assistant">
      <Input value={q} onChangeText={setQ} multiline placeholder="Optional question, e.g. what follow-up tests should I consider?" />
      <Button title={q ? 'Ask' : 'Summarise history'} busy={a.busy} onPress={() => a.run(async () => setR(await api.post('/ai/clinical-assistant', { patientId, appointmentId, question: q || undefined })))} />
      <Alert>{a.error}</Alert>
      {r && (
        <View style={{ gap: 8 }}>
          <AiNotice text={r.disclaimer} simulated={r.simulated} />
          <P small>{r.output.historySummary}</P>
          {r.output.redFlags.length > 0 && <Alert>{r.output.redFlags.join('; ')}</Alert>}
          {r.output.differentials.length > 0 && <SectionLabel>Possibilities to consider</SectionLabel>}
          {r.output.differentials.map((d: any) => (
            <View key={d.condition} style={{ gap: 2 }}>
              <Row><Text style={{ fontWeight: '600', color: colors.charcoal, flexShrink: 1 }}>{d.condition}</Text><Badge tone={d.likelihood === 'high' ? 'warning' : 'info'}>{d.likelihood}</Badge></Row>
              <P small muted>{d.rationale}</P>
            </View>
          ))}
          {r.output.suggestedInvestigations.length > 0 && <SectionLabel>Investigations</SectionLabel>}
          {r.output.suggestedInvestigations.map((i: any, k: number) => <P key={k} small>• {i.test} <Text style={{ color: colors.muted }}>({i.reason})</Text></P>)}
          {r.output.internationalOptions.length > 0 && <SectionLabel>If treatment abroad is considered</SectionLabel>}
          {r.output.internationalOptions.map((i: any) => <P key={i.treatment} small>• {i.treatment}: {i.whenToConsider}</P>)}
          {r.output.references.length > 0 && <P small muted>Sources: {r.output.references.join('; ')}</P>}
          <ReviewBar runId={r.runId} />
        </View>
      )}
    </Card>
  );
}

function Notes({ appt, reload }: { appt: any; reload: () => void }) {
  const empty = { subjective: '', objective: '', assessment: '', plan: '' };
  const [f, setF] = useState(empty);
  const a = useAction();
  return (
    <Card title="Clinical notes (SOAP)">
      {appt.notes?.map((n: any) => (
        <View key={n.id} style={{ backgroundColor: colors.bgSoft, borderRadius: 12, padding: 10, gap: 2 }}>
          <P small muted>{fmtDate(n.createdAt)}{n.aiAssisted ? ' · AI-assisted' : ''}</P>
          {(['subjective', 'objective', 'assessment', 'plan'] as const).map((k) => n.body?.[k] ? <P key={k} small><Text style={{ fontWeight: '700' }}>{k[0].toUpperCase()}: </Text>{n.body[k]}</P> : null)}
        </View>
      ))}
      {(['subjective', 'objective', 'assessment', 'plan'] as const).map((k) => <Input key={k} label={k[0].toUpperCase() + k.slice(1)} value={f[k]} onChangeText={(v) => setF({ ...f, [k]: v })} multiline />)}
      <Button variant="secondary" title="Save note" disabled={!Object.values(f).some(Boolean)} busy={a.busy} onPress={() => a.run(async () => { await api.post(`/appointments/${appt.id}/notes`, f); setF(empty); reload(); })} />
      <Alert>{a.error}</Alert>
    </Card>
  );
}

type Item = { drug: string; dose: string; frequency: string; duration: string; instructions: string };
const blank: Item = { drug: '', dose: '', frequency: '', duration: '', instructions: '' };

/** The doctor writes and signs every prescription. AI never drafts or signs one. */
function Prescription({ appt, reload }: { appt: any; reload: () => void }) {
  const existing = appt.prescriptions?.find((p: any) => p.signedAt);
  const [rx, setRx] = useState<any>(existing ?? null);
  const [diagnosis, setDiagnosis] = useState('');
  const [advice, setAdvice] = useState('');
  const [investigations, setInvestigations] = useState('');
  const [items, setItems] = useState<Item[]>([{ ...blank }]);
  const [override, setOverride] = useState({ on: false, reason: '' });
  const [check, setCheck] = useRxCheck(appt.patientId, items.map((i) => i.drug));
  const templates = useApi<any[]>('/doctors/me/rx-templates');
  const a = useAction();
  const set = (i: number, patch: Partial<Item>) => setItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const apply = (src: any) => {
    setItems(src.items?.length ? src.items.map((i: any) => ({ ...blank, ...i })) : [{ ...blank }]);
    if (src.diagnosis) setDiagnosis(src.diagnosis);
    if (src.advice) setAdvice(src.advice);
    setInvestigations((src.investigations ?? []).join(', '));
  };

  if (rx?.signedAt) return <Card title="Prescription"><Alert tone="success">Signed and sent to the patient.</Alert></Card>;
  if (appt.status !== 'in_consultation' && appt.status !== 'completed') return <Card title="Prescription"><P small muted>Start the consultation to write a prescription.</P></Card>;

  const overrideReason = override.on ? override.reason : undefined;
  const save = (sign: boolean) =>
    a.run(async () => {
      try {
        // A saved draft is signed in place rather than creating a second prescription.
        if (sign && rx && !rx.signedAt) {
          setRx(await api.post(`/prescriptions/${rx.id}/sign`, { allergyOverrideReason: overrideReason }));
          return reload();
        }
        const r = await api.post('/prescriptions', { appointmentId: appt.id, diagnosis: diagnosis || undefined, advice: advice || undefined, investigations: investigations ? investigations.split(',').map((s) => s.trim()).filter(Boolean) : [], items: items.filter((i) => i.drug), sign, allergyOverrideReason: overrideReason });
        setRx(r);
        if (sign) reload();
      } catch (e) {
        if (e instanceof ApiError && (e.body as any)?.code === 'RX_ALLERGY_BLOCK') {
          setCheck((e.body as any).check);
          throw new Error('Signing blocked: review the allergy warning and give an override reason.');
        }
        throw e;
      }
    });

  return (
    <Card title="Prescription">
      <Row wrap gap={6}>
        {(templates.data ?? []).map((t) => <Button key={t.id} small variant="ghost" title={t.name} onPress={() => apply(t)} />)}
        <Button small variant="ghost" title="Repeat last Rx" busy={a.busy} onPress={() => a.run(async () => { const last = await api.get<any>(`/prescriptions/last?patientId=${appt.patientId}`); if (!last) throw new Error('No earlier prescription from you for this patient.'); apply(last); })} />
      </Row>
      <Input label="Diagnosis" value={diagnosis} onChangeText={setDiagnosis} />
      {items.map((it, i) => (
        <View key={i} style={{ gap: 6 }}>
          {i > 0 && <Divider />}
          <Input label={`Medicine ${i + 1}`} value={it.drug} onChangeText={(v) => set(i, { drug: v })} placeholder="Generic name" />
          <DrugSuggestions q={it.drug} onPick={(drug, frequency) => set(i, { drug, frequency: it.frequency || frequency || '' })} />
          <Row>
            <View style={{ flex: 1 }}><Input value={it.dose} onChangeText={(v) => set(i, { dose: v })} placeholder="Dose" /></View>
            <View style={{ flex: 1 }}><Input value={it.frequency} onChangeText={(v) => set(i, { frequency: v })} placeholder="1+0+1" /></View>
            <View style={{ flex: 1 }}><Input value={it.duration} onChangeText={(v) => set(i, { duration: v })} placeholder="Duration" /></View>
          </Row>
          <Input value={it.instructions} onChangeText={(v) => set(i, { instructions: v })} placeholder="Instructions (optional)" />
        </View>
      ))}
      <Button small variant="ghost" title="+ Add medicine" onPress={() => setItems([...items, { ...blank }])} />
      <RxWarnings check={check} override={override} setOverride={setOverride} />
      <Input label="Tests (comma separated)" value={investigations} onChangeText={setInvestigations} />
      <Input label="Advice" value={advice} onChangeText={setAdvice} multiline />
      {rx && !rx.signedAt && <Alert tone="info">Draft saved.</Alert>}
      <Row>
        <View style={{ flex: 1 }}><Button variant="secondary" title="Save draft" busy={a.busy} onPress={() => save(false)} /></View>
        <View style={{ flex: 1 }}><Button title="Sign & send" busy={a.busy} disabled={!!check?.blocking && (!override.on || override.reason.trim().length < 5)} onPress={() => save(true)} /></View>
      </Row>
      <Alert>{a.error}</Alert>
    </Card>
  );
}
