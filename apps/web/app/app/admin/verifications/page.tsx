'use client';
import { useState } from 'react';
import { Alert, Button, Card, Input, Loading, PageHeader, StatusChip, Table, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Verifications() {
  const q = useApi<{ orgs: any[]; doctors: any[] }>('/admin/verifications');
  const rel = useApi<any[]>('/partners/relationships/pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const a = useAction();
  const decide = (kind: 'org' | 'doctor', id: string, decision: string) => a.run(async () => { await api.post(`/admin/verifications/${id}`, { kind, decision, note: notes[id] || undefined }); q.reload(); });
  const actions = (kind: 'org' | 'doctor', id: string) => (
    <div className="space-y-1">
      <Input placeholder="Note (sent to applicant)" value={notes[id] ?? ''} onChange={(e) => setNotes({ ...notes, [id]: e.target.value })} />
      <div className="flex gap-1"><Button busy={a.busy} onClick={() => decide(kind, id, 'verified')}>Verify</Button><Button variant="ghost" busy={a.busy} onClick={() => decide(kind, id, 'rejected')}>Reject</Button></div>
    </div>
  );
  if (!q.data) return <Loading />;
  return (
    <>
      <PageHeader title="Verifications" subtitle="Nothing goes live until a verification officer has checked registration documents." />
      <Alert tone="error">{a.error}</Alert>
      <Card title="Doctors (BMDC check)" className="mt-4">
        <Table rows={q.data.doctors} empty="No doctors waiting." columns={[
          { key: 'n', header: 'Doctor', render: (r) => <>{r.title} {r.user.fullName}<div className="text-xs text-muted">{r.user.email ?? r.user.phone}</div></> },
          { key: 'b', header: 'BMDC no.', render: (r) => r.bmdcNumber ?? <span className="text-error">missing</span> },
          { key: 's', header: 'Specialties', render: (r) => r.specialties.join(', ') },
          { key: 'q', header: 'Qualifications', render: (r) => r.qualifications.join(', ') },
          { key: 'd', header: 'Applied', render: (r) => fmtDate(r.createdAt) },
          { key: 'x', header: '', render: (r) => actions('doctor', r.id) },
        ]} />
      </Card>
      <Card title="Organisations" className="mt-6">
        <Table rows={q.data.orgs} empty="No organisations waiting." columns={[
          { key: 'n', header: 'Organisation', render: (r) => <>{r.name}<div className="text-xs text-muted">{r.city ?? ''} {r.country}</div></> },
          { key: 't', header: 'Type', render: (r) => r.type.replace(/_/g, ' ') },
          { key: 'c', header: 'Contact', render: (r) => r.memberships[0] ? <>{r.memberships[0].user.fullName}<div className="text-xs text-muted">{r.memberships[0].user.email ?? r.memberships[0].user.phone}</div></> : '—' },
          { key: 's', header: 'Status', render: (r) => <StatusChip status={r.verificationStatus} /> },
          { key: 'x', header: '', render: (r) => actions('org', r.id) },
        ]} />
      </Card>
      <Card title="Affiliate network links" className="mt-6">
        <p className="mb-3 text-xs text-muted">Approve only genuine referral relationships. Upline shares apply only to paid services from referred patients.</p>
        <Table rows={rel.data} empty="No relationships waiting." columns={[
          { key: 'p', header: 'Upline', render: (r) => `${r.parent.user.fullName} (${r.parent.code})` },
          { key: 'c', header: 'Joined partner', render: (r) => `${r.child.user.fullName} (${r.child.code})` },
          { key: 'x', header: '', render: (r) => <div className="flex gap-1"><Button busy={a.busy} onClick={() => a.run(async () => { await api.post(`/partners/relationships/${r.id}/decide`, { approve: true }); rel.reload(); })}>Approve</Button><Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.post(`/partners/relationships/${r.id}/decide`, { approve: false }); rel.reload(); })}>Reject</Button></div> },
        ]} />
      </Card>
    </>
  );
}
