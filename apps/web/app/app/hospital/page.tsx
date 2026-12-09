'use client';
import Link from 'next/link';
import { PageHeader, Stat, StatusChip, Table, fmtDate } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { countryName } from '@/lib/types';

export default function HospitalInbox() {
  const q = useApi<any[]>('/hospitals/me/quotations');
  const rows = q.data ?? [];
  return (
    <>
      <PageHeader title="Quotation requests" subtitle="Patients from Bangladesh asking for your assessment and price. You see identifying details and documents only when the patient consents." />
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <Stat label="Awaiting your quote" value={rows.filter((r) => r.status === 'requested').length} />
        <Stat label="Submitted" value={rows.filter((r) => r.status === 'submitted').length} />
        <Stat label="Accepted by patient" value={rows.filter((r) => r.status === 'accepted').length} />
        <Stat label="Total requests" value={rows.length} />
      </div>
      <Table
        rows={q.data}
        empty="No requests yet."
        columns={[
          { key: 'ref', header: 'Case', render: (r) => <Link className="font-medium text-teal" href={`/app/hospital/cases/${r.case.id}`}>{r.case.reference}</Link> },
          { key: 't', header: 'Treatment', render: (r) => <>{r.case.title}<div className="text-xs text-muted">{r.case.specialty}</div></> },
          { key: 'c', header: 'Docs shared', render: (r) => (r.case.shareConsentAt ? 'Yes' : 'Not yet') },
          { key: 'd', header: 'Requested', render: (r) => fmtDate(r.createdAt) },
          { key: 'q', header: 'Your quote', render: (r) => (r.totalMinor ? money(r.totalMinor, r.currency) : '—') },
          { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
        ]}
      />
    </>
  );
}
