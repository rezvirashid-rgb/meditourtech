'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Award, Clock, MapPin, Star } from 'lucide-react';
import { DESTINATIONS } from '@medtour/shared';
import { Footer, PublicNav } from '@/components/shell';
import { Badge, Empty, Loading, Select } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { countryName, type HospitalCard } from '@/lib/types';



function List() {
  const sp = useSearchParams();
  const router = useRouter();
  const qs = new URLSearchParams();
  for (const k of ['country', 'specialty', 'accreditation', 'treatment', 'q']) if (sp.get(k)) qs.set(k, sp.get(k)!);
  const res = useApi<HospitalCard[]>(`/hospitals?${qs}`);
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v);
    else p.delete(k);
    router.push(`/hospitals?${p}`);
  };
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="text-2xl font-semibold text-navy">Hospitals abroad</h1>
      <p className="text-sm text-muted">Accredited hospitals in India, Thailand, Singapore, Malaysia and the UAE. Your records are only shared with a hospital when you allow it.</p>
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        <Select aria-label="Country" value={sp.get('country') ?? ''} onChange={(e) => set('country', e.target.value)} options={[{ value: '', label: 'All countries' }, ...DESTINATIONS.filter((d) => d.code !== 'BD').map((d) => ({ value: d.code, label: d.name }))]} />
        <Select aria-label="Accreditation" value={sp.get('accreditation') ?? ''} onChange={(e) => set('accreditation', e.target.value)} options={[{ value: '', label: 'Any accreditation' }, 'JCI', 'NABH', 'MSQH', 'HA Thailand']} />
        <Select aria-label="Specialty" value={sp.get('specialty') ?? ''} onChange={(e) => set('specialty', e.target.value)} options={[{ value: '', label: 'Any specialty' }, 'Cardiology', 'Oncology', 'Orthopedics', 'Neurology', 'Nephrology', 'Gastroenterology', 'Fertility', 'Ophthalmology']} />
      </div>
      {res.loading && <Loading />}
      {res.data && !res.data.length && <div className="mt-6"><Empty>No hospitals match these filters.</Empty></div>}
      <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {res.data && [...res.data].sort((a, b) => Number(a.rating > 0) - Number(b.rating > 0)).map((h) => (
          <Link key={h.id} href={`/hospitals/${h.slug}`} className="flex flex-col rounded-2xl border border-line bg-white p-5 hover:border-teal">
            <div className="text-xs text-teal">{countryName(h.country)}</div>
            <div className="font-semibold text-navy">{h.org.name}</div>
            <div className="mt-1 flex items-center gap-1 text-xs text-muted"><MapPin className="h-3 w-3" />{h.city}</div>
            <p className="mt-3 line-clamp-3 text-sm text-muted">{h.description}</p>
            <div className="mt-3 flex flex-wrap gap-1">
              {h.accreditations.map((a) => <Badge key={a}><Award className="h-3 w-3" />{a}</Badge>)}
            </div>
            <div className="mt-auto flex items-center gap-4 pt-4 text-xs text-muted">
              {h.rating > 0 && (
                <>
                  <span className="flex items-center gap-1"><Star className="h-3 w-3 text-warning" />{h.rating.toFixed(1)}</span>
                  <span className="flex items-center gap-1"><Clock className="h-3 w-3" />Replies in ~{h.responseHours}h</span>
                </>
              )}
              <span>{h._count?.packages ?? 0} packages</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function HospitalsPage() {
  return (
    <>
      <PublicNav />
      <Suspense><List /></Suspense>
      <Footer />
    </>
  );
}
