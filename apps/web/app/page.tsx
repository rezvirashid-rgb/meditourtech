'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, BadgeCheck, Bot, Building2, CalendarCheck, FileLock2, Globe2, Search, ShieldCheck, Stethoscope, Wallet } from 'lucide-react';
import { DESTINATIONS } from '@medtour/shared';
import { Footer, LogoMark, PublicNav } from '@/components/shell';
import { useApi } from '@/lib/hooks';

export default function Home() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const specialties = useApi<{ specialty: string; count: number }[]>('/doctors/specialties');
  const treatments = useApi<{ slug: string; name: string; specialty: string; _count: { packages: number } }[]>('/treatments');

  return (
    <>
      <PublicNav />
      <section className="bg-teal text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs"><BadgeCheck className="h-4 w-4 text-mint" /> Verified doctors · Accredited hospitals · Consent-first records</span>
            <h1 className="mt-5 text-4xl font-semibold leading-tight md:text-5xl">The right care, at home or abroad.</h1>
            <p className="mt-4 max-w-xl text-white/75">Book Bangladeshi specialists, keep your medical records in one secure place, and compare treatment options in India, Thailand, Singapore, Malaysia and the UAE — with a care team and clinician-reviewed AI beside you.</p>
            <form
              className="mt-8 flex max-w-xl gap-2 rounded-2xl bg-white p-2"
              onSubmit={(e) => {
                e.preventDefault();
                router.push(`/doctors?q=${encodeURIComponent(q)}`);
              }}
            >
              <Search className="ml-2 mt-2.5 h-5 w-5 text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Doctor, specialty or hospital" className="flex-1 bg-transparent px-2 text-sm text-charcoal outline-none" aria-label="Search doctors" />
              <button className="rounded-xl bg-navy px-5 py-2 text-sm font-medium">Search</button>
            </form>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              {specialties.data?.slice(0, 6).map((s) => (
                <Link key={s.specialty} href={`/doctors?specialty=${encodeURIComponent(s.specialty)}`} className="rounded-full border border-white/20 px-3 py-1 hover:bg-white/10">{s.specialty}</Link>
              ))}
            </div>
          </div>
          <div className="grid gap-4 self-center sm:grid-cols-2">
            {[
              { icon: Bot, title: 'Not sure who to see?', body: 'Describe your symptoms and get pointed to the right specialty. Emergencies are flagged instantly.', href: '/app/patient/symptom-check' },
              { icon: CalendarCheck, title: 'Book in minutes', body: 'Chamber or video consultation, live queue token and digital prescriptions.', href: '/doctors' },
              { icon: Globe2, title: 'Treatment abroad', body: 'One case, quotes from several accredited hospitals, compared side by side.', href: '/hospitals' },
              { icon: Wallet, title: 'Pay your way', body: 'bKash, Nagad, cards, insurance and medical loans from partner banks.', href: '/insurance' },
            ].map((c) => (
              <Link key={c.title} href={c.href} className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10 hover:bg-white/10">
                <c.icon className="h-6 w-6 text-mint" />
                <div className="mt-3 font-medium">{c.title}</div>
                <p className="mt-1 text-sm text-white/70">{c.body}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14">
        <h2 className="text-2xl font-semibold text-navy">Popular treatments abroad</h2>
        <p className="mt-1 text-sm text-muted">Indicative package ranges published by hospitals. Final prices come with each hospital’s quotation.</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {treatments.data?.filter((t) => t._count.packages > 0).slice(0, 8).map((t) => (
            <Link key={t.slug} href={`/treatments/${t.slug}`} className="group rounded-2xl border border-line bg-white p-5 hover:border-teal">
              <div className="text-xs text-teal">{t.specialty}</div>
              <div className="mt-1 font-medium text-navy">{t.name}</div>
              <div className="mt-3 flex items-center justify-between text-xs text-muted">
                {t._count.packages} hospital packages <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14">
          <h2 className="text-2xl font-semibold text-navy">Destinations</h2>
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-5">
            {DESTINATIONS.filter((d) => d.code !== 'BD').map((d) => (
              <Link key={d.code} href={`/hospitals?country=${d.code}`} className="rounded-2xl border border-line p-5 text-center hover:border-teal">
                <Building2 className="mx-auto h-6 w-6 text-teal" />
                <div className="mt-2 font-medium text-navy">{d.name}</div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-14 md:grid-cols-3">
        {[
          { icon: FileLock2, title: 'Your records, your consent', body: 'Doctors, hospitals, insurers and banks see your documents only when you allow it. Every access is logged and visible to you.' },
          { icon: Stethoscope, title: 'AI that supports clinicians', body: 'AI summaries and suggestions are always reviewed by a doctor. It never diagnoses, prescribes or decides where you are treated.' },
          { icon: ShieldCheck, title: 'Verified partners', body: 'Doctors are checked against their BMDC registration; hospitals list their accreditations (JCI, NABH, MSQH).' },
        ].map((c) => (
          <div key={c.title} className="rounded-2xl border border-line bg-white p-6">
            <c.icon className="h-6 w-6 text-teal" />
            <div className="mt-3 font-medium text-navy">{c.title}</div>
            <p className="mt-1 text-sm text-muted">{c.body}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto max-w-7xl px-4">
        <div className="flex flex-col items-start gap-4 rounded-2xl bg-navy p-8 text-white md:flex-row md:items-center">
          <LogoMark light className="h-12 w-12" />
          <div className="flex-1">
            <div className="text-xl font-semibold">Are you a hospital, agency, doctor or affiliate?</div>
            <p className="text-sm text-white/80">Join the network, receive qualified enquiries and track earnings transparently.</p>
          </div>
          <Link href="/partners" className="rounded-xl bg-white px-5 py-2 text-sm font-medium text-teal">Partner with us</Link>
        </div>
      </section>
      <Footer />
    </>
  );
}
