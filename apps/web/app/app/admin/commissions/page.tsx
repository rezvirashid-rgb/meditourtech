'use client';
import { useState } from 'react';
import { QUALIFYING_EVENT_TYPES } from '@medtour/shared';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select, StatusChip, Table, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const pct = (bps?: number | null) => (bps == null ? '—' : `${bps / 100}%`);

export default function Commissions() {
  const [status, setStatus] = useState('pending');
  const list = useApi<any[]>(`/commissions${status ? `?status=${status}` : ''}`);
  const rules = useApi<any[]>('/commission-rules');
  const [sel, setSel] = useState<string[]>([]);
  const [pv, setPv] = useState({ affiliateCode: 'MTDEMO04', eventType: 'treatment', amount: '500000' });
  const [preview, setPreview] = useState<any>(null);
  const a = useAction();
  const decide = (to: 'approved' | 'rejected') => a.run(async () => { await api.post('/commissions/decide', { ids: sel, to }); setSel([]); list.reload(); });
  return (
    <>
      <PageHeader title="Commissions" subtitle="Created only from qualifying paid services. Finance approves; amounts become withdrawable after the refund hold." actions={<Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => { const r = await api.post<{ earned: number }>('/commissions/earn-due'); list.reload(); return r; }, 'Matured approved commissions moved to earned.')}>Run earn-due job</Button>} />
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      <Card className="mt-4" title="Commission ledger" actions={<Select className="w-40" value={status} onChange={(e) => { setStatus(e.target.value); setSel([]); }} options={[{ value: '', label: 'All' }, 'pending', 'approved', 'earned', 'paid', 'reversed', 'rejected']} />}>
        {status === 'pending' && (
          <div className="mb-3 flex gap-2">
            <Button disabled={!sel.length} busy={a.busy} onClick={() => decide('approved')}>Approve {sel.length || ''}</Button>
            <Button variant="ghost" disabled={!sel.length} busy={a.busy} onClick={() => decide('rejected')}>Reject</Button>
          </div>
        )}
        <Table rows={list.data} empty="No commissions." columns={[
          ...(status === 'pending' ? [{ key: 'sel', header: '', render: (r: any) => <input type="checkbox" aria-label="Select" checked={sel.includes(r.id)} onChange={() => setSel(sel.includes(r.id) ? sel.filter((x) => x !== r.id) : [...sel, r.id])} /> }] : []),
          { key: 'd', header: 'Created', render: (r) => fmtDate(r.createdAt) },
          { key: 'a', header: 'Partner', render: (r) => <>{r.affiliate.user.fullName}<div className="text-xs text-muted">{r.affiliate.code} · {r.affiliate.category.replace(/_/g, ' ')}</div></> },
          { key: 'e', header: 'Event', render: (r) => r.eventType.replace(/_/g, ' ') },
          { key: 'l', header: 'Level', render: (r) => (r.level === 0 ? 'Direct' : `Upline L${r.level}`) },
          { key: 'm', header: 'Amount', render: (r) => money(r.amountMinor, r.currency) },
          { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
        ]} />
      </Card>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card title="Rules" className="xl:col-span-2">
          <Table rows={rules.data} columns={[
            { key: 'n', header: 'Rule', render: (r) => <>{r.name}<div className="text-xs text-muted">priority {r.priority}{r.hospitalId ? ' · hospital-specific' : ''}{r.partnerCategory ? ` · ${r.partnerCategory}` : ''}</div></> },
            { key: 'e', header: 'Event', render: (r) => r.eventType },
            { key: 'b', header: 'Pool', render: (r) => (r.basis === 'flat' ? money(r.flatMinor) : pct(r.poolBps)) },
            { key: 'c', header: 'Cap', render: (r) => (r.capMinor ? money(r.capMinor) : '—') },
            { key: 's', header: 'Split by level', render: (r) => r.levelSplitsBps.map((b: number) => pct(b)).join(' / ') },
            { key: 'a', header: '', render: (r) => (r.active ? <Badge tone="success">active</Badge> : <Badge tone="warning">off</Badge>) },
          ]} />
        </Card>
        <Card title="Preview a commission">
          <div className="space-y-3">
            <Field label="Affiliate code"><Input value={pv.affiliateCode} onChange={(e) => setPv({ ...pv, affiliateCode: e.target.value })} /></Field>
            <Field label="Service"><Select value={pv.eventType} onChange={(e) => setPv({ ...pv, eventType: e.target.value })} options={[...QUALIFYING_EVENT_TYPES]} /></Field>
            <Field label="Amount (BDT)"><Input type="number" value={pv.amount} onChange={(e) => setPv({ ...pv, amount: e.target.value })} /></Field>
            <Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => setPreview(await api.post('/commission-rules/preview', { affiliateCode: pv.affiliateCode, eventType: pv.eventType, amountMinor: Math.round(+pv.amount * 100) })))}>Preview</Button>
          </div>
          {preview && (
            <div className="mt-4 text-sm">
              {preview.rule ? <div className="mb-2 text-xs text-muted">Rule: {preview.rule.name} · pool {money(preview.poolMinor)}</div> : <Alert tone="warning">No commission: {String(preview.reason ?? 'no matching rule').replace(/_/g, ' ')}</Alert>}
              <ul className="space-y-1">{(preview.lines ?? []).map((l: any, i: number) => <li key={i} className="flex justify-between"><span>{l.level === 0 ? 'Direct referrer' : `Upline level ${l.level}`}</span><b>{money(l.amountMinor)}</b></li>)}</ul>
              {preview.unallocatedMinor > 0 && <div className="mt-2 border-t border-line pt-2 text-xs text-muted">Unallocated (no eligible upline): {money(preview.unallocatedMinor)}</div>}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
