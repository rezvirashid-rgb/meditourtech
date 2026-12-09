'use client';
import { Alert, Button, Card, PageHeader, StatusChip, Table, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Privacy() {
  const c = useApi<any[]>('/patients/me/consents');
  const log = useApi<any[]>('/patients/me/access-log');
  const a = useAction();
  return (
    <>
      <PageHeader title="Consent & privacy" subtitle="Who can see your health information, and who has looked at it." />
      <Card title="Active and past consents" className="mb-6">
        <Alert tone="error">{a.error}</Alert>
        <Table
          rows={c.data}
          empty="You have not shared your records with anyone."
          columns={[
            { key: 'who', header: 'Shared with', render: (r) => r.granteeOrg?.name ?? r.granteeUser?.fullName ?? '—' },
            { key: 'purpose', header: 'Purpose', render: (r) => r.purpose.replace(/_/g, ' ') },
            { key: 'scopes', header: 'Access', render: (r) => <span className="text-xs">{r.scopes.join(', ')}</span> },
            { key: 'exp', header: 'Expires', render: (r) => (r.expiresAt ? fmtDate(r.expiresAt) : 'No expiry') },
            { key: 's', header: 'Status', render: (r) => <StatusChip status={r.revokedAt ? 'revoked' : r.expiresAt && new Date(r.expiresAt) < new Date() ? 'expired' : 'active'} /> },
            { key: 'x', header: '', render: (r) => (!r.revokedAt ? <Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.del(`/patients/me/consents/${r.id}`); c.reload(); })}>Revoke</Button> : null) },
          ]}
        />
      </Card>
      <Card title="Access log">
        <Table
          rows={log.data}
          empty="No one has accessed your records."
          columns={[
            { key: 'when', header: 'When', render: (r) => fmtDate(r.createdAt) },
            { key: 'who', header: 'Who', render: (r) => <>{r.actor?.fullName ?? r.actorType}<div className="text-xs text-muted">{r.actor?.roles?.join(', ')}</div></> },
            { key: 'what', header: 'What', render: (r) => r.resource },
            { key: 'd', header: 'Decision', render: (r) => <StatusChip status={r.decision === 'allow' ? 'allowed' : 'denied'} /> },
            { key: 'why', header: 'Basis', render: (r) => <span className="text-xs">{r.reason}</span> },
          ]}
        />
      </Card>
    </>
  );
}
