'use client';
import { useState } from 'react';
import { Alert, Button, Card, Field, Input, Loading, PageHeader, Select, Stat, StatusChip, Table, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Wallet() {
  const w = useApi<any>('/affiliates/me/wallet');
  const [f, setF] = useState({ method: 'bkash', destination: '' });
  const a = useAction();
  if (!w.data) return <Loading />;
  const x = w.data;
  return (
    <>
      <PageHeader title="Wallet" subtitle={`Commissions move from pending → approved → earned (after the refund window) → paid. ${x.withholdingPercent}% tax is withheld on each payout.`} />
      <div className="grid gap-4 md:grid-cols-5">
        <Stat label="Pending" value={money(x.pendingMinor)} />
        <Stat label="Approved" value={money(x.approvedMinor)} />
        <Stat label="Earned" value={money(x.earnedMinor)} />
        <Stat label="Paid out" value={money(x.paidMinor)} />
        <Stat label="Reversed" value={money(x.reversedMinor)} hint="Refunded services" />
      </div>
      <Card title="Withdraw" className="mt-6">
        <div className="text-sm">Available: <b>{money(x.availableToWithdrawMinor)}</b> · minimum {money(x.minimumPayoutMinor)}</div>
        <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api.post('/affiliates/me/payouts', f); w.reload(); }, 'Withdrawal requested. Finance will process it.'); }}>
          <Field label="Method"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} options={[{ value: 'bkash', label: 'bKash' }, { value: 'nagad', label: 'Nagad' }, { value: 'bank', label: 'Bank account' }]} /></Field>
          <Field label={f.method === 'bank' ? 'Account number' : 'Wallet number'}><Input required minLength={6} value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })} /></Field>
          <Button busy={a.busy} disabled={x.availableToWithdrawMinor < x.minimumPayoutMinor}>Request withdrawal</Button>
        </form>
        <div className="mt-3"><Alert tone="error">{a.error}</Alert><Alert tone="success">{a.ok}</Alert></div>
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Commissions">
          <Table rows={x.commissions} empty="No commissions yet." columns={[
            { key: 'd', header: 'Date', render: (r) => fmtDate(r.createdAt) },
            { key: 'e', header: 'Service', render: (r) => r.eventType.replace(/_/g, ' ') },
            { key: 'l', header: 'Level', render: (r) => (r.level === 0 ? 'Direct' : `Upline L${r.level}`) },
            { key: 'a', header: 'Amount', render: (r) => money(r.amountMinor, r.currency) },
            { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
          ]} />
        </Card>
        <Card title="Payouts">
          <Table rows={x.payouts} empty="No payouts yet." columns={[
            { key: 'd', header: 'Requested', render: (r) => fmtDate(r.createdAt) },
            { key: 'g', header: 'Gross', render: (r) => money(r.amountMinor) },
            { key: 't', header: 'Tax withheld', render: (r) => money(r.withholdingMinor) },
            { key: 'n', header: 'Net', render: (r) => money(r.netMinor) },
            { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
          ]} />
        </Card>
      </div>
    </>
  );
}
