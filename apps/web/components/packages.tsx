'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { TEST_GROUPS, summarisePackage, toBdtMinor, type PackageAudience, type PackageFocus, type PackageSummary } from '@medtour/shared';
import { money } from '@/lib/api';
import { usePrefs } from '@/lib/lang';
import { PAGES } from '@/lib/pages-copy';
import { countryName } from '@/lib/types';

export interface PackageRow {
  id: string;
  name: string;
  priceMinMinor: number;
  priceMaxMinor: number;
  currency: string;
  lengthOfStayDays: number;
  inclusions: string[];
  exclusions?: string[];
  treatment: { slug: string; name: string };
  hospital: { slug: string; name: string; city: string; country: string };
}
type Row = PackageRow & { s: PackageSummary; bdt: number };
const MAX = 3;

const price = (p: PackageRow) => `${money(p.priceMinMinor, p.currency)}${p.priceMaxMinor > p.priceMinMinor ? ` – ${money(p.priceMaxMinor, p.currency)}` : ''}`;
const askHref = (p: PackageRow) => `/app/cases/new?${new URLSearchParams({ treatmentSlug: p.treatment.slug, title: `${p.name}, ${p.hospital.name}`, country: p.hospital.country })}`;

function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-navy">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={`min-h-11 rounded-full px-4 text-sm transition ${value === o.value ? 'bg-teal font-medium text-white' : 'border border-line bg-white text-charcoal hover:border-teal'}`}>{o.label}</button>
        ))}
      </div>
    </fieldset>
  );
}

