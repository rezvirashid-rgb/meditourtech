'use client';
import { Alert, Badge, Card, Empty, Loading, PageHeader } from '@/components/ui';
import { useApi } from '@/lib/hooks';

type Node = { code: string; name: string; category: string; approved: boolean; level: number; convertedLeads: number; children: Node[] };

function Tree({ nodes }: { nodes: Node[] }) {
  return (
    <ul className="ml-4 space-y-2 border-l border-line pl-4">
      {nodes.map((n) => (
        <li key={n.code}>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <b>{n.name}</b> <span className="text-xs text-muted">{n.code} · level {n.level} · {n.category.replace(/_/g, ' ')}</span>
            {!n.approved && <Badge tone="warning">awaiting approval</Badge>}
            <Badge>{n.convertedLeads} converted</Badge>
          </div>
          {n.children.length > 0 && <Tree nodes={n.children} />}
        </li>
      ))}
    </ul>
  );
}

export default function Network() {
  const n = useApi<{ code: string; children: Node[] }>('/affiliates/me/network');
  return (
    <>
      <PageHeader title="Network" subtitle="Partners who joined with your code. Relationships are approved by our team before they count." />
      <Alert>You earn an upline share only when a partner in your approved network refers a patient who pays for a service. Recruiting partners earns nothing by itself.</Alert>
      <Card className="mt-4">{!n.data ? <Loading /> : n.data.children.length ? <Tree nodes={n.data.children} /> : <Empty>No partners have joined with your code yet.</Empty>}</Card>
    </>
  );
}
