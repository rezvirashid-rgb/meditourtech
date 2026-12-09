'use client';
import Link from 'next/link';
import { useState } from 'react';
import { CaseStatus } from '@medtour/shared';
import { LinkButton, PageHeader, Select, StatusChip, Table, fmtDate } from '@/components/ui';
import { useApi, useSession } from '@/lib/hooks';

export default function Cases() {
  const { me } = useSession();
  const [status, setStatus] = useState('');
  const [scope, setScope] = useState('');
  const cases = useApi<any[]>(`/cases?${new URLSearchParams({ ...(status && { status }), ...(scope && { scope }) })}`);
  const staff = me?.permissions.includes('cases.manage.all');
  return (
    <>
      <PageHeader
        title="Treatment-abroad cases"
        subtitle={me?.portal === 'patient' ? 'Each case collects your reports and quotations from accredited hospitals so you can compare and decide.' : 'Patient cases you manage, referred or coordinate.'}
        actions={me?.permissions.includes('cases.create') ? <LinkButton href="/app/cases/new">New case</LinkButton> : undefined}
      />
      <div className="mb-4 flex gap-3">
        <Select aria-label="Status" className="w-56" value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: '', label: 'All statuses' }, ...CaseStatus.states]} />
        {staff && <Select aria-label="Scope" className="w-48" value={scope} onChange={(e) => setScope(e.target.value)} options={[{ value: '', label: 'All cases' }, { value: 'mine', label: 'Assigned to me' }]} />}
      </div>
      <Table
        rows={cases.data}
        empty="No cases yet."
        columns={[
          { key: 'ref', header: 'Case', render: (r) => <Link href={`/app/cases/${r.id}`} className="font-medium text-teal">{r.reference}</Link> },
          { key: 'title', header: 'Treatment', render: (r) => <>{r.title}<div className="text-xs text-muted">{r.specialty}</div></> },
          ...(me?.portal !== 'patient' ? [{ key: 'patient', header: 'Patient', render: (r: any) => r.patient.user.fullName }] : []),
          { key: 'countries', header: 'Countries', render: (r) => r.preferredCountries.join(', ') || 'Any' },
          { key: 'q', header: 'Quotes', render: (r) => r._count.quotations },
          { key: 'p', header: 'Priority', render: (r) => <StatusChip status={r.priority} /> },
          { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
          { key: 'u', header: 'Updated', render: (r) => fmtDate(r.updatedAt) },
        ]}
      />
    </>
  );
}
