'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { InsuranceList } from '@/components/marketplace';
import { PayButton } from '@/components/pay';
import { Alert, Button, Card, Field, Input, PageHeader, StatusChip, Table, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

function Apply({ productId, done }: { productId: string; done: () => void }) {
  const [members, setMembers] = useState('1');
  const [share, setShare] = useState(false);
  const a = useAction();
  return (
    <Card title="Apply for this plan" className="mb-6">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Members covered"><Input type="number" min={1} max={10} value={members} onChange={(e) => setMembers(e.target.value)} className="w-28" /></Field>
        <label className="flex max-w-md items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={share} onChange={(e) => setShare(e.target.checked)} />Share my health records with the insurer for underwriting (you can revoke this at any time under Consent & privacy)</label>
        <Button busy={a.busy} onClick={() => a.run(async () => { await api.post('/insurance/applications', { productId, members: +members, shareRecords: share }); done(); })}>Submit application</Button>
      </div>
      <div className="mt-3"><Alert tone="error">{a.error}</Alert></div>
    </Card>
  );
}

function Page() {
  const sp = useSearchParams();
  const router = useRouter();
  const apps = useApi<{ insurance: any[] }>('/marketplace/applications/mine');
  const product = sp.get('product');
  return (
    <>
      <PageHeader title="Insurance" subtitle="Compare plans and apply. The insurer decides on cover and the final premium." />
      {product && <Apply productId={product} done={() => { router.replace('/app/patient/insurance'); apps.reload(); }} />}
      <Card title="My applications & policies" className="mb-6">
        <Table
          rows={apps.data?.insurance}
          empty="No applications yet."
          columns={[
            { key: 'p', header: 'Plan', render: (r) => <>{r.product.name}<div className="text-xs text-muted">{r.product.provider.org.name}</div></> },
            { key: 'm', header: 'Members', render: (r) => r.members },
            { key: 'prem', header: 'Premium', render: (r) => money(r.quotedPremiumMinor) },
            { key: 'd', header: 'Applied', render: (r) => fmtDate(r.createdAt) },
            { key: 's', header: 'Status', render: (r) => <><StatusChip status={r.status} />{r.decisionNote && <div className="text-xs text-muted">{r.decisionNote}</div>}</> },
            { key: 'a', header: '', render: (r) => (r.status === 'approved' ? <PayButton purpose="insurance_premium" purposeId={r.id} label="Pay premium" onPaid={apps.reload} /> : null) },
          ]}
        />
      </Card>
      <InsuranceList />
    </>
  );
}

export default function InsurancePage() {
  return <Suspense><Page /></Suspense>;
}
