'use client';
import { useState } from 'react';
import { EmiCalculator } from '@/components/marketplace';
import { Alert, Button, Card, Field, Input, PageHeader, Select, StatusChip, Table, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Financing() {
  const apps = useApi<{ loans: any[] }>('/marketplace/applications/mine');
  const cases = useApi<any[]>('/cases?scope=mine');
  const [draft, setDraft] = useState<null | { productId: string; amountMinor: number; months: number; monthlyIncomeMinor: number }>(null);
  const [extra, setExtra] = useState({ employer: '', caseId: '', share: false });
  const a = useAction();
  return (
    <>
      <PageHeader title="Medical financing" subtitle="Indicative EMI estimates from partner banks. The bank makes every credit decision." />
      <EmiCalculator onApply={setDraft} />
      {draft && (
        <Card title="Loan application" className="mt-6">
          <div className="text-sm">{money(draft.amountMinor)} over {draft.months} months</div>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <Field label="Employer"><Input value={extra.employer} onChange={(e) => setExtra({ ...extra, employer: e.target.value })} /></Field>
            <Field label="For treatment case (optional)"><Select value={extra.caseId} onChange={(e) => setExtra({ ...extra, caseId: e.target.value })} options={[{ value: '', label: '—' }, ...(cases.data ?? []).map((c) => ({ value: c.id, label: `${c.reference} ${c.title}` }))]} /></Field>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={extra.share} onChange={(e) => setExtra({ ...extra, share: e.target.checked })} />Share my treatment documents with the bank</label>
          </div>
          <Button className="mt-3" busy={a.busy} onClick={() => a.run(async () => { await api.post('/financing/applications', { ...draft, employer: extra.employer || undefined, caseId: extra.caseId || undefined, shareRecords: extra.share }); setDraft(null); apps.reload(); }, 'Application sent to the bank.')}>Submit to bank</Button>
          <div className="mt-3"><Alert tone="error">{a.error}</Alert></div>
        </Card>
      )}
      <Alert tone="success">{a.ok}</Alert>
      <Card title="My loan applications" className="mt-6">
        <Table
          rows={apps.data?.loans}
          empty="No loan applications yet."
          columns={[
            { key: 'p', header: 'Product', render: (r) => <>{r.product.name}<div className="text-xs text-muted">{r.product.bank?.org?.name}</div></> },
            { key: 'amt', header: 'Amount', render: (r) => <>{money(r.amountMinor)}{r.approvedAmountMinor && <div className="text-xs text-success">Approved {money(r.approvedAmountMinor)}</div>}</> },
            { key: 'm', header: 'Months', render: (r) => r.months },
            { key: 'd', header: 'Applied', render: (r) => fmtDate(r.createdAt) },
            { key: 's', header: 'Status', render: (r) => <><StatusChip status={r.status} />{r.decisionNote && <div className="text-xs text-muted">{r.decisionNote}</div>}</> },
          ]}
        />
      </Card>
    </>
  );
}
