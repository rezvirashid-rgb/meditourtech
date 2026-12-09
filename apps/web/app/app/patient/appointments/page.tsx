'use client';
import Link from 'next/link';
import { LinkButton, PageHeader, StatusChip, Table, fmtDate } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';

export default function MyAppointments() {
  const a = useApi<any[]>('/appointments/mine');
  return (
    <>
      <PageHeader title="Appointments" actions={<LinkButton href="/doctors">Book new</LinkButton>} />
      <Table
        rows={a.data}
        empty="No appointments yet."
        columns={[
          { key: 'when', header: 'When', render: (r) => <Link className="font-medium text-teal" href={`/app/patient/appointments/${r.id}`}>{fmtDate(r.scheduledAt)}</Link> },
          { key: 'doctor', header: 'Doctor', render: (r) => `${r.doctor.title} ${r.doctor.user.fullName}` },
          { key: 'mode', header: 'Type', render: (r) => (r.mode === 'online' ? 'Video' : 'Chamber') },
          { key: 'token', header: 'Token', render: (r) => r.tokenNumber ?? '—' },
          { key: 'fee', header: 'Fee', render: (r) => <>{money(r.feeMinor, r.currency)} <StatusChip status={r.paymentStatus} /></> },
          { key: 'status', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
        ]}
      />
    </>
  );
}
