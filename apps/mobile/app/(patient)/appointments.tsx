import { useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Card, Empty, Loading, P, Pills, Row, Screen, StatusChip, colors } from '@/components/ui';
import { fmtDate, money } from '@/lib/api';
import { useApi } from '@/lib/hooks';

export default function Appointments() {
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const ap = useApi<any[]>('/appointments/mine');
  const done = (s: string) => ['completed', 'cancelled', 'no_show'].includes(s);
  const rows = (ap.data ?? []).filter((a) => (tab === 'past' ? done(a.status) : !done(a.status))).sort((a, b) => (tab === 'past' ? b.scheduledAt.localeCompare(a.scheduledAt) : a.scheduledAt.localeCompare(b.scheduledAt)));

  return (
    <Screen onRefresh={ap.reload} refreshing={ap.loading}>
      <Pills value={tab} onChange={setTab} options={[{ value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }]} />
      {!ap.data ? <Loading /> : rows.length === 0 ? <Empty>{tab === 'upcoming' ? 'No upcoming visits. Find a doctor to book one.' : 'No past visits yet.'}</Empty> : rows.map((a) => (
        <Card key={a.id} onPress={() => router.push(`/appointment/${a.id}`)}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', fontSize: 16, color: colors.navy }}>{a.doctor.user.fullName}</Text>
              <P small muted>{a.doctor.specialties.join(', ')}</P>
            </View>
            <StatusChip status={a.status} />
          </Row>
          <P small>{fmtDate(a.scheduledAt)} · {a.mode === 'online' ? 'Video' : 'Chamber'} · token {a.tokenNumber ?? '—'}</P>
          <P small muted>{money(a.feeMinor, a.currency)} · {a.paymentStatus}</P>
        </Card>
      ))}
    </Screen>
  );
}
