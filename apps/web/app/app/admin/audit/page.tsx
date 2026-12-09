'use client';
import { useState } from 'react';
import { Card, Input, PageHeader, Select, StatusChip, Table, fmtDate } from '@/components/ui';
import { useApi } from '@/lib/hooks';

export default function Audit() {
  const [entity, setEntity] = useState('');
  const [decision, setDecision] = useState('');
  const audit = useApi<any[]>(`/admin/audit-logs${entity ? `?entity=${encodeURIComponent(entity)}` : ''}`);
  const access = useApi<any[]>(`/admin/access-logs${decision ? `?decision=${decision}` : ''}`);
  return (
    <>
      <PageHeader title="Audit & access" subtitle="Every write is audited. Every read of medical data is checked against consent and care relationships, and logged." />
      <Card title="Medical-data access log" actions={<Select className="w-36" value={decision} onChange={(e) => setDecision(e.target.value)} options={[{ value: '', label: 'All' }, 'allow', 'deny']} />}>
        <Table rows={access.data} columns={[
          { key: 'd', header: 'When', render: (r) => fmtDate(r.createdAt) },
          { key: 'a', header: 'Actor', render: (r) => <>{r.actor?.fullName ?? r.actorType}<div className="text-xs text-muted">{r.actor?.roles?.join(', ')}</div></> },
          { key: 'r', header: 'Resource', render: (r) => <span className="text-xs">{r.resource}{r.resourceId ? ` · ${r.resourceId.slice(0, 10)}` : ''}</span> },
          { key: 'p', header: 'Patient', render: (r) => <span className="font-mono text-xs">{r.patientId?.slice(0, 10) ?? '—'}</span> },
          { key: 'dc', header: 'Decision', render: (r) => <StatusChip status={r.decision === 'allow' ? 'allowed' : 'denied'} /> },
          { key: 'w', header: 'Basis', render: (r) => <span className="text-xs">{r.reason}</span> },
        ]} />
      </Card>
      <Card title="Audit trail" className="mt-6" actions={<Input className="w-48" placeholder="Filter by entity" value={entity} onChange={(e) => setEntity(e.target.value)} />}>
        <Table rows={audit.data} columns={[
          { key: 'd', header: 'When', render: (r) => fmtDate(r.createdAt) },
          { key: 'a', header: 'Actor', render: (r) => r.actor?.fullName ?? r.actorType },
          { key: 'ac', header: 'Action', render: (r) => <span className="font-mono text-xs">{r.action}</span> },
          { key: 'e', header: 'Entity', render: (r) => <span className="text-xs">{r.entity} {r.entityId?.slice(0, 10)}</span> },
          { key: 'x', header: 'Details', render: (r) => <span className="text-xs text-muted">{r.data ? JSON.stringify(r.data).slice(0, 120) : ''}</span> },
        ]} />
      </Card>
    </>
  );
}
