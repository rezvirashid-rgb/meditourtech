'use client';
import { useState } from 'react';
import { Alert, Badge, Button, Card, Field, Json, Loading, PageHeader, Select, SimulatedBadge, Stat, StatusChip, Table, Textarea, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(4)}`;

export default function AiControlCentre() {
  const usage = useApi<any>('/ai/usage');
  const agents = useApi<any[]>('/ai/agents');
  const approvals = useApi<any[]>('/ai/approvals');
  const [filter, setFilter] = useState('');
  const runs = useApi<any[]>(`/ai/runs${filter ? `?agentKey=${filter}` : ''}`);
  const [run, setRun] = useState<any>(null);
  const [edit, setEdit] = useState<any>(null);
  const a = useAction();
  if (!usage.data || !agents.data) return <Loading />;
  const u = usage.data;
  const totals = (u.byAgent as any[]).reduce((s, r) => ({ runs: s.runs + r._count._all, cost: s.cost + (r._sum.costMicroUsd ?? 0), tokens: s.tokens + (r._sum.inputTokens ?? 0) + (r._sum.outputTokens ?? 0) }), { runs: 0, cost: 0, tokens: 0 });
  const reviews = (u.reviews as any[]).reduce<Record<string, number>>((m, r) => ((m[r.reviewOutcome] = (m[r.reviewOutcome] ?? 0) + r._count._all), m), {});
  return (
    <>
      <PageHeader title="AI control centre" subtitle="Department agents, human approvals, runs, reviews and cost." actions={<Badge tone={u.simulated ? 'warning' : 'success'}>Provider: {u.provider}</Badge>} />
      {u.simulated && <Alert tone="warning">AI is running in simulated mode (deterministic outputs, no external calls). Set AI_PROVIDER=anthropic and provide an ANTHROPIC_API_KEY to use Claude.</Alert>}
      <div className="mt-4 grid gap-4 md:grid-cols-5">
        <Stat label="Agent runs" value={totals.runs} />
        <Stat label="Tokens" value={totals.tokens.toLocaleString()} />
        <Stat label="Cost" value={usd(totals.cost)} />
        <Stat label="Awaiting approval" value={u.pendingApprovals} />
        <Stat label="Clinician reviews" value={`${reviews.accepted ?? 0}✓ ${reviews.edited ?? 0}✎ ${reviews.rejected ?? 0}✗`} hint="accepted / edited / rejected" />
      </div>
      <Alert tone="error">{a.error}</Alert>

      <Card title="Approval queue" className="mt-6">
        <Table rows={approvals.data} empty="Nothing waiting for approval." columns={[
          { key: 'd', header: 'Requested', render: (r) => fmtDate(r.createdAt) },
          { key: 'a', header: 'Agent / department', render: (r) => <>{r.run.agentKey}<div className="text-xs text-muted">{r.department}</div></> },
          { key: 't', header: 'Action', render: (r) => <><Badge>{r.tool}</Badge><div className="mt-1 text-xs">{r.summary}</div></> },
          { key: 'x', header: '', render: (r) => <div className="flex gap-1"><Button busy={a.busy} onClick={() => a.run(async () => { await api.post(`/ai/approvals/${r.id}/decide`, { decision: 'approved' }); approvals.reload(); usage.reload(); })}>Approve</Button><Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.post(`/ai/approvals/${r.id}/decide`, { decision: 'rejected' }); approvals.reload(); usage.reload(); })}>Reject</Button></div> },
        ]} />
      </Card>

      <Card title="Department agents" className="mt-6">
        <Table rows={agents.data} rowKey="key" columns={[
          { key: 'n', header: 'Agent', render: (r) => <><div className="font-medium">{r.name}</div><div className="text-xs text-muted">{r.department} · phase {r.phase} · prompt v{r.promptVersion}</div></> },
          { key: 'd', header: 'Purpose', render: (r) => <span className="text-xs">{r.description}</span> },
          { key: 't', header: 'Tools', render: (r) => <div className="flex flex-wrap gap-1">{r.tools.map((t: string) => <Badge key={t} tone={r.approvalTools.includes(t) ? 'warning' : 'info'}>{t}</Badge>)}</div> },
          { key: 'm', header: 'Model / effort', render: (r) => <span className="text-xs">{r.model}<br />{r.effort} · {r.autonomy.replace(/_/g, ' ')}</span> },
          { key: 'e', header: 'Enabled', render: (r) => <Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.patch(`/ai/agents/${r.key}`, { enabled: !r.enabled }); agents.reload(); })}>{r.enabled ? 'On' : 'Off'}</Button> },
          { key: 'x', header: '', render: (r) => <Button variant="secondary" onClick={() => setEdit({ key: r.key, name: r.name, effort: r.effort, autonomy: r.autonomy, systemPrompt: r.systemPrompt })}>Configure</Button> },
        ]} />
        <p className="mt-2 text-xs text-muted">Orange tools pause for human approval. Agents can never sign prescriptions, diagnose, approve loans or insurance, release money, or decide that a patient must travel.</p>
      </Card>

      {edit && (
        <Card title={`Configure ${edit.name}`} className="mt-6">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Effort"><Select value={edit.effort} onChange={(e) => setEdit({ ...edit, effort: e.target.value })} options={['low', 'medium', 'high', 'xhigh', 'max']} /></Field>
            <Field label="Autonomy"><Select value={edit.autonomy} onChange={(e) => setEdit({ ...edit, autonomy: e.target.value })} options={['suggest', 'act_with_approval', 'autonomous_low_risk']} /></Field>
            <div className="md:col-span-2"><Field label="System prompt" hint="Saving creates a new prompt version; the shared safety rules are always appended."><Textarea value={edit.systemPrompt} onChange={(e) => setEdit({ ...edit, systemPrompt: e.target.value })} className="min-h-48 font-mono text-xs" /></Field></div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button busy={a.busy} onClick={() => a.run(async () => { await api.patch(`/ai/agents/${edit.key}`, { effort: edit.effort, autonomy: edit.autonomy, systemPrompt: edit.systemPrompt }); setEdit(null); agents.reload(); })}>Save new version</Button>
            <Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
          </div>
        </Card>
      )}

      <Card title="Recent runs" className="mt-6" actions={<Select className="w-56" value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: '', label: 'All agents' }, ...agents.data.map((g) => ({ value: g.key, label: g.name }))]} />}>
        <Table rows={runs.data} columns={[
          { key: 'd', header: 'When', render: (r) => <button className="text-teal" onClick={() => a.run(async () => setRun(await api.get(`/ai/runs/${r.id}`)))}>{fmtDate(r.createdAt)}</button> },
          { key: 'a', header: 'Agent', render: (r) => r.agentKey },
          { key: 't', header: 'Trigger', render: (r) => r.trigger },
          { key: 'p', header: 'Provider', render: (r) => <>{r.provider} {r.provider === 'simulated' && <SimulatedBadge />}</> },
          { key: 'tok', header: 'Tokens', render: (r) => `${r.inputTokens}/${r.outputTokens}` },
          { key: 'c', header: 'Cost', render: (r) => usd(r.costMicroUsd) },
          { key: 'rv', header: 'Review', render: (r) => (r.reviewOutcome ? <StatusChip status={r.reviewOutcome} /> : '—') },
          { key: 's', header: 'Status', render: (r) => <><StatusChip status={r.status} />{r.error && <div className="text-xs text-error">{r.error}</div>}</> },
        ]} />
      </Card>
      {run && <Card title={`Run ${run.id}`} className="mt-6" actions={<Button variant="ghost" onClick={() => setRun(null)}>Close</Button>}><Json value={run} /></Card>}
    </>
  );
}
