'use client';
import { PageHeader, SimulatedBadge, StatusChip, Table, fmtDate } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';

export default function Payments() {
  const p = useApi<any[]>('/payments/mine');
  return (
    <>
      <PageHeader title="Payments" subtitle="Receipts for everything you have paid through Revibe Care." />
      <Table
        rows={p.data}
        empty="No payments yet."
        columns={[
          { key: 'ref', header: 'Reference', render: (r) => <span className="font-mono text-xs">{r.reference}</span> },
          { key: 'purpose', header: 'For', render: (r) => r.purpose.replace(/_/g, ' ') },
          { key: 'amt', header: 'Amount', render: (r) => <>{money(r.amountMinor, r.currency)}{r.refundedMinor > 0 && <div className="text-xs text-warning">Refunded {money(r.refundedMinor)}</div>}</> },
          { key: 'm', header: 'Method', render: (r) => <>{r.method} {r.provider === 'simulated' && <SimulatedBadge />}</> },
          { key: 'd', header: 'Date', render: (r) => fmtDate(r.createdAt) },
          { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
        ]}
      />
    </>
  );
}
