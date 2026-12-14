'use client';
import Link from 'next/link';
import { CalendarDays, FileText, HeartPulse, Plane, Search, UserRound } from 'lucide-react';
import { Card, Empty, LinkButton, PageHeader, Stat, StatusChip, fmtDate } from '@/components/ui';
import { JourneyBar, NextStep, positionOf } from '@/components/journey-bar';
import { useApi, useSession } from '@/lib/hooks';
import { hasInvite } from '@/lib/pending-invite';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function PatientHome() {
  const { me } = useSession();
  const router = useRouter();
  useEffect(() => { if (hasInvite()) router.replace('/invite'); }, [router]);
  const appts = useApi<any[]>('/appointments/mine');
  const cases = useApi<any[]>('/cases');
  const records = useApi<any[]>('/patients/me/records');
  const rx = useApi<any[]>('/prescriptions/mine');
  const mine = useApi<any[]>('/companion/mine');
  const live = (cases.data ?? []).find((c) => !['closed', 'cancelled'].includes(c.status));
  const full = useApi<any>(live ? `/cases/${live.id}` : null);
  const pos = full.data ? positionOf(full.data.status, full.data.events) : null;
  const upcoming = (appts.data ?? []).filter((a) => new Date(a.scheduledAt) > new Date(Date.now() - 3600_000) && !['cancelled', 'completed', 'no_show'].includes(a.status)).reverse();
  return (
    <>
      <PageHeader title={`Hello, ${me?.fullName.split(' ')[0]}`} subtitle="Your health, appointments and treatment plans in one place." actions={<LinkButton href="/doctors"><Search className="h-4 w-4" />Find a doctor</LinkButton>} />
      {live && pos && (
        <Card title={<span>Your journey · <Link className="text-teal" href={`/app/cases/${live.id}`}>{live.title}</Link></span>} className="mb-6">
          <JourneyBar index={pos.index} paused={pos.paused} />
          <div className="mt-4"><NextStep index={pos.index} /></div>
        </Card>
      )}
      {!!mine.data?.length && (
        <Card title="Journeys you are following" className="mb-6">
          <div className="grid gap-2 md:grid-cols-2">
            {mine.data.map((m) => <Link key={m.id} href={`/app/companion?id=${m.id}`} className="rounded-xl border border-line p-3 text-sm hover:border-teal"><b>{m.patientFirstName}</b> <span className="text-muted">· step {m.stageIndex + 1} of 7</span></Link>)}
          </div>
        </Card>
      )}
      <div className="grid gap-4 md:grid-cols-4">
        <Stat label="Upcoming visits" value={upcoming.length} />
        <Stat label="Health records" value={records.data?.length ?? '—'} />
        <Stat label="Prescriptions" value={rx.data?.length ?? '—'} />
        <Stat label="Treatment-abroad cases" value={cases.data?.length ?? '—'} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Upcoming appointments" className="lg:col-span-2" actions={<Link href="/app/patient/appointments" className="text-sm text-teal">All</Link>}>
          {upcoming.length === 0 ? <Empty>No upcoming appointments.</Empty> : (
            <div className="space-y-2">
              {upcoming.slice(0, 4).map((a) => (
                <Link key={a.id} href={`/app/patient/appointments/${a.id}`} className="flex items-center justify-between rounded-xl border border-line p-3 hover:border-teal">
                  <div>
                    <div className="font-medium">{a.doctor.user.fullName}</div>
                    <div className="text-xs text-muted">{fmtDate(a.scheduledAt)} · {a.mode === 'online' ? 'Video' : 'Chamber'}{a.tokenNumber ? ` · Token #${a.tokenNumber}` : ''}</div>
                  </div>
                  <StatusChip status={a.status} />
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card title="Quick actions">
          <div className="grid gap-2 text-sm">
            {[
              { href: '/app/patient/symptom-check', icon: HeartPulse, label: 'Check symptoms' },
              { href: '/app/patient/records', icon: FileText, label: 'Upload a report' },
              { href: '/app/cases/new', icon: Plane, label: 'Explore treatment abroad' },
              { href: '/app/patient/tests', icon: CalendarDays, label: 'Book a diagnostic test' },
              { href: '/app/patient/profile', icon: UserRound, label: 'Health profile & family' },
            ].map((q) => (
              <Link key={q.href} href={q.href} className="flex items-center gap-3 rounded-xl bg-soft p-3 hover:bg-turquoise-100"><q.icon className="h-4 w-4 text-teal" />{q.label}</Link>
            ))}
          </div>
        </Card>
        <Card title="Treatment abroad" className="lg:col-span-3" actions={<Link href="/app/cases" className="text-sm text-teal">All cases</Link>}>
          {!cases.data?.length ? <Empty>No cases yet. A case lets several accredited hospitals quote for your treatment.</Empty> : (
            <div className="grid gap-2 md:grid-cols-2">
              {cases.data.slice(0, 4).map((c) => (
                <Link key={c.id} href={`/app/cases/${c.id}`} className="flex items-center justify-between rounded-xl border border-line p-3 hover:border-teal">
                  <div><div className="font-medium">{c.title}</div><div className="text-xs text-muted">{c.reference} · {c.specialty}</div></div>
                  <StatusChip status={c.status} />
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
