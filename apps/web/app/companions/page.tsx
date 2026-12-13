'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { HeartHandshake, Leaf, PhoneCall, ShieldCheck } from 'lucide-react';
import { PageHero } from '@/components/garden/page-hero';
import { Bloom, Reveal } from '@/components/journey';
import { Footer, PublicNav } from '@/components/shell';
import { COMPANION } from '@/lib/companion-copy';
import { usePrefs } from '@/lib/lang';

const KEY = 'rc-companion-list';

export default function CompanionsPage() {
  const { lang } = usePrefs();
  const t = COMPANION[lang];
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); if (Array.isArray(v)) setDone(v); } catch {} }, []);
  const toggle = (id: string) => {
    const next = done.includes(id) ? done.filter((x) => x !== id) : [...done, id];
    setDone(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  };
  const ready = t.list.filter((x) => done.includes(x.id)).length;

  return (
    <div lang={lang}>
      <PublicNav />
      <PageHero title={t.title} lead={t.lead} bloom={1} />
      <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
        <div className="lg:grid lg:grid-cols-[1fr_22rem] lg:gap-14">
          <ol className="space-y-14">
            {t.parts.map((p, i) => (
              <li key={p.id} id={p.id}>
                <Reveal>
                  <div className="flex items-center gap-4">
                    <Bloom progress={0.45 + i * 0.27} className="h-14 w-14 shrink-0" />
                    <div><h2 className="text-2xl font-semibold text-navy md:text-3xl">{p.title}</h2><p className="text-muted">{p.line}</p></div>
                  </div>
                  <div className="mt-5 grid gap-4 md:grid-cols-[3fr_2fr]">
                    <div className="rounded-3xl border border-line bg-white p-5 md:p-6">
                      <h3 className="flex items-center gap-2 font-semibold text-navy"><HeartHandshake aria-hidden className="h-5 w-5 text-teal" />{t.helpLabel}</h3>
                      <ul className="mt-3 list-disc space-y-2.5 pl-5 text-sm leading-relaxed marker:text-turquoise">{p.help.map((x) => <li key={x}>{x}</li>)}</ul>
                    </div>
                    <div className="rounded-3xl bg-turquoise-100 p-5 md:p-6">
                      <h3 className="flex items-center gap-2 font-semibold text-navy"><Leaf aria-hidden className="h-5 w-5 text-teal" />{t.selfLabel}</h3>
                      <ul className="mt-3 list-disc space-y-2.5 pl-5 text-sm leading-relaxed marker:text-turquoise">{p.self.map((x) => <li key={x}>{x}</li>)}</ul>
                    </div>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>

          <aside className="mt-14 space-y-4 lg:mt-0">
            <section aria-labelledby="my-list" className="rounded-3xl border border-line bg-white p-5 lg:sticky lg:top-24">
              <div className="flex items-start justify-between gap-3">
                <h2 id="my-list" className="text-lg font-semibold text-navy">{t.listTitle}</h2>
                <Bloom progress={0.2 + (ready / t.list.length) * 0.8} className="h-12 w-12 shrink-0" />
              </div>
              <p className="mt-1 text-sm text-muted">{t.listLead}</p>
              <ul className="mt-3">
                {t.list.map((x) => (
                  <li key={x.id}><label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl py-2 text-sm"><input type="checkbox" checked={done.includes(x.id)} onChange={() => toggle(x.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-teal" /><span><span className={done.includes(x.id) ? 'text-muted' : ''}>{x.text}</span>{x.hint && <span className="block text-xs text-muted">{x.hint}</span>}</span></label></li>
                ))}
              </ul>
              <p className="mt-2 border-t border-line pt-3 text-sm font-medium text-teal" role="status">{t.listDone(ready, t.list.length)}</p>
            </section>
          </aside>
        </div>

        <div className="mt-14 grid gap-4 md:grid-cols-2">
          <section className="rounded-3xl border border-coral/40 bg-coral/10 p-6"><h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><PhoneCall aria-hidden className="h-5 w-5 text-[#B8452F]" />{t.urgentTitle}</h2><p className="mt-2 text-sm leading-relaxed">{t.urgent}</p></section>
          <section className="rounded-3xl border border-line bg-white p-6"><h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><ShieldCheck aria-hidden className="h-5 w-5 text-teal" />{t.privacyTitle}</h2><p className="mt-2 text-sm leading-relaxed">{t.privacy}</p></section>
        </div>
        <section className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-navy p-6 text-white md:p-8">
          <div><h2 className="text-xl font-semibold">{t.next}</h2><p className="mt-1 text-sm text-white/85">{t.nextLead}</p></div>
          <div className="flex flex-wrap gap-2"><Link href="/hospitals" className="inline-flex min-h-11 items-center rounded-xl bg-white px-5 text-sm font-medium text-teal">{t.hospitals}</Link><Link href="/doctors" className="inline-flex min-h-11 items-center rounded-xl border border-white/40 px-5 text-sm font-medium">{t.doctors}</Link></div>
        </section>
      </div>
      <Footer />
    </div>
  );
}
