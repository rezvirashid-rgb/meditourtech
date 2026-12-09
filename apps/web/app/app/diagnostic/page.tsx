'use client';
import { useState } from 'react';
import { Alert, Button, Card, Field, Input, Loading, PageHeader, Select, Stat, StatusChip, Table, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const NEXT: Record<string, string[]> = { booked: ['sample_collected', 'cancelled'], sample_collected: ['processing'], processing: [] };

export default function DiagnosticPortal() {
  const centre = useApi<any>('/diagnostics/centre');
  const bookings = useApi<any[]>('/diagnostics/centre/bookings');
  const [t, setT] = useState({ name: '', category: 'Blood', price: '', tat: '24', preparation: '' });
  const [upload, setUpload] = useState<string | null>(null);
  const a = useAction();
  if (!centre.data) return <Loading />;
  const rows = bookings.data ?? [];
  return (
    <>
      <PageHeader title={centre.data.org.name} subtitle="Bookings, sample collection and report delivery." />
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <Stat label="Booked" value={rows.filter((r) => r.status === 'booked').length} />
        <Stat label="Home collections" value={rows.filter((r) => r.homeCollection && r.status === 'booked').length} />
        <Stat label="Processing" value={rows.filter((r) => ['sample_collected', 'processing'].includes(r.status)).length} />
        <Stat label="Reports delivered" value={rows.filter((r) => r.status === 'report_ready').length} />
      </div>
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      <Card title="Bookings" className="mt-4">
        <Table
          rows={bookings.data}
          empty="No bookings yet."
          columns={[
            { key: 'w', header: 'When', render: (r) => fmtDate(r.scheduledAt) },
            { key: 'p', header: 'Patient', render: (r) => <>{r.patient.user.fullName}<div className="text-xs text-muted">{r.patient.user.phone}</div></> },
            { key: 't', header: 'Test', render: (r) => r.test.name },
            { key: 'h', header: 'Collection', render: (r) => (r.homeCollection ? <>Home<div className="text-xs text-muted">{r.address}</div></> : 'At centre') },
            { key: 'pay', header: 'Payment', render: (r) => <StatusChip status={r.paymentStatus} /> },
            { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
            {
              key: 'x',
              header: '',
              render: (r) => (
                <div className="flex flex-wrap gap-1">
                  {(NEXT[r.status] ?? []).map((s) => <Button key={s} variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.post(`/diagnostics/centre/bookings/${r.id}/status`, { status: s }); bookings.reload(); })}>{s.replace(/_/g, ' ')}</Button>)}
                  {['sample_collected', 'processing'].includes(r.status) && (upload === r.id ? (
                    <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); a.run(async () => { await api.upload(`/diagnostics/centre/bookings/${r.id}/report`, fd); setUpload(null); bookings.reload(); }, 'Report uploaded to the patient’s records'); }}>
                      <input name="file" type="file" required accept="application/pdf,image/*" className="w-40 text-xs" />
                      <Input name="summary" placeholder="Summary" className="w-32" />
                      <Button busy={a.busy}>Send</Button>
                    </form>
                  ) : <Button variant="secondary" onClick={() => setUpload(r.id)}>Upload report</Button>)}
                </div>
              ),
            },
          ]}
        />
      </Card>
      <Card title="Tests & prices" className="mt-6">
        <Table rows={centre.data.tests} columns={[{ key: 'name', header: 'Test' }, { key: 'category', header: 'Category' }, { key: 'p', header: 'Price', render: (r) => money(r.priceMinor) }, { key: 'tat', header: 'Turnaround', render: (r) => `${r.turnaroundHours}h` }]} />
        <form className="mt-4 grid gap-3 md:grid-cols-6" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api.post('/diagnostics/centre/tests', { name: t.name, category: t.category, priceMinor: Math.round(+t.price * 100), turnaroundHours: +t.tat, preparation: t.preparation || undefined }); setT({ ...t, name: '', price: '' }); centre.reload(); }, 'Test added'); }}>
          <Field label="Name"><Input required value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
          <Field label="Category"><Select value={t.category} onChange={(e) => setT({ ...t, category: e.target.value })} options={['Blood', 'Imaging', 'Cardiac', 'Urine', 'Pathology', 'Other']} /></Field>
          <Field label="Price (BDT)"><Input required type="number" value={t.price} onChange={(e) => setT({ ...t, price: e.target.value })} /></Field>
          <Field label="Turnaround (h)"><Input type="number" value={t.tat} onChange={(e) => setT({ ...t, tat: e.target.value })} /></Field>
          <Field label="Preparation"><Input value={t.preparation} onChange={(e) => setT({ ...t, preparation: e.target.value })} /></Field>
          <div className="flex items-end"><Button busy={a.busy}>Add test</Button></div>
        </form>
      </Card>
    </>
  );
}
