'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, BadgeCheck, Building2, CalendarCheck, FileLock2, Globe2, HeartPulse, Search, ShieldCheck, Sparkles, Stethoscope, Wallet } from 'lucide-react';
import { DESTINATIONS } from '@medtour/shared';
import { Footer, LogoMark, PublicNav } from '@/components/shell';
import { Bloom, Reveal, useScrollProgress } from '@/components/journey';
import { COPY, type Lang } from '@/lib/home-copy';
import { useApi } from '@/lib/hooks';

const ICONS = [HeartPulse, Stethoscope, Globe2, Wallet, Building2, CalendarCheck, Sparkles];

export default function Home() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [lang, setLang] = useState<Lang>('en');
  useEffect(() => {
    try {
      const v = localStorage.getItem('rc-lang');
      if (v === 'bn' || v === 'en') setLang(v);
    } catch {}
  }, []);
  const pick = (l: Lang) => {
    setLang(l);
    try { localStorage.setItem('rc-lang', l); } catch {}
  };
  const t = COPY[lang];
  const specialties = useApi<{ specialty: string; count: number }[]>('/doctors/specialties');
  const treatments = useApi<{ slug: string; name: string; specialty: string; _count: { packages: number } }[]>('/treatments');
  const [ref, progress] = useScrollProgress<HTMLElement>();
  const active = Math.min(6, Math.round(progress * 6));

  return (
    <div lang={lang}>
      <PublicNav />

      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-teal via-teal to-navy-700 text-white">
        <div aria-hidden className="drift absolute -left-24 top-10 h-72 w-72 rounded-full bg-turquoise/30 blur-3xl" />
        <div aria-hidden className="drift absolute -right-20 bottom-0 h-80 w-80 rounded-full bg-coral/20 blur-3xl [animation-delay:-5s]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 md:grid-cols-[1.2fr_1fr] md:py-24">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs"><BadgeCheck className="h-4 w-4 text-mint" /> {t.badge}</span>
              <div className="inline-flex rounded-full bg-white/10 p-0.5 text-xs" role="group" aria-label="Language">
                {(['en', 'bn'] as const).map((l) => (
                  <button key={l} onClick={() => pick(l)} aria-pressed={lang === l} className={`rounded-full px-3 py-1 ${lang === l ? 'bg-white text-teal' : 'text-white/80 hover:text-white'}`}>{l === 'en' ? 'English' : 'বাংলা'}</button>
                ))}
              </div>
            </div>
            <h1 className="mt-6 text-4xl font-semibold leading-tight md:text-6xl">{t.h1a}<br /><span className="text-mint">{t.h1b}</span></h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/80">{t.lead}</p>
            <form
              className="mt-8 flex max-w-xl gap-2 rounded-2xl bg-white p-2 shadow-lg shadow-black/10"
              onSubmit={(e) => {
                e.preventDefault();
                router.push(`/doctors?q=${encodeURIComponent(q)}`);
              }}
            >
              <Search className="ml-2 mt-2.5 h-5 w-5 text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} className="min-w-0 flex-1 bg-transparent px-2 text-sm text-charcoal outline-none" aria-label={t.searchPh} />
              <button className="rounded-xl bg-coral px-5 py-2 text-sm font-medium text-white hover:brightness-95">{t.search}</button>
            </form>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              {specialties.data?.slice(0, 6).map((s) => (
                <Link key={s.specialty} href={`/doctors?specialty=${encodeURIComponent(s.specialty)}`} className="rounded-full border border-white/25 px-3 py-1 hover:bg-white/10">{s.specialty}</Link>
              ))}
            </div>
          </div>
          <div className="mx-auto w-56 sm:w-72 md:w-full md:max-w-sm" aria-hidden>
            <Bloom progress={1} className="breathe w-full drop-shadow-xl" />
          </div>
        </div>
        <svg aria-hidden viewBox="0 0 1440 60" preserveAspectRatio="none" className="relative block h-10 w-full text-soft md:h-14"><path fill="currentColor" d="M0 60V30C240 0 480 0 720 22s480 28 720 0v38z" /></svg>
      </section>

      {/* Healing journey */}
      <section ref={ref} className="mx-auto max-w-7xl px-4 py-14">
        <Reveal>
          <h2 className="max-w-2xl text-3xl font-semibold text-navy md:text-4xl">{t.jTitle}</h2>
          <p className="mt-3 max-w-2xl text-muted">{t.jLead}</p>
        </Reveal>
        <div className="mt-10 grid gap-8 md:grid-cols-[260px_1fr]">
          <div className="hidden md:block">
            <div className="sticky top-28 text-center">
              <Bloom progress={0.15 + 0.85 * progress} className="mx-auto w-52" />
              <div className="mt-3 text-sm font-medium text-teal" aria-live="polite">{active + 1} / 7 · {t.stages[active][0]}</div>
            </div>
          </div>
          <ol className="relative">
            <div aria-hidden className="absolute bottom-4 left-5 top-4 w-0.5 bg-line" />
            <div aria-hidden className="absolute left-5 top-4 w-0.5 bg-gradient-to-b from-turquoise to-coral transition-[height] duration-300" style={{ height: `calc((100% - 2rem) * ${progress})` }} />
            {t.stages.map(([title, body, cta, href], i) => {
              const Icon = ICONS[i];
              const done = i <= active;
              return (
                <li key={title} className="relative pb-8 pl-16 last:pb-0">
                  <span className={`absolute left-0 top-0 flex h-10 w-10 items-center justify-center rounded-full border-2 transition-colors duration-500 ${done ? 'border-teal bg-teal text-white' : 'border-line bg-white text-muted'}`}><Icon className="h-5 w-5" /></span>
                  <Reveal delay={60}>
                    <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
                      <div className="text-xs font-medium uppercase tracking-wide text-turquoise">{i + 1} / 7</div>
                      <h3 className="mt-1 text-lg font-semibold text-navy">{title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
                      {cta && <Link href={href} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-teal hover:underline">{cta} <ArrowRight className="h-4 w-4" /></Link>}
                    </div>
                  </Reveal>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="mt-10 text-center md:hidden">
          <Link href="/register" className="inline-flex rounded-xl bg-coral px-6 py-3 text-sm font-medium text-white">{t.begin}</Link>
        </div>
      </section>

      {/* Packages */}
      <section className="bg-turquoise-100/60">
        <div className="mx-auto max-w-7xl px-4 py-14">
          <Reveal>
            <h2 className="text-2xl font-semibold text-navy md:text-3xl">{t.tTitle}</h2>
            <p className="mt-1 text-sm text-muted">{t.tLead}</p>
          </Reveal>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {treatments.data?.filter((x) => x._count.packages > 0).slice(0, 8).map((x, i) => (
              <Reveal key={x.slug} delay={i * 70}>
                <Link href={`/treatments/${x.slug}`} className="group block h-full rounded-3xl border border-line bg-white p-5 transition hover:-translate-y-1 hover:border-teal hover:shadow-md">
                  <div className="text-xs text-teal">{x.specialty}</div>
                  <div className="mt-1 font-medium text-navy">{x.name}</div>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted">
                    {lang === 'bn' ? `${x._count.packages}${t.pk}` : `${x._count.packages} ${t.pk}`} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Destinations */}
      <section className="mx-auto max-w-7xl px-4 py-14">
        <Reveal><h2 className="text-2xl font-semibold text-navy md:text-3xl">{t.dTitle}</h2></Reveal>
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-5">
          {DESTINATIONS.filter((d) => d.code !== 'BD').map((d, i) => (
            <Reveal key={d.code} delay={i * 60}>
              <Link href={`/hospitals?country=${d.code}`} className="block rounded-3xl border border-line bg-white p-5 text-center transition hover:-translate-y-1 hover:border-teal">
                <Building2 className="mx-auto h-6 w-6 text-teal" />
                <div className="mt-2 font-medium text-navy">{d.name}</div>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Trust */}
      <section className="mx-auto grid max-w-7xl gap-6 px-4 pb-14 md:grid-cols-3">
        {[FileLock2, Stethoscope, ShieldCheck].map((Icon, i) => (
          <Reveal key={i} delay={i * 100}>
            <div className="h-full rounded-3xl border border-line bg-white p-6">
              <Icon className="h-6 w-6 text-teal" />
              <div className="mt-3 font-medium text-navy">{t.trust[i][0]}</div>
              <p className="mt-1 text-sm text-muted">{t.trust[i][1]}</p>
            </div>
          </Reveal>
        ))}
      </section>

      {/* Partner CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-4">
        <div className="flex flex-col items-start gap-4 rounded-3xl bg-gradient-to-r from-navy to-navy-700 p-8 text-white md:flex-row md:items-center">
          <LogoMark light className="h-12 w-12" />
          <div className="flex-1">
            <div className="text-xl font-semibold">{t.pTitle}</div>
            <p className="text-sm text-white/80">{t.pBody}</p>
          </div>
          <Link href="/partners" className="rounded-xl bg-white px-5 py-2 text-sm font-medium text-teal">{t.pBtn}</Link>
        </div>
      </section>
      <Footer />
    </div>
  );
}
