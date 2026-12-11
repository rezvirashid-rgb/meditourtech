'use client';
import { useState } from 'react';
import { Alert, Badge, Card, Field, Input, Loading, PageHeader, Stat } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';

const dhaka = (offset: number) => new Date(Date.now() + 6 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);
const short = (d: string) => new Date(`${d}T12:00:00+06:00`).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short' });

type Day = { date: string; grossMinor: number; consults: number };

/** Daily collected fees: one series, single brand hue, rounded data-ends, hover tooltip per bar. */
function DailyBars({ days }: { days: Day[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 200, pad = { l: 8, r: 8, t: 12, b: 24 };
  const max = Math.max(1, ...days.map((d) => d.grossMinor));
  const step = (W - pad.l - pad.r) / Math.max(1, days.length);
  const bw = Math.max(2, Math.min(18, step - 2));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const h = hover != null ? days[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Fees collected per day">
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--color-line, #E7E1D8)" />
        {days.map((d, i) => {
          const x = pad.l + i * step + (step - bw) / 2;
          const top = y(d.grossMinor);
          const bh = H - pad.b - top;
          const r = Math.min(4, bw / 2, bh);
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad.l + i * step} y={pad.t} width={step} height={H - pad.t - pad.b} fill="transparent" />
              {d.grossMinor > 0 && (
                <path d={`M${x},${H - pad.b} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${H - pad.b} Z`} fill="#0F6B6B" opacity={hover == null || hover === i ? 1 : 0.55} />
              )}
              {(i === 0 || i === days.length - 1 || (i % 7 === 0 && days.length - 1 - i >= 4)) && <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#4F6368">{short(d.date)}</text>}
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-0 rounded-lg border border-line bg-white px-3 py-2 text-xs shadow" style={{ left: `${Math.min(80, ((hover! + 0.5) / days.length) * 100)}%` }}>
          <div className="font-medium text-navy">{short(h.date)}</div>
          <div>{money(h.grossMinor)} · {h.consults} consult{h.consults === 1 ? '' : 's'}</div>
        </div>
      )}
    </div>
  );
}

export default function Earnings() {
  const [from, setFrom] = useState(dhaka(-29));
  const [to, setTo] = useState(dhaka(0));
  const e = useApi<any>(`/doctors/me/earnings?from=${from}&to=${to}`, [from, to]);
  const x = e.data;
  return (
    <>
      <PageHeader title="Earnings" subtitle="Consultation fees from completed visits" />
      <div className="mb-4 flex flex-wrap gap-3">
        <Field label="From"><Input type="date" value={from} onChange={(ev) => setFrom(ev.target.value)} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(ev) => setTo(ev.target.value)} /></Field>
      </div>
      <Alert tone="error">{e.error}</Alert>
      {!x ? <Loading /> : (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            <Stat label="Consults completed" value={x.consultsCompleted} hint={`${x.noShows} no-show · ${x.cancellations} cancelled`} />
            <Stat label="Collected online" value={money(x.onlineMinor)} hint={`Platform fee ${x.platformFeeBps / 100}%: ${money(x.platformFeeMinor)}`} />
            <Stat label="Collected at chamber" value={money(x.chamberMinor)} hint="Cash recorded by you or your assistant" />
            <Stat label="Net to you" value={money(x.netMinor)} hint={x.unpaidCompleted ? `${x.unpaidCompleted} completed visit(s) unpaid` : undefined} />
          </div>
          <Card className="mt-6" title={`Fees collected per day, ${short(x.from)} – ${short(x.to)} (BDT)`}>
            <DailyBars days={x.daily} />
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-teal">Show as table</summary>
              <table className="mt-2 w-full text-sm">
                <thead><tr className="text-left text-xs text-muted"><th className="py-1">Date</th><th>Consults</th><th className="text-right">Collected</th></tr></thead>
                <tbody>{x.daily.filter((d: Day) => d.consults).map((d: Day) => <tr key={d.date} className="border-t border-line/60"><td className="py-1">{short(d.date)}</td><td>{d.consults}</td><td className="text-right">{money(d.grossMinor)}</td></tr>)}</tbody>
              </table>
            </details>
          </Card>
          <Card className="mt-6" title={<span className="flex items-center gap-2">Settlement <Badge tone="warning">{x.settlement.status}</Badge></span>}>
            <p className="text-sm text-muted">{x.settlement.note}</p>
          </Card>
        </>
      )}
    </>
  );
}
