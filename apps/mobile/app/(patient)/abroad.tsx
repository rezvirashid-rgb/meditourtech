import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Card, Empty, Loading, P, Row, Screen, StatusChip, colors } from '@/components/ui';
import { fmtDay } from '@/lib/api';
import { useApi } from '@/lib/hooks';

export default function Abroad() {
  const c = useApi<any[]>('/cases');
  return (
    <Screen onRefresh={c.reload} refreshing={c.loading}>
      <Card>
        <Text style={{ fontSize: 17, fontWeight: '700', color: colors.navy }}>Treatment abroad</Text>
        <P small muted>Partner hospitals in India, Thailand, Singapore, Malaysia and the UAE quote for your treatment. Your doctor’s advice comes first; ReVibe Care helps you compare options, and never decides for you.</P>
        <Button title="Start a new case" onPress={() => router.push('/case/new')} />
      </Card>
      {!c.data ? <Loading /> : c.data.length === 0 ? <Empty>No cases yet.</Empty> : c.data.map((x) => (
        <Card key={x.id} onPress={() => router.push(`/case/${x.id}`)}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', fontSize: 16, color: colors.navy }}>{x.title}</Text>
              <P small muted>{x.reference} · {x.specialty}</P>
            </View>
            <StatusChip status={x.status} />
          </Row>
          <P small muted>{x._count?.quotations ?? 0} quotation(s) · opened {fmtDay(x.createdAt)}</P>
        </Card>
      ))}
    </Screen>
  );
}