/** Packages with filters, ordering and a side-by-side comparison of up to three. */
export function PackageExplorer({ packages, showHospital = false }: { packages: PackageRow[]; showHospital?: boolean }) {
  const { lang } = usePrefs();
  const c = PAGES[lang], t = c.pk;
  const [aud, setAud] = useState<'all' | PackageAudience>('all');
  const [focus, setFocus] = useState<'all' | PackageFocus>('all');
  const [order, setOrder] = useState<'low' | 'high'>('low');
  const [picked, setPicked] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);

  const rows = useMemo<Row[]>(() => packages.map((p) => ({ ...p, s: summarisePackage(p), bdt: Math.round(toBdtMinor(p.priceMinMinor, p.currency) / 10000) * 10000 })), [packages]);
  const auds = (['women', 'men'] as const).filter((a) => rows.some((r) => r.s.audience === a));
  const focuses = (['heart', 'cancer', 'genes', 'full_body'] as const).filter((f) => rows.some((r) => r.s.focus.includes(f)));
  const shown = rows
    .filter((r) => (aud === 'all' || r.s.audience === aud || r.s.audience === 'anyone') && (focus === 'all' || r.s.focus.includes(focus)))
    .sort((a, b) => (order === 'low' ? 1 : -1) * (a.bdt - b.bdt));
  const chosen = picked.map((id) => rows.find((r) => r.id === id)).filter((r): r is Row => !!r);
  const toggle = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length < MAX ? [...x, id] : x));
  useEffect(() => { if (chosen.length < 2) dialog.current?.close(); }, [chosen.length]);

  return (
    <div className={chosen.length ? 'pb-28' : ''}>
      <div className="grid gap-5 rounded-3xl border border-line bg-white p-4 md:p-6 lg:grid-cols-[auto_1fr_auto] lg:gap-10">
        {auds.length > 0 && <Chips label={t.who} value={aud} onChange={setAud} options={[{ value: 'all', label: c.audienceAll }, ...auds.map((a) => ({ value: a, label: c.audience[a] }))]} />}
        {focuses.length > 0 && <Chips label={t.what} value={focus} onChange={setFocus} options={[{ value: 'all', label: c.focusAll }, ...focuses.map((f) => ({ value: f, label: c.focus[f] }))]} />}
        <label className="block text-sm"><span className="mb-2 block font-medium text-navy">{t.sort}</span>
          <select value={order} onChange={(e) => setOrder(e.target.value as 'low' | 'high')} className="min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm"><option value="low">{t.low}</option><option value="high">{t.high}</option></select>
        </label>
        {focus !== 'all' && <p className="text-xs text-muted lg:col-span-3">{t.focusNote}</p>}
      </div>

      <p className="mt-5 text-sm text-muted" role="status">{t.count(shown.length, rows.length)}</p>
      {!shown.length && <div className="mt-3 rounded-3xl border border-dashed border-line p-8 text-center text-sm text-muted">{t.none} <button type="button" onClick={() => { setAud('all'); setFocus('all'); }} className="min-h-11 font-medium text-teal underline">{t.clear}</button></div>}

      <ul className="mt-3 grid items-start gap-4 md:grid-cols-2">
        {shown.map((p) => {
          const on = picked.includes(p.id), full = !on && picked.length >= MAX;
          return (
            <li key={p.id} className={`rounded-3xl border bg-white p-5 transition ${on ? 'border-teal ring-2 ring-teal/20' : 'border-line'}`}>
              {showHospital && <Link href={`/hospitals/${p.hospital.slug}`} className="text-sm font-medium text-teal hover:underline">{p.hospital.name}<span className="font-normal text-muted">, {countryName(p.hospital.country)}</span></Link>}
              <h3 className="text-lg font-semibold leading-snug text-navy" lang="en">{p.name}</h3>
              <p className="mt-0.5 text-sm text-muted">{c.audience[p.s.audience]}{p.lengthOfStayDays > 0 && ` · ${t.stay(p.lengthOfStayDays)}`}</p>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-3">
                <span className="text-2xl font-semibold text-navy">{price(p)}</span>
                {p.currency !== 'BDT' && <span className="text-sm text-muted">{t.about(money(p.bdt))}</span>}
              </div>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {TEST_GROUPS.filter((g) => p.s.groups.some((x) => x.group === g) || (g === 'heart' && p.s.focus.includes('heart'))).map((g) => <li key={g} className="rounded-full bg-turquoise-100 px-2.5 py-1 text-xs text-teal">{c.groups[g]}</li>)}
              </ul>
              <details className="group mt-3 border-t border-line pt-1">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-teal [&::-webkit-details-marker]:hidden">{t.see}<ChevronDown aria-hidden className="h-4 w-4 transition group-open:rotate-180" /></summary>
                <Included s={p.s} />
                {!!p.exclusions?.length && <p className="mt-3 text-sm text-muted">{t.notIncluded}: {p.exclusions.join(', ')}</p>}
              </details>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={askHref(p)} className="inline-flex min-h-11 items-center rounded-xl bg-teal px-4 text-sm font-medium text-white hover:bg-navy-700">{t.ask}</Link>
                <button type="button" aria-pressed={on} disabled={full} title={full ? t.full : undefined} onClick={() => toggle(p.id)} className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${on ? 'border-teal bg-turquoise-100 text-teal' : 'border-line text-navy hover:border-teal'}`}>{on ? <Check aria-hidden className="h-4 w-4" /> : <Plus aria-hidden className="h-4 w-4" />}<span>{on ? t.inCompare : t.compare}<span className="sr-only">: {p.name}</span></span></button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 max-w-3xl text-xs leading-relaxed text-muted">{t.fx}</p>

      {chosen.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 p-3 shadow-[0_-8px_30px_rgba(18,48,58,.12)] backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-sm font-medium text-navy" role="status">{t.bar(chosen.length)}{chosen.length === MAX && <span className="font-normal text-muted"> · {t.full}</span>}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPicked([])} className="min-h-11 rounded-xl px-3 text-sm text-muted hover:text-navy">{t.reset}</button>
              <button type="button" disabled={chosen.length < 2} onClick={() => dialog.current?.showModal()} className="min-h-11 rounded-xl bg-teal px-4 text-sm font-medium text-white disabled:opacity-40">{t.open}</button>
            </div>
          </div>
        </div>
      )}

      <dialog ref={dialog} aria-label={t.open} className="m-auto max-h-[92dvh] w-[min(72rem,calc(100vw-1rem))] max-w-none overflow-hidden rounded-3xl bg-white p-0 text-charcoal backdrop:bg-navy/60">
        <div className="flex max-h-[92dvh] flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-3"><h2 className="text-lg font-semibold text-navy">{t.open}</h2><button type="button" onClick={() => dialog.current?.close()} aria-label={t.close} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-soft"><X className="h-5 w-5" /></button></div>
          <div className="overflow-auto">
            <table className="w-full border-collapse text-left text-sm" style={{ minWidth: `${7 + chosen.length * 13}rem` }}>
              <thead className="sticky top-0 z-10 bg-white"><tr className="align-top"><td className="w-28 p-3 md:w-40" />{chosen.map((p) => <th key={p.id} scope="col" className="p-3 text-base font-semibold text-navy" lang="en">{p.name}</th>)}</tr></thead>
              <tbody className="[&_td]:p-3 [&_td]:align-top [&_th]:p-3 [&_th]:align-top [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted [&_tr]:border-t [&_tr]:border-line">
                <tr><th scope="row">{t.price}</th>{chosen.map((p) => <td key={p.id}><span className="text-lg font-semibold text-navy">{price(p)}</span>{p.currency !== 'BDT' && <span className="block text-xs text-muted">{t.about(money(p.bdt))}</span>}</td>)}</tr>
                {showHospital && <tr><th scope="row">{t.hospital}</th>{chosen.map((p) => <td key={p.id}>{p.hospital.name}, {countryName(p.hospital.country)}</td>)}</tr>}
                <tr><th scope="row">{t.forWhom}</th>{chosen.map((p) => <td key={p.id}>{c.audience[p.s.audience]}</td>)}</tr>
                {TEST_GROUPS.filter((g) => chosen.some((p) => p.s.groups.some((x) => x.group === g))).map((g) => (
                  <tr key={g}><th scope="row">{c.groups[g]}</th>{chosen.map((p) => { const items = p.s.groups.find((x) => x.group === g)?.items; return <td key={p.id}>{items ? <ul className="space-y-1" lang="en">{items.map((i) => <li key={i}>{i}</li>)}</ul> : <span className="text-muted">{t.dash}</span>}</td>; })}</tr>
                ))}
                {chosen.some((p) => p.s.unlisted > 0) && <tr><th scope="row" />{chosen.map((p) => <td key={p.id} className="text-muted">{p.s.unlisted > 0 && `+ ${t.more(p.s.unlisted)}`}</td>)}</tr>}
                <tr><td />{chosen.map((p) => <td key={p.id}><Link href={askHref(p)} className="inline-flex min-h-11 items-center rounded-xl bg-teal px-4 font-medium text-white">{t.ask}</Link></td>)}</tr>
              </tbody>
            </table>
            <p className="p-4 text-xs text-muted">{t.fx}</p>
          </div>
        </div>
      </dialog>
    </div>
  );
}

function Included({ s }: { s: PackageSummary }) {
  const { lang } = usePrefs();
  const c = PAGES[lang], t = c.pk;
  return (
    <div className="space-y-3 pb-2 text-sm">
      <p className="text-xs text-muted">{t.tests(s.listed)}{s.unlisted > 0 && ` + ${t.more(s.unlisted)}`}</p>
      {s.groups.map((g) => (
        <div key={g.group}>
          <div className="font-medium text-navy">{c.groups[g.group]}</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-charcoal marker:text-turquoise" lang="en">{g.items.map((i) => <li key={i}>{i}</li>)}</ul>
        </div>
      ))}
      {s.notes.length > 0 && <div className="rounded-2xl bg-soft p-3"><div className="font-medium text-navy">{t.note}</div><div lang="en">{s.notes.join(' ')}</div></div>}
    </div>
  );
}
