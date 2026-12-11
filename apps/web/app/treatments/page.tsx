'use client';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Footer, PublicNav } from '@/components/shell';
import { Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';

export default function TreatmentsPage() {
  const t = useApi<{ slug: string; name: string; specialty: string; description: string; _count: { packages: number } }[]>('/treatments');
  const groups = Object.entries((t.data ?? []).filter((x) => x._count.packages > 0).reduce<Record<string, NonNullable<typeof t.data>>>((acc, x) => ((acc[x.specialty] ??= []).push(x), acc), {}));
  return (
    <>
      <PublicNav />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <h1 className="text-2xl font-semibold text-navy">Treatments abroad</h1>
        <p className="text-sm text-muted">Compare indicative package prices across accredited partner hospitals. A doctor decides whether a treatment is right for you.</p>
        {t.loading && <Loading />}
        {groups.map(([spec, items]) => (
          <section key={spec} className="mt-8">
            <h2 className="mb-3 font-semibold text-teal">{spec}</h2>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {items.map((x) => (
                <Link key={x.slug} href={`/treatments/${x.slug}`} className="group rounded-2xl border border-line bg-white p-5 hover:border-teal">
                  <div className="font-medium text-navy">{x.name}</div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{x.description}</p>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted">{x._count.packages} {x._count.packages === 1 ? 'package' : 'packages'} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
      <Footer />
    </>
  );
}
