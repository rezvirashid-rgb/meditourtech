'use client';
import { useState } from 'react';
import { LeadStatus, nextStates } from '@medtour/shared';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { Alert, Badge, Button, Card, Field, Input, Select, StatusChip, Table, Textarea, fmtDate } from './ui';

/** Lead capture + pipeline table, shared by agency and affiliate portals. */
export function LeadsBoard({ canUpdate }: { canUpdate: boolean }) {
  const [status, setStatus] = useState('');
  const leads = useApi<any[]>(`/leads${status ? `?status=${status}` : ''}`);
  const [f, setF] = useState({ fullName: '', phone: '', email: '', interest: '', notes: '' });
  const a = useAction();
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <Card title="Add a lead" className="h-fit">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api.post('/leads', { ...f, email: f.email || undefined, notes: f.notes || undefined }); setF({ fullName: '', phone: '', email: '', interest: '', notes: '' }); leads.reload(); }, 'Lead recorded'); }}>
          <Field label="Patient name"><Input required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
          <Field label="Mobile"><Input required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Interest"><Input required value={f.interest} onChange={(e) => setF({ ...f, interest: e.target.value })} placeholder="e.g. Cardiac surgery in India" /></Field>
          <Field label="Notes"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="min-h-16" /></Field>
          <p className="text-xs text-muted">Only record people who have agreed to be contacted. Do not enter medical details here.</p>
          <Button busy={a.busy}>Save lead</Button>
          <Alert tone="error">{a.error}</Alert>
          <Alert tone="success">{a.ok}</Alert>
        </form>
      </Card>
      <Card title="Pipeline" className="xl:col-span-2" actions={<Select className="w-44" value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: '', label: 'All statuses' }, ...LeadStatus.states]} />}>
        <Table
          rows={leads.data}
          empty="No leads yet."
          columns={[
            { key: 'n', header: 'Lead', render: (r) => <>{r.fullName}<div className="text-xs text-muted">{r.phone}</div></> },
            { key: 'i', header: 'Interest', render: (r) => <span className="text-xs">{r.interest}</span> },
            { key: 'src', header: 'Source', render: (r) => r.source.replace(/_/g, ' ') },
            { key: 'f', header: 'Checks', render: (r) => (r.fraudFlags?.length ? r.fraudFlags.map((x: string) => <Badge key={x} tone="warning">{x.replace(/_/g, ' ')}</Badge>) : <span className="text-xs text-muted">ok</span>) },
            { key: 'd', header: 'Created', render: (r) => fmtDate(r.createdAt) },
            {
              key: 's',
              header: 'Status',
              render: (r) =>
                canUpdate && nextStates(LeadStatus, r.status).length ? (
                  <Select className="w-36" value={r.status} onChange={(e) => a.run(async () => { await api.patch(`/leads/${r.id}`, { status: e.target.value }); leads.reload(); })} options={[r.status, ...nextStates(LeadStatus, r.status)]} />
                ) : (
                  <StatusChip status={r.status} />
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
