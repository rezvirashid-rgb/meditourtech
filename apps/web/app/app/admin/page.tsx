'use client';
import Link from 'next/link';
import { Card, Loading, PageHeader, Stat } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';

function Bars({ data }: { data: Record<string, number> }) {
  const max = Math.max(1, ...Object.values(data));
  return (
    <div className="space-y-1.5">
      {Object.entries(data).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
        <div key={k} className="flex items-center gap-2 text-xs">
          <span className="w-32 shrink-0 truncate capitalize text-muted">{k.replace(/_/g, ' ')}</span>
          <div className="h-2.5 flex-1 rounded-full bg-soft"><div className="h-2.5 rounded-full bg-teal" style={{ width: `${(v / max) * 100}%` }} /></div>
          <span className="w-10 text-right font-medium tabular-nums">{v}</span>
        </div>
      ))}
    </div>
  );
}

export default function AdminOverview() {
  const o = useApi<any>('/admin/overview');
  if (!o.data) return <Loading />;
  const x = o.data;
  const maxDay = Math.max(1, ...x.dailyPayments.map((d: any) => d.amountMinor));
  return (
    <>
      <PageHeader title="Operations overview" subtitle={`Last ${x.windowDays} days`} />
      <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Users" value={Object.values(x.users as Record<string, number>).reduce((s, n) => s + n, 0)} />
        <Stat label="Payments" value={x.payments.count} hint={money(x.payments.grossMinor)} />
        <Stat label="Platform revenue" value={money(x.platformRevenueMinor)} />
        <Stat label="Refunded" value={money(x.payments.refundedMinor)} />
        <Stat label="AI approvals waiting" value={<Link href="/app/admin/ai" className="text-teal">{x.queues.aiApprovals}</Link>} />
        <Stat label="Verifications waiting" value={<Link href="/app/admin/verifications" className="text-teal">{x.queues.verifications}</Link>} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Daily collections" className="lg:col-span-2">
          <div className="flex h-40 items-end gap-1" role="img" aria-label="Daily payment totals">
            {x.dailyPayments.map((d: any) => (
              <div key={d.date} className="group relative flex-1">
                <div className="rounded-t bg-turquoise hover:bg-teal" style={{ height: `${Math.max(2, (d.amountMinor / maxDay) * 150)}px` }} />
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-navy px-2 py-1 text-[10px] text-white group-hover:block">{d.date}: {money(d.amountMinor)} ({d.count})</div>
              </div>
            ))}
          </div>
          {!x.dailyPayments.length && <p className="text-sm text-muted">No payments in this window.</p>}
        </Card>
        <Card title="Queues">
          <ul className="space-y-2 text-sm">
            <li className="flex justify-between"><span>Open support tickets</span><Link href="/app/admin/tickets" className="font-medium text-teal">{x.queues.openTickets}</Link></li>
            <li className="flex justify-between"><span>Denied record access (30d)</span><Link href="/app/admin/audit" className="font-medium text-teal">{x.queues.deniedAccess30d}</Link></li>
            <li className="flex justify-between"><span>Pending commissions</span><Link href="/app/admin/commissions" className="font-medium text-teal">{money(x.commissionsByStatusMinor.pending ?? 0)}</Link></li>
          </ul>
        </Card>
        <Card title="Cases by status"><Bars data={x.casesByStatus} /></Card>
        <Card title="Appointments by status"><Bars data={x.appointmentsByStatus} /></Card>
        <Card title="Leads by status"><Bars data={x.leadsByStatus} /></Card>
        <Card title="Users by role"><Bars data={x.users} /></Card>
        <Card title="AI agent runs"><Bars data={x.agentRunsByAgent} /></Card>
        <Card title="Commissions (BDT)"><Bars data={Object.fromEntries(Object.entries(x.commissionsByStatusMinor as Record<string, number>).map(([k, v]) => [k, Math.round(v / 100)]))} /></Card>
      </div>
    </>
  );
}
