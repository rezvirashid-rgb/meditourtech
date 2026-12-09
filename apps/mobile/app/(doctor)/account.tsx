import { router } from 'expo-router';
import { Alert, Badge, Button, Card, H1, Loading, P, Row, Screen } from '@/components/ui';
import { money } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';

export default function Account() {
  const { me, signOut } = useAuth();
  const p = useApi<any>('/doctors/me/profile');
  return (
    <Screen onRefresh={p.reload} refreshing={p.loading}>
      <Card>
        <H1>{me?.fullName}</H1>
        {!p.data ? <Loading /> : (
          <>
            <P muted>{p.data.specialties?.join(', ')} · {p.data.hospitalAffiliation}</P>
            <Row wrap>
              <Badge tone={p.data.verificationStatus === 'verified' ? 'success' : 'warning'}>{p.data.verificationStatus}</Badge>
              <Badge tone="neutral">BMDC {p.data.bmdcNumber}</Badge>
            </Row>
            <P small>Chamber {money(p.data.consultationFeeMinor)} · Video {money(p.data.onlineFeeMinor ?? p.data.consultationFeeMinor)}</P>
          </>
        )}
      </Card>
      {!me?.mfaEnabled && <Alert tone="warning">Your role handles patient data. Turn on two-factor authentication in the web portal under Security.</Alert>}
      <Card title="Inbox">
        <Button variant="secondary" title="Messages" onPress={() => router.push('/messages')} />
        <Button variant="secondary" title="Notifications" onPress={() => router.push('/notifications')} />
      </Card>
      <P small muted>Schedules, fees and international referrals are managed in the web portal.</P>
      <Button variant="ghost" title="Sign out" onPress={async () => { await signOut(); router.replace('/login'); }} />
    </Screen>
  );
}
