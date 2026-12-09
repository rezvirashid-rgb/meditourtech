'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Alert, Badge, Button, Card, Input, PageHeader, SimulatedBadge, Table, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Platform() {
  const ints = useApi<any[]>('/integrations');
  const outbox = useApi<any[]>('/dev/outbox');
  const [edit, setEdit] = useState<{ kind: string; provider: string; credentialRef: string; enabled: boolean } | null>(null);
  const a = useAction();
  return (
    <>
      <PageHeader title="Integrations" subtitle="Every external system sits behind an adapter. Simulated adapters are clearly labelled until a live adapter and credentials are configured." actions={<Link href="/app/settings/integrations" className="text-sm text-teal">API keys & webhooks →</Link>} />
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      <Card title="Adapters" className="mt-4">
        <Table rows={ints.data} rowKey="kind" columns={[
          { key: 'k', header: 'Capability', render: (r) => <span className="font-medium capitalize">{r.kind.replace(/_/g, ' ')}</span> },
          { key: 'p', header: 'Active adapter', render: (r) => <>{r.provider} {r.simulated ? <SimulatedBadge /> : <Badge tone="success">live</Badge>}</> },
          { key: 'c', header: 'Configured', render: (r) => (r.config ? <span className="text-xs">{r.config.provider} · {r.config.enabled ? 'enabled' : 'disabled'}{r.config.credentialRef ? ` · secret ${r.config.credentialRef}` : ''}</span> : '—') },
          { key: 'x', header: '', render: (r) => <Button variant="ghost" onClick={() => setEdit({ kind: r.kind, provider: r.config?.provider ?? '', credentialRef: r.config?.credentialRef ?? '', enabled: r.config?.enabled ?? false })}>Configure</Button> },
        ]} />
        {edit && (
          <div className="mt-4 grid gap-2 rounded-xl bg-soft p-4 md:grid-cols-4">
            <div className="text-sm font-medium capitalize md:col-span-4">{edit.kind.replace(/_/g, ' ')}</div>
            <Input placeholder="Provider, e.g. sslcommerz" value={edit.provider} onChange={(e) => setEdit({ ...edit, provider: e.target.value })} />
            <Input placeholder="Secret NAME, e.g. SSLCOMMERZ_KEY" value={edit.credentialRef} onChange={(e) => setEdit({ ...edit, credentialRef: e.target.value })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} />Enabled</label>
            <Button busy={a.busy} disabled={edit.provider.length < 2} onClick={() => a.run(async () => { const r = await api.put<{ note: string }>(`/integrations/${edit.kind}`, { provider: edit.provider, enabled: edit.enabled, credentialRef: edit.credentialRef || undefined }); setEdit(null); ints.reload(); return r; }, 'Saved. Live adapters switch on only when implemented and the named secret is present.')}>Save</Button>
            <p className="text-xs text-muted md:col-span-4">Never paste a secret value here. Store it in the deployment’s secret manager and enter only its name.</p>
          </div>
        )}
      </Card>
      <Card title="Simulated message outbox (SMS / email / WhatsApp / push)" className="mt-6" actions={<SimulatedBadge />}>
        <Table rows={outbox.data} empty="Nothing sent yet." columns={[
          { key: 'd', header: 'When', render: (r) => fmtDate(r.createdAt) },
          { key: 'c', header: 'Channel', render: (r) => r.channel },
          { key: 't', header: 'To', render: (r) => <span className="font-mono text-xs">{r.to}</span> },
          { key: 'b', header: 'Message', render: (r) => <span className="text-xs">{r.body ?? r.subject}</span> },
        ]} />
      </Card>
    </>
  );
}
