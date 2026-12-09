'use client';
import Link from 'next/link';
import { Card, Loading, PageHeader, Stat, StatusChip, Table } from '@/components/ui';
import { useApi } from '@/lib/hooks';

export default function AgencyHome() {
  const o = useApi<any>('/agency/overview');
  const cases = useApi<any[]>('/cases');
  if (o.error) return <p className="text-sm text-error">{o.error}</p>;
  if (!o.data) return <Loading />;
  const L = o.data.pipeline.leads;
  const C = o.data.pipeline.cases;
  const sum = (x: Record<string, number>) => Object.values(x).reduce((s, n) => s + n, 0);
  return (
    <>
      <PageHeader title={o.data.agency.name} subtitle={`Licence ${o.data.agency.licenseNo ?? '—'}`} actions={<StatusChip status={o.data.agency.verification} />} />
      <div className="grid gap-4 md:grid-cols-5">
        <Stat label="Leads" value={sum(L)} />
        <Stat label="New" value={L.new ?? 0} />
        <Stat label="Converted" value={L.converted ?? 0} />
        <Stat label="Active cases" value={sum(C) - (C.closed ?? 0) - (C.cancelled ?? 0)} />
        <Stat label="Team" value={o.data.team.length} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Case pipeline" className="lg:col-span-2" actions={<Link href="/app/cases" className="text-sm text-teal">All cases</Link>}>
          <div className="mb-4 flex flex-wrap gap-2">{Object.entries(C).map(([s, n]) => <span key={s} className="rounded-full bg-soft px-3 py-1 text-xs">{s.replace(/_/g, ' ')}: <b>{n as number}</b></span>)}</div>
          <Table rows={cases.data?.slice(0, 8)} empty="No cases yet." columns={[{ key: 'r', header: 'Case', render: (r) => <Link className="text-teal" href={`/app/cases/${r.id}`}>{r.reference}</Link> }, { key: 'p', header: 'Patient', render: (r) => r.patient.user.fullName }, { key: 't', header: 'Treatment', render: (r) => r.title }, { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> }]} />
        </Card>
        <Card title="Team">
          <ul className="space-y-2 text-sm">{o.data.team.map((m: any) => <li key={m.id}><div className="font-medium">{m.fullName}</div><div className="text-xs text-muted">{m.title ?? m.orgRole} · {m.email}</div></li>)}</ul>
        </Card>
      </div>
    </>
  );
}
