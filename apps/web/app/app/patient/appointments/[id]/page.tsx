'use client';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { CalendarClock, ClipboardList, Video } from 'lucide-react';
import { PayButton } from '@/components/pay';
import { IntakeForm, SlotPicker, Stars } from '@/components/care';
import { BookTests, FollowUpCard, PatientVisitSummary } from '@/components/consult';
import { Alert, Button, Card, Field, Loading, PageHeader, SimulatedBadge, Stat, StatusChip, Textarea, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

function AppointmentDetail() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const ap = useApi<any>(`/appointments/${id}`);
  const rx = useApi<any[]>('/prescriptions/mine');
  const [panel, setPanel] = useState<'none' | 'reschedule' | 'cancel'>('none');
  if (!ap.data) return <Loading />;
  const x = ap.data;
  const upcoming = ['booked', 'confirmed'].includes(x.status);
  const active = !['completed', 'cancelled', 'no_show'].includes(x.status);
  const myRx = (rx.data ?? []).filter((p) => p.appointmentId === x.id);
  return (
    <>
      <PageHeader
        title={x.doctor.user.fullName}
        subtitle={`${fmtDate(x.scheduledAt)} · ${x.mode === 'online' ? 'Video consultation' : 'Chamber visit'}${x.familyMember ? ` · for ${x.familyMember.fullName} (${x.familyMember.relation})` : ''}`}
        actions={<StatusChip status={x.status} />}
      />
      {sp.get('booked') && upcoming && <Alert tone="success">Booked. Fill in the pre-visit form below so the doctor can prepare.</Alert>}
      {x.rescheduledFrom && <p className="mb-3 text-sm text-muted">Moved from {fmtDate(x.rescheduledFrom)}.</p>}
      {x.status === 'cancelled' && (
        <Alert tone="warning">
          Cancelled {x.cancelledAt ? fmtDate(x.cancelledAt) : ''}{x.cancelReason ? `: ${x.cancelReason}` : ''}. {x.refundDueMinor ? `A refund of ${money(x.refundDueMinor)} is being processed to your original payment method.` : ''}
        </Alert>
      )}
      <div className="grid gap-4 md:grid-cols-4">
        <Stat label="Token" value={x.tokenNumber ?? '—'} />
        <Stat label="Queue position" value={x.queue ? (x.queue.position === 0 ? 'Now' : x.queue.position) : '—'} />
        <Stat label="Estimated wait" value={x.queue ? `${x.queue.estimatedWaitMinutes} min` : '—'} hint="Updates as the doctor sees patients" />
        <Stat label="Fee" value={money(x.feeMinor, x.currency)} hint={x.paymentStatus} />
      </div>

      {active && (
        <Card className="mt-6" title="Actions">
          <div className="flex flex-wrap gap-2">
            {x.paymentStatus !== 'paid' && <PayButton purpose="consultation" purposeId={x.id} label={`Pay ${money(x.feeMinor)}`} onPaid={ap.reload} />}
            {x.mode === 'online' && <Button variant="secondary" onClick={() => alert('Video calls are simulated in this demo.')}><Video className="h-4 w-4" />Join video <SimulatedBadge /></Button>}
            {upcoming && <Button variant="secondary" onClick={() => setPanel(panel === 'reschedule' ? 'none' : 'reschedule')}><CalendarClock className="h-4 w-4" />Reschedule</Button>}
            {upcoming && <Button variant="ghost" onClick={() => setPanel(panel === 'cancel' ? 'none' : 'cancel')}>Cancel appointment</Button>}
          </div>
          {panel === 'reschedule' && <Reschedule appt={x} onDone={() => { setPanel('none'); ap.reload(); }} />}
          {panel === 'cancel' && <Cancel appt={x} onDone={() => { setPanel('none'); ap.reload(); }} />}
          {x.reason && <p className="mt-3 text-sm text-muted">Reason: {x.reason}</p>}
        </Card>
      )}

      {active && (
        <Card className="mt-6" title={<span className="flex items-center gap-2"><ClipboardList className="h-4 w-4" />Pre-visit form {x.intake && <StatusChip status="submitted" />}</span>}>
          <IntakeForm appt={x} onSaved={ap.reload} />
        </Card>
      )}

      <PatientVisitSummary vs={x.visitSummary} />
      {x.status === 'completed' && <FollowUpCard appt={x} followUpDate={myRx.find((p) => p.followUpDate)?.followUpDate} />}

      {myRx.length > 0 && (
        <Card className="mt-6" title="Prescriptions from this visit">
          {myRx.map((p) => (
            <div key={p.id} className="mb-4 last:mb-0">
              <Link href={`/app/patient/prescriptions#${p.id}`} className="block text-sm text-teal">{p.diagnosis ?? 'Prescription'} · {fmtDate(p.createdAt)}</Link>
              {p.investigations?.length > 0 && <div className="mt-3"><div className="mb-2 text-xs font-medium uppercase text-muted">Tests your doctor asked for</div><BookTests rxId={p.id} /></div>}
            </div>
          ))}
        </Card>
      )}

      {x.status === 'completed' && <ReviewCard appt={x} onDone={ap.reload} />}
    </>
  );
}

