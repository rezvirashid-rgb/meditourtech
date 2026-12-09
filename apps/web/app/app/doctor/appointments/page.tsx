'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Input, PageHeader, StatusChip, Table, fmtDate } from '@/components/ui';
import { useApi } from '@/lib/hooks';

export default function DoctorAppointments() {
  const [date, setDate] = useState('');
  const appts = useApi<any[]>(`/appointments/doctor${date ? `?date=${date}` : ''}`);
  return (
    <>
      <PageHeader title="Appointments" actions={<Input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Filter by date" />} />
      <Table
        rows={appts.data}
        empty="No appointments."
        columns={[
          { key: 'w', header: 'When', render: (r) => <Link className="font-medium text-teal" href={`/app/doctor/appointments/${r.id}`}>{fmtDate(r.scheduledAt)}</Link> },
          { key: 'p', header: 'Patient', render: (r) => r.patient.user.fullName },
          { key: 't', header: 'Token', render: (r) => r.tokenNumber ?? '—' },
          { key: 'm', header: 'Type', render: (r) => (r.mode === 'online' ? 'Video' : 'Chamber') },
          { key: 'r', header: 'Reason', render: (r) => <span className="text-xs">{r.reason ?? '—'}</span> },
          { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
        ]}
      />
    </>
  );
}
