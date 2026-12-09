'use client';
import Link from 'next/link';
import { useState } from 'react';
import { PayButton } from '@/components/pay';
import { Alert, Button, Card, Field, Input, PageHeader, StatusChip, Table, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Tests() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const tests = useApi<any[]>(`/diagnostics/tests${query ? `?q=${encodeURIComponent(query)}` : ''}`);
  const mine = useApi<any[]>('/diagnostics/bookings/mine');
  const [sel, setSel] = useState<any | null>(null);
  const [f, setF] = useState({ when: '', home: false, address: '' });
  const a = useAction();
  return (
    <>
      <PageHeader title="Diagnostic tests" subtitle="Book at a partner centre or ask for home sample collection. Reports go straight into your records." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Find a test" className="lg:col-span-2">
          <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q); }}>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="CBC, HbA1c, MRI…" />
            <Button variant="secondary">Search</Button>
          </form>
          <Table
            rows={tests.data}
            columns={[
              { key: 'name', header: 'Test', render: (r) => <><div className="font-medium">{r.name}</div><div className="text-xs text-muted">{r.category}{r.preparation ? ` · ${r.preparation}` : ''}</div></> },
              { key: 'centre', header: 'Centre', render: (r) => <>{r.centre.org.name}<div className="text-xs text-muted">{r.centre.org.city}</div></> },
              { key: 'tat', header: 'Report in', render: (r) => `${r.turnaroundHours}h` },
              { key: 'price', header: 'Price', render: (r) => money(r.priceMinor) },
              { key: 'b', header: '', render: (r) => <Button variant="ghost" onClick={() => setSel(r)}>Book</Button> },
            ]}
          />
        </Card>
        <Card title={sel ? `Book: ${sel.name}` : 'Booking'}>
          {!sel ? <p className="text-sm text-muted">Choose a test to book.</p> : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                a.run(async () => {
                  await api.post('/diagnostics/bookings', { testId: sel.id, scheduledAt: new Date(f.when).toISOString(), homeCollection: f.home, address: f.home ? f.address : undefined });
                  setSel(null);
                  mine.reload();
                }, 'Booked. You can pay below.');
              }}
            >
              <div className="text-sm text-muted">{sel.centre.org.name} · {money(sel.priceMinor)}</div>
              <Field label="Date & time"><Input type="datetime-local" required value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.home} onChange={(e) => setF({ ...f, home: e.target.checked })} /> Home sample collection</label>
              {f.home && <Field label="Address"><Input required value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>}
              <Button busy={a.busy}>Confirm booking</Button>
            </form>
          )}
          <div className="mt-3"><Alert tone="error">{a.error}</Alert><Alert tone="success">{a.ok}</Alert></div>
        </Card>
      </div>
      <Card title="My test bookings" className="mt-6">
        <Table
          rows={mine.data}
          empty="No test bookings yet."
          columns={[
            { key: 'test', header: 'Test', render: (r) => r.test.name },
            { key: 'centre', header: 'Centre', render: (r) => r.centre.org.name },
            { key: 'when', header: 'When', render: (r) => <>{fmtDate(r.scheduledAt)}{r.homeCollection && <div className="text-xs text-muted">Home collection</div>}</> },
            { key: 'status', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
            { key: 'pay', header: 'Payment', render: (r) => (r.paymentStatus === 'paid' ? <StatusChip status="paid" /> : r.status !== 'cancelled' ? <PayButton purpose="diagnostic_test" purposeId={r.id} label={`Pay ${money(r.priceMinor)}`} onPaid={mine.reload} /> : '—') },
            { key: 'report', header: 'Report', render: (r) => (r.report ? <Link className="text-teal" href="/app/patient/records">In your records</Link> : '—') },
          ]}
        />
      </Card>
    </>
  );
}