function Reschedule({ appt, onDone }: { appt: any; onDone: () => void }) {
  const [slot, setSlot] = useState<string | null>(null);
  const a = useAction();
  if (!appt.policy?.reschedule.ok) return <div className="mt-4"><Alert tone="warning">{appt.policy?.reschedule.reason}</Alert></div>;
  return (
    <div className="mt-4 rounded-xl border border-line p-4">
      <p className="mb-3 text-sm text-muted">Pick a new time with the same doctor. No extra charge; you can reschedule up to 2 times.</p>
      <SlotPicker doctorId={appt.doctorId} mode={appt.mode} value={slot} onChange={setSlot} />
      <div className="mt-3"><Alert tone="error">{a.error}</Alert></div>
      <Button className="mt-3" disabled={!slot} busy={a.busy} onClick={() => a.run(async () => { await api.post(`/appointments/${appt.id}/reschedule`, { scheduledAt: slot }); onDone(); })}>Move appointment</Button>
    </div>
  );
}

function Cancel({ appt, onDone }: { appt: any; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const a = useAction();
  const r = appt.policy?.cancellation;
  return (
    <div className="mt-4 rounded-xl border border-line p-4">
      <Alert tone={r?.refundPercent === 100 || appt.paymentStatus !== 'paid' ? 'info' : 'warning'}>
        {appt.paymentStatus === 'paid' ? `${r?.label}: ${money(r?.refundMinor ?? 0)} back to your original payment method.` : r?.label}
        {appt.policy?.reschedule.ok && ' Rescheduling instead is free.'}
      </Alert>
      <div className="mt-3"><Field label="Reason (optional)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" /></Field></div>
      <div className="mt-3"><Alert tone="error">{a.error}</Alert></div>
      <Button variant="danger" className="mt-3" busy={a.busy} onClick={() => a.run(async () => { await api.post(`/appointments/${appt.id}/cancel`, { reason: reason || undefined }); onDone(); })}>Confirm cancellation</Button>
    </div>
  );
}

function ReviewCard({ appt, onDone }: { appt: any; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const a = useAction();
  if (appt.review)
    return (
      <Card className="mt-6" title="Your review">
        <Stars value={appt.review.rating} />
        {appt.review.text && <p className="mt-2 text-sm">{appt.review.text}</p>}
        {appt.review.reply && <div className="mt-2 rounded-xl bg-soft p-3 text-sm"><span className="text-xs font-medium text-teal">Doctor’s reply</span><p>{appt.review.reply}</p></div>}
      </Card>
    );
  return (
    <Card className="mt-6" title="How was your visit?">
      <p className="mb-2 text-sm text-muted">Your review helps other patients. It is shown with your first name and initial, marked as a verified visit. Please don’t include medical details.</p>
      <Stars value={rating} onChange={setRating} />
      <div className="mt-3"><Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="What went well? What could be better?" aria-label="Review" /></div>
      <div className="mt-3"><Alert tone="error">{a.error}</Alert></div>
      <Button className="mt-3" disabled={!rating} busy={a.busy} onClick={() => a.run(async () => { await api.post(`/appointments/${appt.id}/review`, { rating, text: text || undefined }); onDone(); })}>Submit review</Button>
    </Card>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <AppointmentDetail />
    </Suspense>
  );
}
