import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { PayButton } from '@/components/pay';
import { IntakeForm, SlotPicker, Stars } from '@/components/care';
import { BookTests, FollowUpCard, PatientVisitSummary } from '@/components/consult';
import { Alert, Button, Card, H1, Input, Loading, P, Row, Screen, SimulatedBadge, Stat, StatusChip } from '@/components/ui';
import { api, fmtDate, money, notify } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function AppointmentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ap = useApi<any>(`/appointments/${id}`);
  const [panel, setPanel] = useState<'none' | 'reschedule' | 'cancel'>('none');
  if (!ap.data) return ap.error ? <Screen><Alert>{ap.error}</Alert></Screen> : <Loading />;
  const x = ap.data;
  const active = !['completed', 'cancelled', 'no_show'].includes(x.status);
  const upcoming = ['booked', 'confirmed'].includes(x.status);
  const done = () => { setPanel('none'); ap.reload(); };

  return (
    <Screen onRefresh={ap.reload} refreshing={ap.loading}>
      <Card>
        <Row><View style={{ flex: 1 }}><H1>{x.doctor.user.fullName}</H1></View><StatusChip status={x.status} /></Row>
        <P muted>{fmtDate(x.scheduledAt)} · {x.mode === 'online' ? 'Video consultation' : 'Chamber visit'}</P>
        {x.familyMember && <P small>For {x.familyMember.fullName} ({x.familyMember.relation})</P>}
        {x.rescheduledFrom && <P small muted>Moved from {fmtDate(x.rescheduledFrom)}</P>}
        {x.reason && <P small muted>Reason: {x.reason}</P>}
      </Card>
      {x.status === 'cancelled' && <Alert tone="warning">Cancelled{x.cancelReason ? `: ${x.cancelReason}` : ''}. {x.refundDueMinor ? `A refund of ${money(x.refundDueMinor)} is being processed.` : ''}</Alert>}
      <Row wrap gap={10}>
        <Stat label="Token" value={x.tokenNumber ?? '—'} />
        <Stat label="Queue" value={x.queue ? (x.queue.position === 0 ? 'Now' : x.queue.position) : '—'} hint={x.queue ? `~${x.queue.estimatedWaitMinutes} min wait` : undefined} />
      </Row>
      <Stat label="Fee" value={money(x.feeMinor, x.currency)} hint={x.paymentStatus} />
      {active && (
        <Card title="Actions">
          {x.paymentStatus !== 'paid' && <PayButton purpose="consultation" purposeId={x.id} title={`Pay ${money(x.feeMinor, x.currency)}`} onPaid={ap.reload} />}
          {x.mode === 'online' && (
            <View style={{ gap: 6 }}>
              <Button variant="secondary" title="Join video call" onPress={() => notify('Video consultation', 'Video calls are simulated in this demo. A live build connects through the video provider adapter.')} />
              <SimulatedBadge text="SIMULATED VIDEO" />
            </View>
          )}
          {upcoming && <Button variant="secondary" title="Reschedule" onPress={() => setPanel(panel === 'reschedule' ? 'none' : 'reschedule')} />}
          {upcoming && <Button variant="ghost" title="Cancel appointment" onPress={() => setPanel(panel === 'cancel' ? 'none' : 'cancel')} />}
          {panel === 'reschedule' && <Reschedule appt={x} onDone={done} />}
          {panel === 'cancel' && <Cancel appt={x} onDone={done} />}
        </Card>
      )}
      {active && <Card title={x.intake ? 'Pre-visit form · sent' : 'Pre-visit form'}><IntakeForm appt={x} onSaved={ap.reload} /></Card>}
      <PatientVisitSummary vs={x.visitSummary} />
      {x.status === 'completed' && <FollowUpCard appt={x} followUpDate={x.prescriptions?.find((p: any) => p.signedAt && p.followUpDate)?.followUpDate} />}
      {x.prescriptions?.some((p: any) => p.signedAt) && (
        <Card title="Prescriptions from this visit">
          {x.prescriptions.filter((p: any) => p.signedAt).map((p: any) => (
            <View key={p.id} style={{ gap: 8 }}>
              <P>{p.diagnosis ?? 'Prescription'} · {p.items?.length ?? 0} item(s)</P>
              {p.investigations?.length > 0 && <><P small muted>Tests your doctor asked for</P><BookTests rxId={p.id} /></>}
            </View>
          ))}
          <Button variant="secondary" title="Open prescriptions" onPress={() => router.push('/prescriptions')} />
        </Card>
      )}
      {x.status === 'completed' && <ReviewCard appt={x} onDone={ap.reload} />}
    </Screen>
  );
}

function Reschedule({ appt, onDone }: { appt: any; onDone: () => void }) {
  const [slot, setSlot] = useState<string | null>(null);
  const a = useAction();
  if (!appt.policy?.reschedule.ok) return <Alert tone="warning">{appt.policy?.reschedule.reason}</Alert>;
  return (
    <View style={{ gap: 10 }}>
      <P small muted>Pick a new time with the same doctor. Free; up to 2 times.</P>
      <SlotPicker doctorId={appt.doctorId} mode={appt.mode} value={slot} onChange={setSlot} />
      <Alert>{a.error}</Alert>
      <Button title="Move appointment" disabled={!slot} busy={a.busy} onPress={() => a.run(async () => { await api.post(`/appointments/${appt.id}/reschedule`, { scheduledAt: slot }); onDone(); })} />
    </View>
  );
}

function Cancel({ appt, onDone }: { appt: any; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const a = useAction();
  const r = appt.policy?.cancellation;
  return (
    <View style={{ gap: 10 }}>
      <Alert tone={r?.refundPercent === 100 || appt.paymentStatus !== 'paid' ? 'info' : 'warning'}>
        {appt.paymentStatus === 'paid' ? `${r?.label}: ${money(r?.refundMinor ?? 0)} back to your original payment method.` : r?.label}
        {appt.policy?.reschedule.ok ? ' Rescheduling instead is free.' : ''}
      </Alert>
      <Input label="Reason (optional)" value={reason} onChangeText={setReason} />
      <Alert>{a.error}</Alert>
      <Button variant="danger" title="Confirm cancellation" busy={a.busy} onPress={() => a.run(async () => { await api.post(`/appointments/${appt.id}/cancel`, { reason: reason || undefined }); onDone(); })} />
    </View>
  );
}

function ReviewCard({ appt, onDone }: { appt: any; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const a = useAction();
  if (appt.review)
    return (
      <Card title="Your review">
        <Stars value={appt.review.rating} />
        {appt.review.text ? <P small>{appt.review.text}</P> : null}
        {appt.review.reply ? <P small muted>Doctor’s reply: {appt.review.reply}</P> : null}
      </Card>
    );
  return (
    <Card title="How was your visit?">
      <P small muted>Shown with your first name and initial as a verified visit. Please don’t include medical details.</P>
      <Stars value={rating} onChange={setRating} size={28} />
      <Input value={text} onChangeText={setText} placeholder="What went well? What could be better?" multiline accessibilityLabel="Review" />
      <Alert>{a.error}</Alert>
      <Button title="Submit review" disabled={!rating} busy={a.busy} onPress={() => a.run(async () => { await api.post(`/appointments/${appt.id}/review`, { rating, text: text || undefined }); onDone(); })} />
    </Card>
  );
}
