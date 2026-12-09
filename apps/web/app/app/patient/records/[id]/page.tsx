'use client';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { AiSummary } from '@/components/clinical';
import { Alert, Button, Card, Loading, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function RecordDetail() {
  const { id } = useParams<{ id: string }>();
  const s = useApi<any>(`/ai/records/${id}/summary`);
  const [url, setUrl] = useState<string | null>(null);
  const a = useAction();
  return (
    <>
      <PageHeader
        title="Record"
        actions={
          <>
            <Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => { const r = await api.raw(`/patients/records/${id}/file?inline=1`); setUrl(URL.createObjectURL(await r.blob())); })}><ExternalLink className="h-4 w-4" />View file</Button>
            <Button variant="secondary" onClick={() => a.run(async () => { await api.post(`/ai/records/${id}/summarize`); s.reload(); })}>Re-run summary</Button>
          </>
        }
      />
      <Alert tone="error">{a.error ?? s.error}</Alert>
      {url && <iframe src={url} className="mb-6 h-[600px] w-full rounded-2xl border border-line" title="Record file" />}
      {s.loading ? <Loading /> : s.data && <Card title="AI summary"><AiSummary data={s.data} /></Card>}
    </>
  );
}
