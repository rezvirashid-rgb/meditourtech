'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { BadgeCheck, MapPin, Star, Video } from 'lucide-react';
import { Footer, PublicNav } from '@/components/shell';
import { Button, Empty, Input, Loading, Select } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import type { DoctorCard } from '@/lib/types';


function Directory() {
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const params = new URLSearchParams();
  for (const k of ['q', 'specialty', 'city', 'mode', 'page']) if (sp.get(k)) params.set(k, sp.get(k)!);
  const res = useApi<{ items: DoctorCard[]; total: number; page: number; pageSize: number }>(`/doctors?${params}`);
  const specs = useApi<{ specialty: string; count: number }[]>('/doctors/specialties');
  const setParam = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v);
    else p.delete(k);
    p.delete('page');
    router.push(`/doctors?${p}`);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="text-2xl font-semibold text-navy">Find a doctor</h1>
      <p className="text-sm text-muted">Every doctor listed has been checked against their BMDC registration by our verification team.</p>
      <div className="mt-6 grid gap-3 rounded-2xl border border-line bg-white p-4 md:grid-cols-5">
        <form
          className="flex gap-2 md:col-span-2"
          onSubmit={(e) => {
            e.preventDefault();
            setParam('q', q);
          }}
        >
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, specialty, hospital" aria-label="Search" />
          <Button>Search</Button>
        </form>
        <Select aria-label="Specialty" value={sp.get('specialty') ?? ''} onChange={(e) => setParam('specialty', e.target.value)} options={[{ value: '', label: 'All specialties' }, ...(specs.data ?? []).map((s) => ({ value: s.specialty, label: `${s.specialty} (${s.count})` }))]} />
        <Select aria-label="City" value={sp.get('city') ?? ''} onChange={(e) => setParam('city', e.target.value)} options={[{ value: '', label: 'All cities' }, 'Dhaka', 'Chattogram', 'Sylhet', 'Rajshahi', 'Khulna']} />
        <Select aria-label="Mode" value={sp.get('mode') ?? ''} onChange={(e) => setParam('mode', e.target.value)} options={[{ value: '', label: 'In person or online' }, { value: 'online', label: 'Video consultation' }, { value: 'in_person', label: 'Chamber visit' }]} />
      </div>
      {res.loading && <Loading />}
      {res.data && !res.data.items.length && <div className="mt-6"><Empty>No doctors match these filters.</Empty></div>}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {res.data?.items.map((d) => (
          <Link key={d.id} href={`/doctors/${d.slug}`} className="flex gap-4 rounded-2xl border border-line bg-white p-5 hover:border-teal">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-turquoise-100 text-lg font-semibold text-teal">{d.user.fullName.split(' ').slice(-1)[0][0]}</div>
            <div className="flex-1">
              <div className="flex items-center gap-1 font-medium text-navy">
                {d.title} {d.user.fullName} <BadgeCheck className="h-4 w-4 text-teal" aria-label="Verified" />
              </div>
              <div className="text-sm text-teal">{d.specialties.join(', ')}</div>
              <div className="mt-1 text-xs text-muted">{d.qualifications.join(', ')} · {d.yearsExperience} yrs</div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
                <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{d.hospitalAffiliation ?? d.city}</span>
                <span className="flex items-center gap-1"><Star className="h-3 w-3 text-warning" />{d.rating.toFixed(1)}</span>
                {d.schedules.some((s) => s.mode !== 'in_person') && <span className="flex items-center gap-1"><Video className="h-3 w-3" />Video</span>}
              </div>
            </div>
            <div className="text-right text-sm">
              <div className="font-semibold text-navy">{money(d.consultationFeeMinor, d.currency)}</div>
              <div className="text-xs text-muted">chamber</div>
            </div>
          </Link>
        ))}
      </div>
      {res.data && res.data.total > res.data.pageSize && (
        <div className="mt-6 flex justify-center gap-2">
          {Array.from({ length: Math.ceil(res.data.total / res.data.pageSize) }, (_, i) => i + 1).map((p) => (
            <button key={p} onClick={() => router.push(`/doctors?${new URLSearchParams({ ...Object.fromEntries(sp), page: String(p) })}`)} className={`h-8 w-8 rounded-lg text-sm ${p === res.data!.page ? 'bg-teal text-white' : 'bg-white ring-1 ring-line'}`}>
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DoctorsPage() {
  return (
    <>
      <PublicNav />
      <Suspense>
        <Directory />
      </Suspense>
      <Footer />
    </>
  );
}
