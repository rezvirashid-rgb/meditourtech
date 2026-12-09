'use client';
import { useState } from 'react';
import { PayoutStatus, nextStates, type PayoutStatusT } from '@medtour/shared';
import { Alert, Badge, Button, Card, Input, Loading, PageHeader, Select, SimulatedBadge, Stat, StatusChip, Table, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Finance() {
  const tb = useApi<any>('/ledger/trial-balance');
  const rec = useApi<any>('/ledger/reconciliation');
  const [status, setStatus] = useState('');
  const pays = useApi<any[]>(`/payments${status ? `?status=${status}` : ''}`);
  const payouts = useApi<any[]>('/payouts');
  const [refund, setRefund] = useState<{ id: string; amount: string } | null>(null);
  const a = useAction();
  const reload = () => { tb.reload(); rec.reload(); pays.reload(); payouts.reload(); };
  if (!tb.data || !rec.data) return <Loading />;
  return (
    <>
      <PageHeader title="Finance" subtitle="Double-entry ledger, payments, refunds, payouts and reconciliation. The payment gateway is simulated." actions={<SimulatedBadge label="SIMULATED GATEWAY" />} />
      <div className="grid gap-4 md:grid-cols-4">
        <Stat label="Net collected" value={money(rec.data.netCollectedMinor)} />
        <Stat label="Payouts paid (net)" value={money(rec.data.payoutsNetMinor)} />
        <Stat label="Gateway clearing" value={money(rec.data.gatewayClearingMinor)} />
        <Stat label="Reconciliation" value={rec.data.matches ? <span className="text-success">Matches</span> : <span className="text-error">Mismatch</span>} hint={`${rec.data.unpostedPayments.length} unposted payment(s)`} />
      </div>
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Trial balance" actions={tb.data.balanced ? <Badge tone="success">Balanced</Badge> : <Badge tone="error">Out of balance</Badge>}>
          <Table rows={tb.data.rows} rowKey="code" columns={[
            { key: 'c', header: 'Account', render: (r) => <>{r.name}<div className="font-mono text-xs text-muted">{r.code}</div></> },
            { key: 't', header: 'Type', render: (r) => r.type },
            { key: 'd', header: 'Debit', render: (r) => money(r.debitMinor), className: 'text-right' },
            { key: 'cr', header: 'Credit', render: (r) => money(r.creditMinor), className: 'text-right' },
            { key: 'b', header: 'Balance', render: (r) => <b>{money(r.balanceMinor)}</b>, className: 'text-right' },
          ]} />
          <div className="mt-2 flex justify-end gap-6 text-sm font-medium"><span>Dr {money(tb.data.totalDebitMinor)}</span><span>Cr {money(tb.data.totalCreditMinor)}</span></div>
        </Card>
        <Card title="Affiliate payouts">
          <Table rows={payouts.data} empty="No payout requests." columns={[
            { key: 'a', header: 'Affiliate', render: (r) => `${r.affiliate.user.fullName} (${r.affiliate.code})` },
            { key: 'm', header: 'To', render: (r) => <>{r.method}<div className="font-mono text-xs text-muted">{r.destination}</div></> },
            { key: 'n', header: 'Net (tax)', render: (r) => <>{money(r.netMinor)}<div className="text-xs text-muted">{money(r.withholdingMinor)} withheld</div></> },
            { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
            { key: 'x', header: '', render: (r) => <div className="flex flex-wrap gap-1">{nextStates(PayoutStatus, r.status as PayoutStatusT).map((s) => <Button key={s} variant={['rejected', 'failed'].includes(s) ? 'ghost' : 'secondary'} busy={a.busy} onClick={() => a.run(async () => { await api.post(`/payouts/${r.id}/status`, { to: s }); reload(); })}>{s}</Button>)}</div> },
          ]} />
        </Card>
      </div>
      <Card title="Payments" className="mt-6" actions={<Select className="w-48" value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: '', label: 'All' }, 'pending', 'succeeded', 'failed', 'partially_refunded', 'refunded']} />}>
        <Table rows={pays.data} columns={[
          { key: 'r', header: 'Reference', render: (r) => <span className="font-mono text-xs">{r.reference}</span> },
          { key: 'p', header: 'Purpose', render: (r) => r.purpose.replace(/_/g, ' ') },
          { key: 'a', header: 'Amount', render: (r) => <>{money(r.amountMinor)}{r.refundedMinor > 0 && <div className="text-xs text-warning">−{money(r.refundedMinor)}</div>}</> },
          { key: 'm', header: 'Method', render: (r) => r.method },
          { key: 'd', header: 'Date', render: (r) => fmtDate(r.createdAt) },
          { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
          {
            key: 'x',
            header: '',
            render: (r) =>
              ['succeeded', 'partially_refunded'].includes(r.status) ? (
                refund?.id === r.id ? (
                  <RefundForm paymentId={r.id} initial={refund?.amount ?? ''} onDone={() => { setRefund(null); reload(); }} />
                ) : <Button variant="ghost" onClick={() => setRefund({ id: r.id, amount: String((r.amountMinor - r.refundedMinor) / 100) })}>Refund…</Button>
              ) : null,
          },
        ]} />
      </Card>
    </>
  );
}

function RefundForm({ paymentId, initial, onDone }: { paymentId: string; initial: string; onDone: () => void }) {
  const [amount, setAmount] = useState(initial);
  const [reason, setReason] = useState('');
  const a = useAction();
  return (
    <form className="flex flex-wrap gap-1" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api.post(`/payments/${paymentId}/refunds`, { amountMinor: Math.round(+amount * 100), reason }); onDone(); }); }}>
      <Input type="number" className="w-24" placeholder="BDT" required value={amount} onChange={(e) => setAmount(e.target.value)} />
      <Input className="w-36" placeholder="Reason" required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button busy={a.busy}>Refund</Button>
      {a.error && <span className="w-full text-xs text-error">{a.error}</span>}
    </form>
  );
}
