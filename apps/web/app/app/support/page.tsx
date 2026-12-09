'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button, Card, Field, Input, PageHeader, Select, StatusChip, Table, Textarea, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const CATS = ['how_to', 'account', 'appointment_status', 'payment', 'refund', 'clinical', 'complaint', 'partner', 'other'];

export default function Support() {
  const t = useApi<any[]>('/tickets');
  const router = useRouter();
  const [f, setF] = useState({ subject: '', category: 'how_to', body: '' });
  const a = useAction();
  return (
    <>
      <PageHeader title="Help & support" subtitle="Our support team replies within one working day. Simple questions get an instant answer from our assistant, and a person reviews everything else." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="New request" className="h-fit">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { const x = await api.post<{ id: string }>('/tickets', f); router.push(`/app/support/${x.id}`); }); }}>
            <Field label="Subject"><Input required minLength={3} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
            <Field label="Category"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} options={CATS} /></Field>
            <Field label="How can we help?"><Textarea required minLength={3} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
            {f.category === 'clinical' && <Alert tone="warning">For medical emergencies call 999. Clinical questions are routed to a qualified person, never answered by the assistant alone.</Alert>}
            <Button busy={a.busy}>Send</Button>
            <Alert tone="error">{a.error}</Alert>
          </form>
        </Card>
        <Card title="Requests" className="lg:col-span-2">
          <Table rows={t.data} empty="No requests yet." columns={[
            { key: 's', header: 'Subject', render: (r) => <Link className="font-medium text-teal" href={`/app/support/${r.id}`}>{r.subject}</Link> },
            { key: 'r', header: 'From', render: (r) => r.requester?.fullName },
            { key: 'c', header: 'Category', render: (r) => r.category.replace(/_/g, ' ') },
            { key: 'p', header: 'Priority', render: (r) => <StatusChip status={r.priority} /> },
            { key: 'st', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
            { key: 'd', header: 'Opened', render: (r) => fmtDate(r.createdAt) },
          ]} />
        </Card>
      </div>
    </>
  );
}
