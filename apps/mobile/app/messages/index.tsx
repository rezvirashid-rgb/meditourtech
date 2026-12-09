import { router } from 'expo-router';
import { Text } from 'react-native';
import { Badge, Card, Empty, Loading, P, Row, Screen, colors } from '@/components/ui';
import { fmtDate } from '@/lib/api';
import { useApi } from '@/lib/hooks';

export default function Messages() {
  const t = useApi<any[]>('/threads');
  return (
    <Screen onRefresh={t.reload} refreshing={t.loading}>
      {!t.data ? <Loading /> : t.data.length === 0 ? <Empty>No conversations yet. Case and appointment chats appear here.</Empty> : t.data.map((x) => (
        <Card key={x.id} onPress={() => router.push(`/messages/${x.id}`)}>
          <Row>
            <Text style={{ flex: 1, fontWeight: '600', color: colors.navy }}>{x.title}</Text>
            {x.unread > 0 && <Badge tone="info">{x.unread} new</Badge>}
          </Row>
          <P small muted>{x.lastMessage?.body ?? 'No messages yet'}</P>
          <P small muted>{x.participants.map((p: any) => p.fullName).join(', ')} · {fmtDate(x.lastMessage?.createdAt)}</P>
        </Card>
      ))}
    </Screen>
  );
}
