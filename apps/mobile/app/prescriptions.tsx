import { Text, View } from 'react-native';
import { Card, Divider, Empty, Loading, P, Screen, SectionLabel, colors } from '@/components/ui';
import { fmtDate, fmtDay } from '@/lib/api';
import { useApi } from '@/lib/hooks';

export default function Prescriptions() {
  const rx = useApi<any[]>('/prescriptions/mine');
  return (
    <Screen onRefresh={rx.reload} refreshing={rx.loading}>
      {!rx.data ? <Loading /> : rx.data.length === 0 ? <Empty>No prescriptions yet.</Empty> : rx.data.map((p) => (
        <Card key={p.id} title={p.diagnosis ?? 'Prescription'}>
          <P small muted>{p.doctor.user.fullName} · signed {fmtDate(p.signedAt)}</P>
          {p.items.map((it: any, i: number) => (
            <View key={i}>
              {i > 0 && <Divider />}
              <Text style={{ fontWeight: '600', color: colors.charcoal }}>{it.drug} {it.dose}</Text>
              <P small muted>{it.frequency} · {it.duration}{it.instructions ? ` · ${it.instructions}` : ''}</P>
            </View>
          ))}
          {p.investigations?.length > 0 && <><SectionLabel>Tests</SectionLabel><P small>{p.investigations.join(', ')}</P></>}
          {p.advice && <><SectionLabel>Advice</SectionLabel><P small>{p.advice}</P></>}
          {p.followUpDate && <P small muted>Follow up on {fmtDay(p.followUpDate)}</P>}
        </Card>
      ))}
    </Screen>
  );
}
