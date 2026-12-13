'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowDown, ArrowRight, FileLock2, HeartHandshake, MapPin, Search, ShieldCheck, Stethoscope } from 'lucide-react';
import { Footer, LogoMark, PublicNav } from '@/components/shell';
import { GardenWalk } from '@/components/garden/garden-walk';
import { Reveal } from '@/components/journey';
import { COPY } from '@/lib/home-copy';
import { useApi } from '@/lib/hooks';
import { usePrefs } from '@/lib/lang';
import { COMPANION } from '@/lib/companion-copy';
import { PAGES } from '@/lib/pages-copy';
import { countryName, type HospitalCard } from '@/lib/types';

export default function Home() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const { lang, who, setWho } = usePrefs();
  const t = COPY[lang];
  const treatments = useApi<{ slug: string; name: string; specialty: string; _count: { packages: number } }[]>('/treatments');
  const hospitals = useApi<HospitalCard[]>('/hospitals');

  return (
    <div lang={lang}>
      <PublicNav />

      <GardenWalk
        entrance={
          <div className="mx-auto w-full max-w-7xl px-4 text-white">
            <div className="max-w-xl">
              <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl md:text-6xl">{t.h1a}<br /><span className="text-mint">{t.h1b}</span></h1>
              <div role="group" aria-label={t.whoLabel} className="mt-6 inline-flex max-w-full gap-1 rounded-2xl bg-white/15 p-1 backdrop-blur">
                {(['patient', 'companion'] as const).map((w) => (
                  <button key={w} type="button" onClick={() => setWho(w)} aria-pressed={who === w} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-2.5 text-left text-[13px] font-medium leading-tight transition sm:px-4 sm:text-sm ${who === w ? 'bg-white text-navy' : 'text-white hover:bg-white/10'}`}>
                    {t[w]}
                  </button>
                ))}
              </div>
              <p className="mt-4 text-base leading-relaxed text-white/90 md:text-lg" aria-live="polite">{who === 'patient' ? t.leadPatient : t.leadCompanion}</p>
              <form
                className="mt-6 flex gap-2 rounded-2xl bg-white p-2 shadow-lg shadow-black/10"
                onSubmit={(e) => {
                  e.preventDefault();
                  router.push(`/doctors?q=${encodeURIComponent(q)}`);
                }}
              >
                <Search aria-hidden className="ml-2 mt-3 h-5 w-5 shrink-0 text-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} className="min-w-0 flex-1 bg-transparent px-1 text-sm text-charcoal outline-none" aria-label={t.searchPh} />
                <button className="min-h-11 rounded-xl bg-teal px-5 text-sm font-medium text-white hover:bg-navy-700">{t.search}</button>
              </form>
              <a href="#step-reach_out" onClick={(e) => { e.preventDefault(); document.getElementById('step-reach_out')?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }} className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-white hover:text-mint"><ArrowDown className="h-4 w-4" />{t.walk}</a>
            </div>
          </div>
        }
      />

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

      {/* Destinations: the hospitals we can actually show */}
      <section className="mx-auto max-w-7xl px-4 py-14">
        <Reveal><h2 className="text-2xl font-semibold text-navy md:text-3xl">{t.dTitle}</h2></Reveal>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {hospitals.data?.slice(0, 6).map((h, i) => (
            <Reveal key={h.id} delay={i * 60}>
              <Link href={`/hospitals/${h.slug}`} className="block h-full rounded-3xl border border-line bg-white p-6 transition hover:-translate-y-1 hover:border-teal">
                <div className="text-lg font-semibold text-navy">{h.org.name}</div>
                <div className="mt-1 flex items-center gap-1.5 text-sm text-muted"><MapPin aria-hidden className="h-4 w-4 text-teal" />{h.city}, {countryName(h.country)}</div>
                <div className="mt-4 text-sm text-teal">{PAGES[lang].hospitals.packages(h._count?.packages ?? 0)}</div>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Companions */}
      <section className="mx-auto max-w-7xl px-4 pb-14">
        <div className="flex flex-col items-start gap-5 rounded-3xl bg-turquoise-100 p-6 md:flex-row md:items-center md:p-10">
          <HeartHandshake aria-hidden className="h-12 w-12 shrink-0 text-teal" />
          <div className="flex-1"><h2 className="text-2xl font-semibold text-navy">{COMPANION[lang].title}</h2><p className="mt-2 max-w-2xl text-sm leading-relaxed">{COMPANION[lang].lead}</p></div>
          <Link href="/companions" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-teal px-5 text-sm font-medium text-white">{PAGES[lang].hospital.withBtn}<ArrowRight aria-hidden className="h-4 w-4" /></Link>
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
