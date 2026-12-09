import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { PayButton } from '@/components/pay';
import { Alert, Button, Card, H1, Loading, P, Row, Screen, SimulatedBadge, Stat, StatusChip } from '@/components/ui';
import { api, fmtDate, money, notify } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function AppointmentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ap = useApi<any>(`/appointments/${id}`);
  const a = useAction();
  if (!ap.data) return ap.error ? <Screen><Alert>{ap.error}</Alert></Screen> : <Loading />;
  const x = ap.data;
  const active = !['completed', 'cancelled', 'no_show'].includes(x.status);

  return (
    <Screen onRefresh={ap.reload} refreshing={ap.loading}>
      <Card>
        <Row><View style={{ flex: 1 }}><H1>{x.doctor.user.fullName}</H1></View><StatusChip status={x.status} /></Row>
        <P muted>{fmtDate(x.scheduledAt)} · {x.mode === 'online' ? 'Video consultation' : 'Chamber visit'}</P>
        {x.reason && <P small muted>Reason: {x.reason}</P>}
      </Card>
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
          {['booked', 'confirmed'].includes(x.status) && (
            <Button variant="danger" title="Cancel appointment" busy={a.busy} onPress={() => a.run(async () => { await api.post(`/appointments/${x.id}/status`, { status: 'cancelled' }); ap.reload(); })} />
          )}
          <Alert>{a.error}</Alert>
        </Card>
      )}
      {x.prescriptions?.length > 0 && (
        <Card title="Prescriptions from this visit">
          {x.prescriptions.map((p: any) => <P key={p.id}>{p.diagnosis ?? 'Prescription'} · {p.items?.length ?? 0} item(s)</P>)}
          <Button variant="secondary" title="Open prescriptions" onPress={() => router.push('/prescriptions')} />
        </Card>
      )}
    </Screen>
  );
}
