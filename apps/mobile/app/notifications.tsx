import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Card, Empty, Loading, P, Screen, colors } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';
import { useApi } from '@/lib/hooks';

/** Maps web portal links in notifications to the matching mobile screen, where one exists. */
function mobileRoute(link?: string | null): string | null {
  if (!link) return null;
  const m = link.match(/^\/app\/(?:patient\/)?(appointments|cases|records|messages)\/([^/?#]+)/);
  if (m) return { appointments: '/appointment/', cases: '/case/', records: '/record/', messages: '/messages/' }[m[1]]! + m[2];
  if (link.includes('/prescriptions')) return '/prescriptions';
  if (link.startsWith('/app/doctor/appointments/')) return `/consult/${link.split('/').pop()}`;
  return null;
}

export default function Notifications() {
  const n = useApi<any[]>('/notifications');
  return (
    <Screen onRefresh={n.reload} refreshing={n.loading}>
      <Button variant="secondary" title="Mark all read" onPress={async () => { await api.post('/notifications/read'); n.reload(); }} />
      {!n.data ? <Loading /> : n.data.length === 0 ? <Empty>You’re all caught up.</Empty> : n.data.map((x) => {
        const to = mobileRoute(x.link);
        return (
          <Card
            key={x.id}
            onPress={async () => {
              if (!x.readAt) await api.post(`/notifications/${x.id}/read`).catch(() => undefined);
              if (to) router.push(to as never);
              else n.reload();
            }}
          >
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              {!x.readAt && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.teal }} />}
              <Text style={{ flex: 1, fontWeight: x.readAt ? '400' : '600', color: colors.navy }}>{x.title}</Text>
            </View>
            {x.body && <P small>{x.body}</P>}
            <P small muted>{fmtDate(x.createdAt)}</P>
          </Card>
        );
      })}
    </Screen>
  );
}
