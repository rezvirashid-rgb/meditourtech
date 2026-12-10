'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { AppointmentStatus, nextStates } from '@medtour/shared';
import { Alert, Button, Card, Empty, PageHeader, Stat, StatusChip, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';

const today = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
const NEXT_LABEL: Record<string, string> = { checked_in: 'Check in', in_consultation: 'Start consult', completed: 'Complete', no_show: 'No-show', confirmed: 'Confirm' };

export default function DoctorToday() {
  const { me } = useSession();
  const router = useRouter();
  const clinician = !!me?.permissions.includes('clinical.write');
  // Front-desk assistants land on their own queue view (no clinical access).
  useEffect(() => { if (me && !clinician) router.replace('/app/doctor/front-desk'); }, [me, clinician, router]);
  const appts = useApi<any[]>(clinician ? `/appointments/doctor?date=${today()}` : null);
  const queue = useApi<any>(me?.doctorId ? `/doctors/${me.doctorId}/queue` : null);
  const a = useAction();
  const list = appts.data ?? [];
  const move = (id: string, status: string) => a.run(async () => { await api.post(`/appointments/${id}/status`, { status }); appts.reload(); queue.reload(); });
  return (
    <>
      <PageHeader
        title="Today’s chamber"
        subtitle={new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'long', day: 'numeric', month: 'long' })}
        actions={<><Link href="/app/doctor/front-desk" className="text-sm text-teal">Front desk &amp; walk-ins</Link>{me?.doctorSlug && <a href={`/queue/${me.doctorSlug}`} target="_blank" rel="noreferrer" className="text-sm text-teal">Waiting-room screen ↗</a>}</>}
      />
      <div className="grid gap-4 md:grid-cols-4">
        <Stat label="Appointments" value={list.length} />
        <Stat label="Waiting" value={queue.data?.waiting?.length ?? '—'} />
        <Stat label="Now seeing" value={queue.data?.current ? `#${queue.data.current.token}` : '—'} />
        <Stat label="Completed" value={list.filter((x) => x.status === 'completed').length} />
      </div>
      <Alert tone="error">{a.error}</Alert>
      <Card title="Queue" className="mt-6">
        {!list.length ? <Empty>No appointments today.</Empty> : (
          <div className="divide-y divide-line">
            {list.map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-turquoise-100 font-semibold text-teal">{x.tokenNumber ?? '–'}</div>
                <div className="min-w-48 flex-1">
                  <Link href={`/app/doctor/appointments/${x.id}`} className="font-medium text-navy hover:text-teal">{x.patient.user.fullName}</Link>
                  <div className="text-xs text-muted">{fmtDate(x.scheduledAt)} · {x.mode === 'online' ? 'Video' : 'Chamber'} · {money(x.feeMinor)} {x.paymentStatus}</div>
                  {x.reason && <div className="text-xs text-muted">“{x.reason}”</div>}
                </div>
                <StatusChip status={x.status} />
                <div className="flex gap-1">
                  {nextStates(AppointmentStatus, x.status).filter((s) => s !== 'cancelled').map((s) => (
                    <Button key={s} variant={s === 'no_show' ? 'ghost' : 'secondary'} busy={a.busy} onClick={() => (s === 'in_consultation' ? move(x.id, s).then(() => (window.location.href = `/app/doctor/appointments/${x.id}`)) : move(x.id, s))}>{NEXT_LABEL[s] ?? s}</Button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
