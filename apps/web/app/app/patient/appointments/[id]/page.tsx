'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Video } from 'lucide-react';
import { PayButton } from '@/components/pay';
import { Alert, Button, Card, Loading, PageHeader, SimulatedBadge, Stat, StatusChip, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function AppointmentDetail() {
  const { id } = useParams<{ id: string }>();
  const ap = useApi<any>(`/appointments/${id}`);
  const rx = useApi<any[]>('/prescriptions/mine');
  const a = useAction();
  if (!ap.data) return <Loading />;
  const x = ap.data;
  const active = !['completed', 'cancelled', 'no_show'].includes(x.status);
  const myRx = (rx.data ?? []).filter((p) => p.appointmentId === x.id);
  return (
    <>
      <PageHeader title={`${x.doctor.title} ${x.doctor.user.fullName}`} subtitle={`${fmtDate(x.scheduledAt)} · ${x.mode === 'online' ? 'Video consultation' : 'Chamber visit'}`} actions={<StatusChip status={x.status} />} />
      <div className="grid gap-4 md:grid-cols-4">
        <Stat label="Token" value={x.tokenNumber ?? '—'} />
        <Stat label="Queue position" value={x.queue ? (x.queue.position === 0 ? 'Now' : x.queue.position) : '—'} />
        <Stat label="Estimated wait" value={x.queue ? `${x.queue.estimatedWaitMinutes} min` : '—'} hint="Updates as the doctor sees patients" />
        <Stat label="Fee" value={money(x.feeMinor, x.currency)} hint={x.paymentStatus} />
      </div>
      <Card className="mt-6" title="Actions">
        <div className="flex flex-wrap gap-2">
          {x.paymentStatus !== 'paid' && active && <PayButton purpose="consultation" purposeId={x.id} label={`Pay ${money(x.feeMinor)}`} onPaid={ap.reload} />}
          {x.mode === 'online' && active && <Button variant="secondary" onClick={() => alert('Video calls are simulated in this demo.')}><Video className="h-4 w-4" />Join video <SimulatedBadge /></Button>}
          {['booked', 'confirmed'].includes(x.status) && <Button variant="danger" busy={a.busy} onClick={() => a.run(async () => { await api.post(`/appointments/${x.id}/status`, { status: 'cancelled' }); ap.reload(); })}>Cancel appointment</Button>}
        </div>
        <div className="mt-3"><Alert tone="error">{a.error}</Alert></div>
        {x.reason && <p className="mt-3 text-sm text-muted">Reason: {x.reason}</p>}
      </Card>
      {myRx.length > 0 && (
        <Card className="mt-6" title="Prescriptions from this visit">
          {myRx.map((p) => <Link key={p.id} href={`/app/patient/prescriptions#${p.id}`} className="block text-sm text-teal">{p.diagnosis ?? 'Prescription'} · {fmtDate(p.createdAt)}</Link>)}
        </Card>
      )}
    </>
  );
}
