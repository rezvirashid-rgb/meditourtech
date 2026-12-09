'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Alert, Badge, Card, PageHeader, Select, StatusChip, Table, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';

export default function Tickets() {
  const { me } = useSession();
  const [status, setStatus] = useState('open');
  const t = useApi<any[]>(`/tickets${status ? `?status=${status}` : ''}`);
  const a = useAction();
  const patch = (id: string, body: Record<string, string>) => a.run(async () => { await api.patch(`/tickets/${id}`, body); t.reload(); });
  return (
    <>
      <PageHeader title="Support tickets" subtitle="The support agent drafts a reply for every ticket. It answers low-risk questions directly and routes the rest to the team." />
      <Alert tone="error">{a.error}</Alert>
      <Card actions={<Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: '', label: 'All' }, 'open', 'pending', 'resolved', 'closed']} />}>
        <Table rows={t.data} empty="No tickets." columns={[
          { key: 's', header: 'Ticket', render: (r) => <>{r.threadId ? <Link className="font-medium text-teal" href={`/app/messages/${r.threadId}`}>{r.subject}</Link> : r.subject}<div className="text-xs text-muted">{r.requester?.fullName} · {fmtDate(r.createdAt)}</div></> },
          { key: 'c', header: 'Category', render: (r) => r.category.replace(/_/g, ' ') },
          { key: 'ai', header: 'AI draft', render: (r) => (r.aiDraft ? <span className="text-xs"><Badge>draft</Badge> {r.aiDraft.slice(0, 120)}</span> : '—') },
          { key: 'p', header: 'Priority', render: (r) => <Select className="w-28" value={r.priority} onChange={(e) => patch(r.id, { priority: e.target.value })} options={['low', 'normal', 'high', 'urgent']} /> },
          { key: 'as', header: 'Assignee', render: (r) => (r.assigneeId === me?.id ? 'You' : r.assigneeId ? 'Assigned' : <button className="text-teal" onClick={() => patch(r.id, { assigneeId: me!.id })}>Take</button>) },
          { key: 'st', header: 'Status', render: (r) => <Select className="w-32" value={r.status} onChange={(e) => patch(r.id, { status: e.target.value })} options={['open', 'pending', 'resolved', 'closed']} /> },
          { key: 'x', header: '', render: (r) => <StatusChip status={r.status} /> },
        ]} />
      </Card>
    </>
  );
}
