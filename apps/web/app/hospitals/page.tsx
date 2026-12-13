'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ArrowRight, Award, MapPin, Star } from 'lucide-react';
import { PageHero } from '@/components/garden/page-hero';
import { Footer, PublicNav } from '@/components/shell';
import { Alert, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { usePrefs } from '@/lib/lang';
import { PAGES } from '@/lib/pages-copy';
import { countryName, type HospitalCard } from '@/lib/types';

function List() {
  const { lang } = usePrefs();
  const t = PAGES[lang].hospitals;
  const sp = useSearchParams();
  const router = useRouter();
  const qs = new URLSearchParams();
  for (const k of ['specialty', 'accreditation', 'treatment', 'q']) if (sp.get(k)) qs.set(k, sp.get(k)!);
  const res = useApi<HospitalCard[]>(`/hospitals?${qs}`);
  const country = sp.get('country') ?? '';
  const set = (v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set('country', v);
    else p.delete('country');
    router.push(`/hospitals?${p}`, { scroll: false });
  };
  // only countries where there is a hospital to show
  const countries = [...new Set((res.data ?? []).map((h) => h.country))].sort();
  const shown = (res.data ?? []).filter((h) => !country || h.country === country).sort((a, b) => a.org.name.localeCompare(b.org.name));
  return (
    <>
      <PageHero title={t.title} lead={t.lead} bloom={0.65}>
        {countries.length > 1 && (
          <div role="group" aria-label={t.country} className="flex flex-wrap gap-2">
            {['', ...countries].map((c) => <button key={c} type="button" aria-pressed={country === c} onClick={() => set(c)} className={`min-h-11 rounded-full px-4 text-sm ${country === c ? 'bg-white font-medium text-navy' : 'bg-white/15 text-white hover:bg-white/25'}`}>{c ? countryName(c) : t.all}</button>)}
          </div>
        )}
      </PageHero>
      <div className="mx-auto max-w-7xl px-4 py-10">
        {res.loading && <Loading />}
        <Alert tone="error">{res.error}</Alert>
        {res.data && !shown.length && <div className="rounded-3xl border border-dashed border-line p-8 text-center text-sm text-muted">{t.none} <Link href="/hospitals" className="font-medium text-teal underline">{t.clear}</Link></div>}
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((h) => (
            <li key={h.id}>
              <Link href={`/hospitals/${h.slug}`} className="group flex h-full flex-col rounded-3xl border border-line bg-white p-6 transition hover:-translate-y-1 hover:border-teal hover:shadow-md motion-reduce:transform-none">
                <h2 className="text-xl font-semibold leading-snug text-navy">{h.org.name}</h2>
                <div className="mt-1 flex items-center gap-1.5 text-sm text-muted"><MapPin aria-hidden className="h-4 w-4 text-teal" />{h.city}, {countryName(h.country)}{h.rating > 0 && <span className="ml-2 flex items-center gap-1"><Star aria-hidden className="h-4 w-4 text-warning" />{h.rating.toFixed(1)}</span>}</div>
                <p className="mt-4 text-sm leading-relaxed text-charcoal" lang="en">{h.description}</p>
                {h.accreditations.length > 0 && <div className="mt-4 flex items-center gap-1.5 text-sm text-muted"><Award aria-hidden className="h-4 w-4 text-teal" />{h.accreditations.join(', ')}</div>}
                <div className="mt-auto flex items-center justify-between pt-6 text-sm"><span className="text-muted">{t.packages(h._count?.packages ?? 0)}</span><span className="inline-flex items-center gap-1.5 font-medium text-teal">{t.see}<ArrowRight aria-hidden className="h-4 w-4 transition group-hover:translate-x-1" /></span></div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export default function HospitalsPage() {
  const { lang } = usePrefs();
  return (
    <div lang={lang}>
      <PublicNav />
      <Suspense><List /></Suspense>
      <Footer />
    </div>
  );
}
