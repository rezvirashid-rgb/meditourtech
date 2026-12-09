import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { AppointmentStatus, nextStates } from '@medtour/shared';
import { Button, Card, P, Row, StatusChip, colors } from './ui';
import { api, fmtDate, money } from '@/lib/api';
import { useAction } from '@/lib/hooks';

export const NEXT_LABEL: Record<string, string> = { checked_in: 'Check in', in_consultation: 'Start consult', completed: 'Complete', no_show: 'No-show', confirmed: 'Confirm' };
export const dhakaToday = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

/** One appointment row for the doctor, with the moves allowed by the shared appointment state machine. */
export function DoctorApptRow({ x, onChanged }: { x: any; onChanged: () => void }) {
  const a = useAction();
  const moves = nextStates(AppointmentStatus, x.status).filter((s) => s !== 'cancelled');
  const move = (s: string) =>
    a.run(async () => {
      await api.post(`/appointments/${x.id}/status`, { status: s });
      onChanged();
      if (s === 'in_consultation') router.push(`/consult/${x.id}`);
    });
  return (
    <Card onPress={() => router.push(`/consult/${x.id}`)}>
      <Row>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.turquoise100, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.teal, fontWeight: '700' }}>{x.tokenNumber ?? '–'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '600', fontSize: 16, color: colors.navy }}>{x.patient.user.fullName}</Text>
          <P small muted>{fmtDate(x.scheduledAt)} · {x.mode === 'online' ? 'Video' : 'Chamber'} · {money(x.feeMinor)} {x.paymentStatus}</P>
        </View>
        <StatusChip status={x.status} />
      </Row>
      {x.reason && <P small muted>“{x.reason}”</P>}
      {moves.length > 0 && (
        <Row wrap>
          {moves.map((s) => <Button key={s} small variant={s === 'no_show' ? 'ghost' : 'secondary'} title={NEXT_LABEL[s] ?? s} busy={a.busy} onPress={() => move(s)} />)}
        </Row>
      )}
      {a.error && <P small style={{ color: colors.error }}>{a.error}</P>}
    </Card>
  );
}
