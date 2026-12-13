'use client';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PageHero } from '@/components/garden/page-hero';
import { Footer, PublicNav } from '@/components/shell';
import { Alert, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { usePrefs } from '@/lib/lang';
import { PAGES } from '@/lib/pages-copy';

type Treatment = { slug: string; name: string; specialty: string; description: string; _count: { packages: number } };

export default function TreatmentsPage() {
  const { lang } = usePrefs();
  const c = PAGES[lang];
  const t = useApi<Treatment[]>('/treatments');
  const groups = Object.entries((t.data ?? []).filter((x) => x._count.packages > 0).reduce<Record<string, Treatment[]>>((acc, x) => ((acc[x.specialty] ??= []).push(x), acc), {}));
  return (
    <div lang={lang}>
      <PublicNav />
      <PageHero title={c.treatments.title} lead={c.treatments.lead} bloom={0.6} />
      <div className="mx-auto max-w-7xl px-4 py-10">
        {t.loading && <Loading />}
        <Alert tone="error">{t.error}</Alert>
        {groups.map(([spec, items]) => (
          <section key={spec} className="mb-10">
            {groups.length > 1 && <h2 className="mb-4 text-xl font-semibold text-navy" lang="en">{spec}</h2>}
            <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {items.map((x) => (
                <li key={x.slug}>
                  <Link href={`/treatments/${x.slug}`} className="group flex h-full flex-col rounded-3xl border border-line bg-white p-6 transition hover:-translate-y-1 hover:border-teal hover:shadow-md motion-reduce:transform-none">
                    <h3 className="text-lg font-semibold text-navy" lang="en">{x.name}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted" lang="en">{x.description}</p>
                    <div className="mt-auto flex items-center justify-between pt-5 text-sm text-muted">{c.pk.count(x._count.packages, x._count.packages)}<ArrowRight aria-hidden className="h-4 w-4 text-teal transition group-hover:translate-x-1" /></div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <Footer />
    </div>
  );
}
