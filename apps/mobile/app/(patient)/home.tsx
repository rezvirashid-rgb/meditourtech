import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button, Card, H1, P, Row, StatusChip, colors } from '@/components/ui';
import { fmtDate } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { Screen } from '@/components/ui';

function Quick({ icon, title, sub, href }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; href: string }) {
  return (
    <Pressable onPress={() => router.push(href as never)} style={({ pressed }) => [{ flex: 1, minWidth: 150, backgroundColor: '#fff', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.border, gap: 6 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
      <Ionicons name={icon} size={22} color={colors.teal} />
      <Text style={{ fontWeight: '600', color: colors.navy }}>{title}</Text>
      <Text style={{ fontSize: 12, color: colors.muted }}>{sub}</Text>
    </Pressable>
  );
}

export default function Home() {
  const { me, signOut } = useAuth();
  const ap = useApi<any[]>('/appointments/mine');
  const n = useApi<any[]>('/notifications');
  const cases = useApi<any[]>('/cases');
  const upcoming = (ap.data ?? []).filter((a) => !['completed', 'cancelled', 'no_show'].includes(a.status)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)).slice(0, 3);
  const unread = (n.data ?? []).filter((x) => !x.readAt).length;
  const reload = () => { ap.reload(); n.reload(); cases.reload(); };

  return (
    <Screen onRefresh={reload} refreshing={ap.loading}>
      <View style={{ gap: 2 }}>
        <P muted>Welcome back</P>
        <H1>{me?.fullName}</H1>
      </View>
      <Row wrap gap={10}>
        <Quick icon="pulse-outline" title="Symptom check" sub="Find the right specialist" href="/symptom-check" />
        <Quick icon="search-outline" title="Find a doctor" sub="Book chamber or video" href="/(patient)/doctors" />
        <Quick icon="airplane-outline" title="Treatment abroad" sub="Compare hospital quotes" href="/(patient)/abroad" />
        <Quick icon="notifications-outline" title={`Notifications${unread ? ` (${unread})` : ''}`} sub="Updates and reminders" href="/notifications" />
      </Row>

      <Card title="Upcoming visits" right={<Button small variant="ghost" title="All" onPress={() => router.push('/(patient)/appointments')} />}>
        {upcoming.length === 0 ? <P muted>No upcoming visits.</P> : upcoming.map((a) => (
          <Pressable key={a.id} onPress={() => router.push(`/appointment/${a.id}`)} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border, gap: 4 }}>
            <Row><Text style={{ flex: 1, fontWeight: '600', color: colors.charcoal }}>{a.doctor.user.fullName}</Text><StatusChip status={a.status} /></Row>
            <P small muted>{fmtDate(a.scheduledAt)} · {a.mode === 'online' ? 'Video' : 'Chamber'} · token {a.tokenNumber ?? '—'}</P>
          </Pressable>
        ))}
      </Card>

      {(cases.data?.length ?? 0) > 0 && (
        <Card title="Treatment abroad">
          {cases.data!.slice(0, 2).map((c) => (
            <Pressable key={c.id} onPress={() => router.push(`/case/${c.id}`)} style={{ paddingVertical: 6, gap: 4 }}>
              <Row><Text style={{ flex: 1, fontWeight: '600', color: colors.charcoal }}>{c.title}</Text><StatusChip status={c.status} /></Row>
              <P small muted>{c.reference} · {c._count?.quotations ?? 0} quotation(s)</P>
            </Pressable>
          ))}
        </Card>
      )}

      <Card title="More">
        <Button variant="secondary" title="Prescriptions" onPress={() => router.push('/prescriptions')} />
        <Button variant="secondary" title="Messages" onPress={() => router.push('/messages')} />
        <Button variant="ghost" title="Sign out" onPress={async () => { await signOut(); router.replace('/login'); }} />
      </Card>
    </Screen>
  );
}
