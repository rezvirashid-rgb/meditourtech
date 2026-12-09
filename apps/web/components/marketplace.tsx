'use client';
import { useState } from 'react';
import { CheckCircle2, Globe2 } from 'lucide-react';
import { Alert, Badge, Button, Card, Field, Input, LinkButton, Loading, Select, SimulatedBadge } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

type InsProduct = { id: string; name: string; type: string; coverageMinor: number; baseAnnualPremiumMinor: number; coverages: string[]; exclusions: string[]; minAge: number; maxAge: number; coversAbroad: boolean; provider: { org: { name: string } } };
type LoanProduct = { id: string; name: string; annualRatePercent: number; minAmountMinor: number; maxAmountMinor: number; minMonths: number; maxMonths: number; requirements: string[]; bank: { org: { name: string } } };
type Elig = { emiMinor: number; totalInterestMinor: number; totalPayableMinor: number; months: number; indicativeMaxPrincipalMinor: number; likelyAffordable: boolean; withinProductLimits: boolean; disclaimer: string; note: string };

export function InsuranceList({ applyHref = '/app/patient/insurance' }: { applyHref?: string }) {
  const p = useApi<InsProduct[]>('/insurance/products');
  const [age, setAge] = useState('35');
  const [quotes, setQuotes] = useState<Record<string, { eligible: boolean; indicativeAnnualPremiumMinor?: number; reason?: string }>>({});
  if (!p.data) return <Loading />;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {p.data.map((x) => (
        <Card key={x.id} title={x.name} actions={x.coversAbroad ? <Badge><Globe2 className="h-3 w-3" />Covers treatment abroad</Badge> : undefined}>
          <div className="text-xs text-muted">{x.provider.org.name} · {x.type.replace(/_/g, ' ')} · ages {x.minAge}–{x.maxAge}</div>
          <div className="mt-2 text-sm">Cover up to <b>{money(x.coverageMinor)}</b> · from {money(x.baseAnnualPremiumMinor)}/year</div>
          <ul className="mt-3 space-y-1 text-sm">{x.coverages.map((c) => <li key={c} className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-success" />{c}</li>)}</ul>
          {x.exclusions.length > 0 && <div className="mt-2 text-xs text-muted">Excludes: {x.exclusions.join(', ')}</div>}
          <div className="mt-4 flex items-end gap-2">
            <Field label="Your age"><Input type="number" value={age} onChange={(e) => setAge(e.target.value)} className="w-24" /></Field>
            <Button variant="secondary" onClick={async () => setQuotes({ ...quotes, [x.id]: await api.get(`/insurance/products/${x.id}/quote?age=${age}&members=1`) })}>Indicative quote</Button>
            <LinkButton href={`${applyHref}?product=${x.id}`}>Apply</LinkButton>
          </div>
          {quotes[x.id] && <div className="mt-3"><Alert tone={quotes[x.id].eligible ? 'success' : 'warning'}>{quotes[x.id].eligible ? `About ${money(quotes[x.id].indicativeAnnualPremiumMinor)} per year. The insurer sets the final premium.` : quotes[x.id].reason}</Alert></div>}
        </Card>
      ))}
    </div>
  );
}

export function EmiCalculator({ onApply }: { onApply?: (input: { productId: string; amountMinor: number; months: number; monthlyIncomeMinor: number }) => void }) {
  const p = useApi<LoanProduct[]>('/financing/products');
  const [f, setF] = useState({ productId: '', amount: '500000', months: '24', income: '80000', emi: '0' });
  const [r, setR] = useState<Elig | null>(null);
  const a = useAction();
  if (!p.data) return <Loading />;
  const productId = f.productId || p.data[0]?.id;
  const prod = p.data.find((x) => x.id === productId);
  const input = { productId, amountMinor: Math.round(+f.amount * 100), months: +f.months, monthlyIncomeMinor: Math.round(+f.income * 100), existingEmiMinor: Math.round(+f.emi * 100) };
  return (
    <Card title={<span className="flex items-center gap-2">Medical loan EMI calculator <SimulatedBadge label="INDICATIVE" /></span>}>
      <div className="grid gap-3 md:grid-cols-5">
        <Field label="Loan product"><Select value={productId} onChange={(e) => setF({ ...f, productId: e.target.value })} options={p.data.map((x) => ({ value: x.id, label: `${x.bank.org.name} — ${x.name} (${x.annualRatePercent}%)` }))} /></Field>
        <Field label="Amount (BDT)"><Input type="number" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Months"><Input type="number" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value })} /></Field>
        <Field label="Monthly income (BDT)"><Input type="number" value={f.income} onChange={(e) => setF({ ...f, income: e.target.value })} /></Field>
        <Field label="Existing EMIs (BDT)"><Input type="number" value={f.emi} onChange={(e) => setF({ ...f, emi: e.target.value })} /></Field>
      </div>
      {prod && <div className="mt-2 text-xs text-muted">Limits: {money(prod.minAmountMinor)}–{money(prod.maxAmountMinor)}, {prod.minMonths}–{prod.maxMonths} months. Needs: {prod.requirements.join(', ')}</div>}
      <div className="mt-3 flex gap-2">
        <Button busy={a.busy} onClick={() => a.run(async () => setR(await api.post<Elig>('/financing/eligibility', input)))}>Calculate</Button>
        {onApply && r && <Button variant="secondary" onClick={() => onApply(input)}>Apply with this bank</Button>}
      </div>
      <Alert tone="error">{a.error}</Alert>
      {r && (
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <div className="rounded-xl bg-soft p-3"><div className="text-xs text-muted">Monthly EMI</div><div className="text-lg font-semibold">{money(r.emiMinor)}</div></div>
          <div className="rounded-xl bg-soft p-3"><div className="text-xs text-muted">Total interest</div><div className="text-lg font-semibold">{money(r.totalInterestMinor)}</div></div>
          <div className="rounded-xl bg-soft p-3"><div className="text-xs text-muted">Indicative max loan</div><div className="text-lg font-semibold">{money(r.indicativeMaxPrincipalMinor)}</div></div>
          <div className="rounded-xl bg-soft p-3"><div className="text-xs text-muted">Affordability</div><div className={`text-lg font-semibold ${r.likelyAffordable && r.withinProductLimits ? 'text-success' : 'text-warning'}`}>{!r.withinProductLimits ? 'Outside limits' : r.likelyAffordable ? 'Likely' : 'Stretched'}</div></div>
          <p className="text-xs text-muted md:col-span-4">{r.disclaimer} {r.note}</p>
        </div>
      )}
    </Card>
  );
}

