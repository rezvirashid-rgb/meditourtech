'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { BadgeCheck, MapPin, Video } from 'lucide-react';
import { FavouriteButton, NextSlotChip, Rating } from '@/components/care';
import { Footer, PublicNav } from '@/components/shell';
import { Button, Empty, Input, Loading, Select } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi, useSession } from '@/lib/hooks';
import type { DoctorCard } from '@/lib/types';


const FILTER_KEYS = ['q', 'specialty', 'city', 'mode', 'gender', 'maxFee', 'minRating', 'availableToday', 'favourites', 'sort', 'page'];
const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm ring-1 ${on ? 'bg-turquoise-100 text-teal ring-teal' : 'bg-white ring-line hover:bg-soft'}`;

function Directory() {
  const sp = useSearchParams();
  const router = useRouter();
  const { me } = useSession();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const params = new URLSearchParams();
  for (const k of FILTER_KEYS) if (sp.get(k)) params.set(k, sp.get(k)!);
  const res = useApi<{ items: DoctorCard[]; total: number; page: number; pageSize: number }>(`/doctors?${params}`, [me?.id]);
  const toggle = (k: string) => setParam(k, sp.get(k) === 'true' ? '' : 'true');
  const active = FILTER_KEYS.filter((k) => k !== 'page' && sp.get(k)).length;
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
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className={chip(sp.get('availableToday') === 'true')} onClick={() => toggle('availableToday')}>Available today</button>
        <button className={chip(sp.get('gender') === 'female')} onClick={() => setParam('gender', sp.get('gender') === 'female' ? '' : 'female')}>Female doctor</button>
        <button className={chip(sp.get('gender') === 'male')} onClick={() => setParam('gender', sp.get('gender') === 'male' ? '' : 'male')}>Male doctor</button>
        <button className={chip(sp.get('minRating') === '4')} onClick={() => setParam('minRating', sp.get('minRating') === '4' ? '' : '4')}>Rated 4+</button>
        {me && <button className={chip(sp.get('favourites') === 'true')} onClick={() => toggle('favourites')}>My doctors</button>}
        <div className="w-40"><Select aria-label="Maximum fee" value={sp.get('maxFee') ?? ''} onChange={(e) => setParam('maxFee', e.target.value)} options={[{ value: '', label: 'Any fee' }, { value: '80000', label: 'Up to ৳800' }, { value: '100000', label: 'Up to ৳1,000' }, { value: '150000', label: 'Up to ৳1,500' }]} /></div>
        <div className="w-56"><Select aria-label="Sort by" value={sp.get('sort') ?? ''} onChange={(e) => setParam('sort', e.target.value)} options={[{ value: '', label: 'Sort: best rated' }, { value: 'soonest', label: 'Sort: soonest available' }, { value: 'fee', label: 'Sort: lowest fee' }, { value: 'experience', label: 'Sort: most experienced' }]} /></div>
        {active > 0 && <button className="text-sm text-teal underline" onClick={() => router.push('/doctors')}>Clear all</button>}
        {res.data && <span className="ml-auto text-sm text-muted">{res.data.total} doctor{res.data.total === 1 ? '' : 's'}</span>}
      </div>
      {res.loading && <Loading />}
      {res.data && !res.data.items.length && <div className="mt-6"><Empty>No doctors match these filters.</Empty></div>}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {res.data?.items.map((d) => (
          <Link key={d.id} href={`/doctors/${d.slug}`} className="flex gap-4 rounded-2xl border border-line bg-white p-5 hover:border-teal">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-turquoise-100 text-lg font-semibold text-teal">{d.user.fullName.split(' ').slice(-1)[0][0]}</div>
            <div className="flex-1">
              <div className="flex items-center gap-1 font-medium text-navy">
                {d.user.fullName} <BadgeCheck className="h-4 w-4 text-teal" aria-label="Verified" />
              </div>
              <div className="text-sm text-teal">{d.specialties.join(', ')}</div>
              <div className="mt-1 text-xs text-muted">{d.qualifications.join(', ')} · {d.yearsExperience} yrs</div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
                <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{d.hospitalAffiliation ?? d.city}</span>
                <Rating rating={d.rating} count={d.reviewCount} />
                {d.schedules.some((s) => s.mode !== 'in_person') && <span className="flex items-center gap-1"><Video className="h-3 w-3" />Video</span>}
              </div>
              <div className="mt-2 text-xs">{d.onLeave ? <span className="text-warning">On leave today</span> : <NextSlotChip iso={d.nextSlot?.time} />}</div>
            </div>
            <div className="flex flex-col items-end justify-between text-right text-sm">
              <FavouriteButton doctorId={d.id} initial={!!d.isFavourite} signedIn={!!me} onLogin={() => router.push('/login?next=/doctors')} />
              <div>
                <div className="font-semibold text-navy">{money(d.consultationFeeMinor, d.currency)}</div>
                <div className="text-xs text-muted">chamber</div>
              </div>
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
