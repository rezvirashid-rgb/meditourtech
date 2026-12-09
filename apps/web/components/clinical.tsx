'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { AiNotice, Alert, Badge, Button, Empty, StatusChip } from './ui';

type Summary = {
  aiStatus: string;
  disclaimer: string;
  summary: null | {
    runId?: string;
    documentType: string;
    summary: string;
    keyFindings: { finding: string; value: string | null; flag: string; source: string }[];
    medications: string[];
    diagnosesMentioned: string[];
    redFlags: string[];
    missingInformation: string[];
    confidence: string;
    simulated?: boolean;
  };
};

const flagTone = (f: string) => (f === 'normal' ? 'success' : f === 'unknown' ? 'info' : 'warning') as 'success' | 'info' | 'warning';

/** Read-only rendering of a Document Intake summary, every finding with its source line. */
export function AiSummary({ data, reviewable }: { data: Summary; reviewable?: boolean }) {
  const s = data.summary;
  if (!s) return <Empty>{data.aiStatus === 'pending' ? 'The document assistant is still reading this record.' : 'No AI summary is available for this record.'}</Empty>;
  return (
    <div className="space-y-4">
      <AiNotice text={data.disclaimer} simulated={s.summary.startsWith('[SIMULATED') || s.simulated} />
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted"><StatusChip status={data.aiStatus} /> {s.documentType} · confidence {s.confidence}</div>
      <p className="text-sm">{s.summary}</p>
      {s.redFlags.length > 0 && <Alert tone="error">Needs attention: {s.redFlags.join('; ')}</Alert>}
      {s.keyFindings.length > 0 && (
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-xs uppercase text-muted"><th className="py-1">Finding</th><th>Value</th><th>Flag</th><th>Source</th></tr></thead>
          <tbody>{s.keyFindings.map((k, i) => <tr key={i} className="border-b border-line/60"><td className="py-1.5">{k.finding}</td><td>{k.value ?? '—'}</td><td><Badge tone={flagTone(k.flag)}>{k.flag}</Badge></td><td className="text-xs text-muted">{k.source}</td></tr>)}</tbody>
        </table>
      )}
      {s.missingInformation.length > 0 && <p className="text-xs text-muted">Missing or unclear: {s.missingInformation.join('; ')}</p>}
      {reviewable && s.runId && <ReviewBar runId={s.runId} />}
    </div>
  );
}

/** Clinician review of any AI run: accepted / edited / rejected is recorded against the run. */
export function ReviewBar({ runId, edited }: { runId: string; edited?: () => unknown }) {
  const a = useAction();
  const [done, setDone] = useState<string | null>(null);
  if (done) return <Alert tone="success">Recorded as {done}. Thank you. Reviews improve the assistant.</Alert>;
  const send = (outcome: 'accepted' | 'edited' | 'rejected') => a.run(async () => { await api.post(`/ai/runs/${runId}/review`, { outcome, edited: outcome === 'edited' ? edited?.() : undefined }); setDone(outcome); });
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm">
      <span className="text-muted">Your review:</span>
      <Button variant="secondary" busy={a.busy} onClick={() => send('accepted')}>Accept</Button>
      {edited && <Button variant="secondary" busy={a.busy} onClick={() => send('edited')}>Accept with my edits</Button>}
      <Button variant="ghost" busy={a.busy} onClick={() => send('rejected')}>Reject</Button>
      <Alert tone="error">{a.error}</Alert>
    </div>
  );
}

export async function openRxPdf(id: string) {
  const r = await api.raw(`/prescriptions/${id}/pdf`);
  window.open(URL.createObjectURL(await r.blob()), '_blank');
}
