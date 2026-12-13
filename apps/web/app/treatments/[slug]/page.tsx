'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PageHero } from '@/components/garden/page-hero';
import { PackageExplorer, type PackageRow } from '@/components/packages';
import { Footer, PublicNav } from '@/components/shell';
import { Alert, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { usePrefs } from '@/lib/lang';
import { PAGES } from '@/lib/pages-copy';

type T = { id: string; slug: string; name: string; description: string; packages: (Omit<PackageRow, 'hospital' | 'treatment'> & { hospital: { slug: string; country: string; city: string; org: { name: string } } })[] };

export default function TreatmentPage() {
  const { slug } = useParams<{ slug: string }>();
  const { lang } = usePrefs();
  const c = PAGES[lang].treatments;
  const t = useApi<T>(`/treatments/${slug}`);
  if (!t.data) return <><PublicNav />{t.error ? <div className="mx-auto max-w-3xl p-8"><Alert tone="error">{t.error}</Alert></div> : <Loading />}</>;
  const x = t.data;
  return (
    <div lang={lang}>
      <PublicNav />
      <PageHero eyebrow={<Link href="/treatments" className="inline-flex min-h-11 items-center hover:underline">{c.back}</Link>} title={<span lang="en">{x.name}</span>} lead={<span lang="en">{x.description}</span>} bloom={0.75} />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <h2 className="mb-4 text-2xl font-semibold text-navy">{c.across}</h2>
        <PackageExplorer showHospital packages={x.packages.map((p) => ({ ...p, treatment: { slug: x.slug, name: x.name }, hospital: { slug: p.hospital.slug, name: p.hospital.org.name, city: p.hospital.city, country: p.hospital.country } }))} />
      </div>
      <Footer />
    </div>
  );
}
