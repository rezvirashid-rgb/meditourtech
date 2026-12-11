'use client';
import { useState } from 'react';
import { DOMAIN_EVENTS } from '@medtour/shared';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, StatusChip, Table, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';

const SCOPES = ['leads.create', 'leads.read.own', 'hospitals.read', 'doctors.read'];

export default function Integrations() {
  const { me } = useSession();
  const keys = useApi<any[]>('/api-keys');
  const hooks = useApi<any[]>('/webhooks');
  const [k, setK] = useState({ name: '', scopes: ['leads.create'] as string[] });
  const [h, setH] = useState({ url: '', events: ['case.status_changed'] as string[] });
  const [secret, setSecret] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const deliveries = useApi<any[]>(open ? `/webhooks/${open}/deliveries` : null);
  const a = useAction();
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <>
      <PageHeader title="API & webhooks" subtitle={`For ${me?.orgs[0]?.name ?? 'your organisation'}. Keys and signing secrets are shown once. Store them in your secret manager.`} />
      <Alert tone="error">{a.error}</Alert>
      {secret && <Alert tone="warning"><div>Copy now. This will not be shown again:</div><code className="break-all">{secret}</code></Alert>}
      <div className="mt-4 grid gap-6 xl:grid-cols-2">
        <Card title="API keys">
          <Table rows={keys.data} empty="No keys yet." columns={[
            { key: 'n', header: 'Name', render: (r) => <>{r.name}<div className="font-mono text-xs text-muted">{r.prefix}…</div></> },
            { key: 's', header: 'Scopes', render: (r) => <div className="flex flex-wrap gap-1">{r.scopes.map((s: string) => <Badge key={s}>{s}</Badge>)}</div> },
            { key: 'u', header: 'Last used', render: (r) => fmtDate(r.lastUsedAt) },
            { key: 'x', header: '', render: (r) => (r.revokedAt ? <StatusChip status="revoked" /> : <Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.del(`/api-keys/${r.id}`); keys.reload(); })}>Revoke</Button>) },
          ]} />
          <div className="mt-4 space-y-2">
            <Field label="Key name"><Input value={k.name} onChange={(e) => setK({ ...k, name: e.target.value })} placeholder="e.g. Website enquiry form" /></Field>
            <div className="flex flex-wrap gap-3 text-sm">{SCOPES.map((s) => <label key={s} className="flex items-center gap-1"><input type="checkbox" checked={k.scopes.includes(s)} onChange={() => setK({ ...k, scopes: toggle(k.scopes, s) })} />{s}</label>)}</div>
            <Button disabled={k.name.length < 2 || !k.scopes.length} busy={a.busy} onClick={() => a.run(async () => { const r = await api.post<{ apiKey: string }>('/api-keys', k); setSecret(r.apiKey); setK({ name: '', scopes: ['leads.create'] }); keys.reload(); })}>Create key</Button>
          </div>
        </Card>
        <Card title="Webhook subscriptions">
          <Table rows={hooks.data} empty="No webhooks yet." columns={[
            { key: 'u', header: 'Endpoint', render: (r) => <button className="text-left text-teal" onClick={() => setOpen(open === r.id ? null : r.id)}>{r.url}</button> },
            { key: 'e', header: 'Events', render: (r) => <span className="text-xs">{r.events.join(', ')}</span> },
            { key: 'c', header: 'Deliveries', render: (r) => r._count.deliveries },
            { key: 'x', header: '', render: (r) => <Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.del(`/webhooks/${r.id}`); hooks.reload(); })}>Remove</Button> },
          ]} />
          {open && (
            <div className="mt-3 rounded-xl bg-soft p-3">
              <div className="mb-2 text-xs font-medium uppercase text-muted">Recent deliveries</div>
              <Table rows={deliveries.data} empty="No deliveries yet." columns={[
                { key: 'e', header: 'Event', render: (r) => r.eventType },
                { key: 's', header: 'Status', render: (r) => <><StatusChip status={r.status} /> <span className="text-xs text-muted">{r.responseCode ?? ''}</span></> },
                { key: 'a', header: 'Attempts', render: (r) => r.attempts },
                { key: 'd', header: 'When', render: (r) => fmtDate(r.createdAt) },
                { key: 'r', header: '', render: (r) => <Button variant="ghost" onClick={() => a.run(async () => { await api.post(`/webhooks/deliveries/${r.id}/replay`); deliveries.reload(); })}>Replay</Button> },
              ]} />
            </div>
          )}
          <div className="mt-4 space-y-2">
            <Field label="HTTPS endpoint"><Input value={h.url} onChange={(e) => setH({ ...h, url: e.target.value })} placeholder="https://example.com/revibecare/webhooks" /></Field>
            <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto text-xs">{DOMAIN_EVENTS.map((ev) => <label key={ev} className="flex items-center gap-1"><input type="checkbox" checked={h.events.includes(ev)} onChange={() => setH({ ...h, events: toggle(h.events, ev) })} />{ev}</label>)}</div>
            <Button disabled={!h.url || !h.events.length} busy={a.busy} onClick={() => a.run(async () => { const r = await api.post<{ secret: string }>('/webhooks', h); setSecret(r.secret); setH({ url: '', events: ['case.status_changed'] }); hooks.reload(); })}>Subscribe</Button>
            <p className="text-xs text-muted">Payloads contain IDs only and are signed with HMAC-SHA256 (header X-Revibe-Signature). Failed deliveries are retried with backoff.</p>
          </div>
        </Card>
      </div>
    </>
  );
}
