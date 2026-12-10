import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Badge, Button, Card, H1, Input, Loading, P, Pills, Row, Screen, Stat } from '@/components/ui';
import { RatingText, ReviewList } from '@/components/care';
import { api, fmtDate, fmtDay, money } from '@/lib/api';
import { useAction } from '@/lib/hooks';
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
      <EarningsCard />
      {p.data && <Availability doc={p.data} reload={p.reload} />}
      <MyReviews />
      <Card title="Inbox">
        <Button variant="secondary" title="Messages" onPress={() => router.push('/messages')} />
        <Button variant="secondary" title="Notifications" onPress={() => router.push('/notifications')} />
      </Card>
      <P small muted>Weekly schedule, fees and international referrals are managed in the web portal.</P>
      <Button variant="ghost" title="Sign out" onPress={async () => { await signOut(); router.replace('/login'); }} />
    </Screen>
  );
}

function Availability({ doc, reload }: { doc: any; reload: () => void }) {
  const [hours, setHours] = useState('3');
  const [reason, setReason] = useState('');
  const a = useAction();
  const paused = doc.bookingsPausedUntil && new Date(doc.bookingsPausedUntil) > new Date();
  return (
    <Card title="Availability">
      {paused ? (
        <>
          <Alert tone="warning">New bookings paused until {fmtDate(doc.bookingsPausedUntil)}{doc.pauseReason ? ` · ${doc.pauseReason}` : ''}</Alert>
          <Button variant="secondary" title="Resume bookings" busy={a.busy} onPress={() => a.run(async () => { await api.post('/doctors/me/pause', { hours: 0 }); reload(); })} />
        </>
      ) : (
        <>
          <P small muted>Emergency? Pause new bookings. Existing appointments stay as they are.</P>
          <Pills value={hours} onChange={setHours} options={[{ value: '3', label: '3 hours' }, { value: '12', label: '12 hours' }, { value: '24', label: '1 day' }]} />
          <Input placeholder="Reason shown to patients (optional)" value={reason} onChangeText={setReason} />
          <Button variant="secondary" title="Pause new bookings" busy={a.busy} onPress={() => a.run(async () => { await api.post('/doctors/me/pause', { hours: +hours, reason: reason || undefined }); reload(); })} />
        </>
      )}
      {doc.exceptions?.length > 0 && <P small>Leave: {doc.exceptions.map((e: any) => (e.startDate === e.endDate ? fmtDay(e.startDate) : `${fmtDay(e.startDate)} – ${fmtDay(e.endDate)}`)).join(', ')}</P>}
      <Alert>{a.error}</Alert>
    </Card>
  );
}

function MyReviews() {
  const r = useApi<{ rating: number | null; count: number; items: any[] }>('/doctors/me/reviews');
  return (
    <Card title="Patient reviews" right={r.data ? <RatingText rating={r.data.rating ?? 0} count={r.data.count} /> : null}>
      {r.data ? <ReviewList items={r.data.items.slice(0, 5)} /> : <Loading />}
    </Card>
  );
}

function EarningsCard() {
  const e = useApi<any>('/doctors/me/earnings');
  if (!e.data) return null;
  const x = e.data;
  return (
    <Card title="Earnings · last 30 days">
      <Row gap={10}>
        <Stat label="Consults" value={x.consultsCompleted} />
        <Stat label="Net to you" value={money(x.netMinor)} />
      </Row>
      <P small muted>Online {money(x.onlineMinor)} (platform fee {money(x.platformFeeMinor)}) · chamber cash {money(x.chamberMinor)}</P>
      <Row><Badge tone="warning">{`SETTLEMENT ${x.settlement.status}`}</Badge></Row>
      <P small muted>{x.settlement.note}</P>
    </Card>
  );
}
