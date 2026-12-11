'use client';
import { useState } from 'react';
import { ApplicationStatus, nextStates, type ApplicationStatusT } from '@medtour/shared';
import { Alert, Button, Card, Input, Loading, PageHeader, Stat, StatusChip, Table, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';

/** Insurer & bank portal: the partner, not Revibe Care, makes every underwriting / credit decision. */
export default function PartnerPortal() {
  const { me } = useSession();
  const q = useApi<{ insurance: any[]; loans: any[] }>('/marketplace/partner/applications');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const a = useAction();
  if (!q.data) return <Loading />;
  const isBank = me?.portal === 'bank';
  const rows = isBank ? q.data.loans : q.data.insurance;
  const decide = (id: string, to: string) => a.run(async () => { await api.post(isBank ? `/financing/applications/${id}/decide` : `/insurance/applications/${id}/decide`, { to, note: notes[id] || undefined }); q.reload(); });
  // Insurer policies become 'issued' only once the premium is paid; banks mark 'disbursed' themselves.
  const actions = (st: string) => nextStates(ApplicationStatus, st as ApplicationStatusT).filter((s) => s !== 'withdrawn' && s !== 'issued' && (isBank || s !== 'disbursed'));
  return (
    <>
      <PageHeader title={isBank ? 'Loan applications' : 'Insurance applications'} subtitle={`${me?.orgs[0]?.name ?? ''}. Documents are visible only where the applicant consented to share them.`} />
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <Stat label="New" value={rows.filter((r) => r.status === 'submitted').length} />
        <Stat label="Under review" value={rows.filter((r) => ['under_review', 'info_requested'].includes(r.status)).length} />
        <Stat label="Approved" value={rows.filter((r) => ['approved', 'issued', 'disbursed'].includes(r.status)).length} />
        <Stat label="Rejected" value={rows.filter((r) => r.status === 'rejected').length} />
      </div>
      <Alert tone="error">{a.error}</Alert>
      <Card>
        <Table
          rows={rows}
          empty="No applications yet."
          columns={[
            { key: 'd', header: 'Received', render: (r) => fmtDate(r.createdAt) },
            { key: 'p', header: 'Applicant', render: (r) => <>{r.patient?.user?.fullName ?? '—'}<div className="text-xs text-muted">{r.consentId ? 'Documents shared' : 'No document consent'}</div></> },
            { key: 'pr', header: 'Product', render: (r) => r.product.name },
            isBank
              ? { key: 'amt', header: 'Amount', render: (r) => <>{money(r.amountMinor)} / {r.months} mo<div className="text-xs text-muted">Income {money(r.monthlyIncomeMinor)}/mo{r.employer ? ` · ${r.employer}` : ''}</div></> }
              : { key: 'amt', header: 'Members / premium', render: (r) => `${r.members} · ${money(r.quotedPremiumMinor)}` },
            { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
            {
              key: 'x',
              header: 'Decision',
              render: (r) =>
                actions(r.status).length ? (
                  <div className="space-y-1">
                    <Input placeholder="Note to applicant" value={notes[r.id] ?? ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
                    <div className="flex flex-wrap gap-1">{actions(r.status).map((s) => <Button key={s} variant={s === 'rejected' ? 'ghost' : 'secondary'} busy={a.busy} onClick={() => decide(r.id, s)}>{s.replace(/_/g, ' ')}</Button>)}</div>
                  </div>
                ) : <span className="text-xs text-muted">{r.decisionNote ?? '—'}</span>,
            },
          ]}
        />
      </Card>
    </>
  );
}
