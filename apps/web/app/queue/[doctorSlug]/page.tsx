'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

/** Full-screen waiting-room display. Shows token numbers only, never patient names. */
export default function QueueScreen() {
  const { doctorSlug } = useParams<{ doctorSlug: string }>();
  const [doc, setDoc] = useState<any>(null);
  const [q, setQ] = useState<any>(null);
  const [now, setNow] = useState(new Date());
  useEffect(() => { api.get(`/doctors/${doctorSlug}`).then(setDoc).catch(() => setDoc(false)); }, [doctorSlug]);
  useEffect(() => {
    if (!doc) return;
    const load = () => api.get(`/doctors/${doc.id}/queue`).then(setQ).catch(() => {});
    load();
    const t = setInterval(() => { load(); setNow(new Date()); }, 15_000);
    return () => clearInterval(t);
  }, [doc]);
  if (doc === false) return <main className="grid min-h-screen place-items-center bg-navy text-white">Doctor not found</main>;
  const waiting: any[] = q?.waiting ?? [];
  return (
    <main className="flex min-h-screen flex-col bg-navy p-10 text-white">
      <header className="flex items-start justify-between">
        <div>
          <div className="text-sm uppercase tracking-widest text-turquoise">Revibe Care · Chamber queue</div>
          <h1 className="mt-1 text-4xl font-semibold">{doc?.user?.fullName ?? '…'}</h1>
          <div className="text-white/70">{doc?.specialties?.join(', ')}</div>
        </div>
        <div className="text-right text-3xl font-light tabular-nums">{now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' })}</div>
      </header>
      <section className="mt-12 grid flex-1 gap-10 lg:grid-cols-2">
        <div className="grid place-items-center rounded-3xl bg-white/5 p-10">
          <div className="text-center">
            <div className="text-2xl uppercase tracking-widest text-white/70">Now seeing</div>
            <div className="mt-4 text-[10rem] font-bold leading-none text-turquoise tabular-nums" aria-live="polite">{q?.current?.token ?? '—'}</div>
          </div>
        </div>
        <div className="rounded-3xl bg-white/5 p-10">
          <div className="text-2xl uppercase tracking-widest text-white/70">Next</div>
          <ol className="mt-6 grid grid-cols-3 gap-4">
            {waiting.slice(0, 9).map((w) => (
              <li key={w.id} className="rounded-2xl bg-white/10 p-4 text-center">
                <div className="text-5xl font-semibold tabular-nums">{w.token}</div>
                <div className="mt-1 text-sm text-white/60">~{w.estimatedWaitMinutes} min</div>
              </li>
            ))}
          </ol>
          {!waiting.length && <p className="mt-6 text-white/60">No one waiting.</p>}
        </div>
      </section>
      <footer className="mt-8 text-center text-white/50">Please wait for your token number. Times are estimates.</footer>
    </main>
  );
}
