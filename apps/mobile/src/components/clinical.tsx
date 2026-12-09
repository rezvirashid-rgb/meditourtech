import { useState } from 'react';
import { Text, View } from 'react-native';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { AiNotice, Alert, Badge, Button, Empty, P, Row, StatusChip, colors, type Tone } from './ui';

export type Finding = { finding: string; value?: string | null; flag: string; source?: string };
export type RecordSummary = {
  aiStatus: string;
  disclaimer?: string;
  summary: null | { documentType: string; summary: string; confidence: string; keyFindings: Finding[]; redFlags: string[]; missingInformation: string[]; runId?: string; simulated?: boolean };
};

const flagTone = (f: string): Tone => (f === 'high' || f === 'low' ? 'warning' : f === 'critical' ? 'error' : f === 'normal' ? 'success' : 'neutral');

/** Document Intake output: every finding carries its source location so it can be checked against the report. */
export function AiSummary({ data, reviewable }: { data: RecordSummary; reviewable?: boolean }) {
  const s = data.summary;
  if (!s) return <Empty>{data.aiStatus === 'pending' ? 'The document assistant is still reading this record.' : 'No AI summary is available for this record.'}</Empty>;
  return (
    <View style={{ gap: 10 }}>
      <AiNotice text={data.disclaimer} simulated={s.simulated || s.summary.startsWith('[SIMULATED')} />
      <Row wrap>
        <StatusChip status={data.aiStatus} />
        <Text style={{ color: colors.muted, fontSize: 12 }}>{s.documentType} · confidence {s.confidence}</Text>
      </Row>
      <P>{s.summary}</P>
      {s.redFlags.length > 0 && <Alert>Needs attention: {s.redFlags.join('; ')}</Alert>}
      {s.keyFindings.map((k, i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 6, gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '500', color: colors.charcoal }}>{k.finding}</Text>
            {k.source && <Text style={{ fontSize: 11, color: colors.muted }}>{k.source}</Text>}
          </View>
          <Text style={{ color: colors.charcoal }}>{k.value ?? '—'}</Text>
          <Badge tone={flagTone(k.flag)}>{k.flag}</Badge>
        </View>
      ))}
      {s.missingInformation.length > 0 && <P small muted>Missing or unclear: {s.missingInformation.join('; ')}</P>}
      {reviewable && s.runId && <ReviewBar runId={s.runId} />}
    </View>
  );
}

/** Clinician review of an AI run. Accepted / edited / rejected is recorded against the run for evals. */
export function ReviewBar({ runId }: { runId: string }) {
  const a = useAction();
  const [done, setDone] = useState<string | null>(null);
  if (done) return <Alert tone="success">Recorded as {done}. Thank you. Reviews improve the assistant.</Alert>;
  const send = (outcome: 'accepted' | 'rejected') => a.run(async () => { await api.post(`/ai/runs/${runId}/review`, { outcome }); setDone(outcome); });
  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
      <P small muted>Your review</P>
      <Row>
        <View style={{ flex: 1 }}><Button small title="Accept" variant="secondary" busy={a.busy} onPress={() => send('accepted')} /></View>
        <View style={{ flex: 1 }}><Button small title="Reject" variant="danger" busy={a.busy} onPress={() => send('rejected')} /></View>
      </Row>
      <Alert>{a.error}</Alert>
    </View>
  );
}
