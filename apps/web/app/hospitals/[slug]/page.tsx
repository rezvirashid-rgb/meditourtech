'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight, Award, BedDouble, CheckCircle2, Clock, HeartHandshake, Languages, MapPin } from 'lucide-react';
import { PageHero } from '@/components/garden/page-hero';
import { Bloom } from '@/components/journey';
import { PackageExplorer, type PackageRow } from '@/components/packages';
import { Footer, PublicNav } from '@/components/shell';
import { Alert, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { JOURNEY } from '@/lib/journey-copy';
import { usePrefs } from '@/lib/lang';
import { PAGES } from '@/lib/pages-copy';
import { countryName, type HospitalCard } from '@/lib/types';

/** The part of the journey that happens with a hospital. */
const HERE = ['choose', 'prepare', 'treatment', 'recover'];

export default function HospitalPage() {
  const { slug } = useParams<{ slug: string }>();
  const { lang, who } = usePrefs();
  const t = PAGES[lang].hospital;
  const j = JOURNEY[lang];
  const h = useApi<HospitalCard & { packages: Omit<PackageRow, 'hospital'>[] }>(`/hospitals/${slug}`);
  if (!h.data) return <><PublicNav />{h.error ? <div className="mx-auto max-w-3xl p-8"><Alert tone="error">{h.error}</Alert></div> : <Loading />}</>;
  const x = h.data;
  const hospital = { slug: x.slug, name: x.org.name, city: x.city, country: x.country };
  const steps = j.stages.map((s, i) => ({ ...s, n: i + 1 })).filter((s) => HERE.includes(s.id));
  return (
    <div lang={lang}>
      <PublicNav />
      <PageHero eyebrow={<Link href="/hospitals" className="inline-flex min-h-11 items-center hover:underline">{t.back}</Link>} title={x.org.name} lead={<span lang="en">{x.description}</span>}>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/90">
          <span className="flex items-center gap-1.5"><MapPin aria-hidden className="h-4 w-4" />{x.city}, {countryName(x.country)}</span>
          {x.beds && <span className="flex items-center gap-1.5"><BedDouble aria-hidden className="h-4 w-4" />{x.beds} {t.beds}</span>}
          {x.rating > 0 && <span className="flex items-center gap-1.5"><Clock aria-hidden className="h-4 w-4" />Typical reply in {x.responseHours} hours</span>}
          {x.languages.length > 0 && <span className="flex items-center gap-1.5"><Languages aria-hidden className="h-4 w-4" />{x.languages.join(', ')}</span>}
          {x.accreditations.length > 0 && <span className="flex items-center gap-1.5"><Award aria-hidden className="h-4 w-4" />{t.accredited}: {x.accreditations.join(', ')}</span>}
        </div>
      </PageHero>

      <div className="mx-auto max-w-7xl space-y-14 px-4 py-10">
        <section aria-labelledby="journey-here">
          <h2 id="journey-here" className="text-2xl font-semibold text-navy">{t.journey}</h2>
          <p className="mt-1 text-sm text-muted">{t.journeyLead}</p>
          <ol className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s) => (
              <li key={s.id} className="flex gap-3 border-t-2 border-turquoise/40 pt-4">
                <Bloom progress={0.35 + (s.n / 7) * 0.65} className="h-11 w-11 shrink-0" />
                <div>
                  <h3 className="font-semibold text-navy">{s.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-charcoal">{who === 'companion' ? s.beside : s.you}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="packages">
          <h2 id="packages" className="mb-4 text-2xl font-semibold text-navy">{PAGES[lang].pk.title}</h2>
          <PackageExplorer packages={x.packages.map((p) => ({ ...p, hospital }))} />
        </section>

        {(x.departments.length > 0 || x.intlServices.length > 0) && (
          <section className="grid gap-8 md:grid-cols-2">
            {x.departments.length > 0 && <div><h2 className="text-xl font-semibold text-navy">{t.departments}</h2><ul className="mt-3 grid gap-2 sm:grid-cols-2">{x.departments.map((d) => <li key={d.id} className="rounded-2xl bg-white p-3 text-sm"><div className="font-medium">{d.name}</div>{d.headDoctor && <div className="text-xs text-muted">{d.headDoctor}</div>}</li>)}</ul></div>}
            {x.intlServices.length > 0 && <div><h2 className="text-xl font-semibold text-navy">{t.services}</h2><ul className="mt-3 space-y-2 text-sm">{x.intlServices.map((s) => <li key={s} className="flex items-center gap-2 capitalize"><CheckCircle2 aria-hidden className="h-4 w-4 text-success" />{s.replace(/_/g, ' ')}</li>)}</ul></div>}
          </section>
        )}

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-3xl bg-navy p-6 text-white md:p-8">
            <h2 className="text-xl font-semibold">{t.ask}</h2>
            <p className="mt-2 text-sm leading-relaxed text-white/85">{t.askLead}</p>
            <Link href={`/app/cases/new?country=${x.country}`} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-medium text-teal">{t.askBtn}<ArrowRight aria-hidden className="h-4 w-4" /></Link>
          </div>
          <div className="rounded-3xl bg-turquoise-100 p-6 md:p-8">
            <h2 className="flex items-center gap-2 text-xl font-semibold text-navy"><HeartHandshake aria-hidden className="h-6 w-6 text-teal" />{t.with}</h2>
            <p className="mt-2 text-sm leading-relaxed text-charcoal">{t.withLead}</p>
            <Link href="/companions" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal px-5 text-sm font-medium text-white">{t.withBtn}<ArrowRight aria-hidden className="h-4 w-4" /></Link>
          </div>
        </section>
      </div>
      <Footer />
    </div>
  );
}
