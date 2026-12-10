import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { FavouriteToggle, RatingText, ReviewList, SlotPicker, nextSlotLabel, timeLabel } from '@/components/care';
import { Alert, Badge, Button, Card, H1, Input, Loading, P, Pills, Row, Screen } from '@/components/ui';
import { api, fmtDay, money } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useApi } from '@/lib/hooks';

export default function DoctorDetail() {
  const { slug, followUpOf, date } = useLocalSearchParams<{ slug: string; followUpOf?: string; date?: string }>();
  const { me } = useAuth();
  const d = useApi<any>(`/doctors/${slug}`);
  const reviews = useApi<any[]>(d.data ? `/doctors/${d.data.id}/reviews` : null);
  const profile = useApi<any>(me?.roles.includes('patient') ? '/patients/me' : null);
  const [mode, setMode] = useState<'in_person' | 'online'>('in_person');
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [forWhom, setForWhom] = useState('');
  const a = useAction();

  if (!d.data) return <Loading />;
  const doc = d.data;
  const family: any[] = profile.data?.family ?? [];
  const paused = doc.bookingsPausedUntil && new Date(doc.bookingsPausedUntil) > new Date();

  return (
    <Screen>
      <Stack.Screen options={{ title: doc.user.fullName }} />
      <Card>
        <Row>
          <View style={{ flex: 1 }}><H1>{doc.user.fullName}</H1></View>
          <FavouriteToggle doctorId={doc.id} initial={!!doc.isFavourite} />
        </Row>
        <P muted>{doc.specialties.join(', ')} · {doc.qualifications.join(', ')}</P>
        <P small muted>{doc.hospitalAffiliation} · {doc.city} · {doc.yearsExperience} years</P>
        <Row wrap>
          {doc.verificationStatus === 'verified' && <Badge tone="success">BMDC verified · {doc.bmdcNumber}</Badge>}
          <RatingText rating={doc.rating} count={doc.reviewCount} />
          <Badge tone="neutral">{doc.languages.join(', ')}</Badge>
        </Row>
        {doc.nextSlot && <P small>Next available: {nextSlotLabel(doc.nextSlot.time)}</P>}
        {doc.bio && <P small>{doc.bio}</P>}
      </Card>
      {doc.exceptions?.length > 0 && <Alert tone="warning">Not available {doc.exceptions.map((e: any) => (e.startDate === e.endDate ? fmtDay(e.startDate) : `${fmtDay(e.startDate)} – ${fmtDay(e.endDate)}`)).join(', ')}</Alert>}

      <Card title="Book an appointment">
        {paused && <Alert tone="warning">New bookings are paused for now{doc.pauseReason ? ` (${doc.pauseReason})` : ''}.</Alert>}
        <Pills value={mode} onChange={(m) => { setMode(m); setSlot(null); }} options={[{ value: 'in_person', label: `Chamber · ${money(doc.consultationFeeMinor)}` }, { value: 'online', label: `Video · ${money(doc.onlineFeeMinor ?? doc.consultationFeeMinor)}` }]} />
        {followUpOf ? <Alert tone="success">{`Follow-up visit: half the chamber fee (${money(Math.round(doc.consultationFeeMinor / 2), doc.currency)}).${date ? ` Suggested date: ${date}.` : ''}`}</Alert> : null}
        <SlotPicker doctorId={doc.id} mode={mode} value={slot} onChange={setSlot} initialDate={date} />
        {family.length > 0 && (
          <>
            <P small bold>Who is this for?</P>
            <Pills value={forWhom} onChange={setForWhom} options={[{ value: '', label: 'Myself' }, ...family.map((f) => ({ value: f.id, label: `${f.fullName.split(' ')[0]} (${f.relation})` }))]} />
          </>
        )}
        <Input label="Reason for visit (optional)" value={reason} onChangeText={setReason} placeholder="e.g. Follow-up on blood sugar" />
        <Button
          title={slot ? `Book ${timeLabel(slot)}` : 'Choose a time'}
          disabled={!slot}
          busy={a.busy}
          onPress={() => a.run(async () => {
            const appt = await api.post<{ id: string }>('/appointments', { doctorId: doc.id, scheduledAt: slot, mode, reason: reason || undefined, familyMemberId: forWhom || undefined, followUpOf: followUpOf || undefined });
            router.replace(`/appointment/${appt.id}`);
          })}
        />
        <Alert>{a.error}</Alert>
        <P small muted>Full refund if you cancel 24+ hours before; 50% from 2 to 24 hours before.</P>
      </Card>

      <Card title={`Patient reviews${doc.reviewCount ? ` (${doc.reviewCount})` : ''}`}>
        {reviews.data ? <ReviewList items={reviews.data} /> : <Loading />}
      </Card>
    </Screen>
  );
}
