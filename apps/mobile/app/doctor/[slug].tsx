import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Alert, Badge, Button, Card, H1, Input, Loading, P, Pills, Row, Screen, colors } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

/** Calendar date in Bangladesh time (UTC+6), matching the doctors' schedules. */
const dhakaDate = (offset: number) => new Date(Date.now() + 6 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);
const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka' });

export default function DoctorDetail() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const d = useApi<any>(`/doctors/${slug}`);
  const [date, setDate] = useState(dhakaDate(1));
  const [mode, setMode] = useState<'in_person' | 'online'>('in_person');
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const slots = useApi<{ time: string; mode: string; location: string | null }[]>(d.data ? `/doctors/${d.data.id}/slots?date=${date}&mode=${mode}` : null, [date, mode]);
  const a = useAction();

  if (!d.data) return <Loading />;
  const doc = d.data;
  const days = Array.from({ length: 7 }, (_, i) => dhakaDate(i));

  return (
    <Screen>
      <Stack.Screen options={{ title: doc.user.fullName }} />
      <Card>
        <H1>{doc.user.fullName}</H1>
        <P muted>{doc.specialties.join(', ')} · {doc.qualifications.join(', ')}</P>
        <P small muted>{doc.hospitalAffiliation} · {doc.city} · {doc.yearsExperience} years</P>
        <Row wrap>
          {doc.verificationStatus === 'verified' && <Badge tone="success">BMDC verified · {doc.bmdcNumber}</Badge>}
          <Badge tone="info">★ {doc.rating}</Badge>
          <Badge tone="neutral">{doc.languages.join(', ')}</Badge>
        </Row>
        {doc.bio && <P small>{doc.bio}</P>}
      </Card>

      <Card title="Book an appointment">
        <Pills value={mode} onChange={(m) => { setMode(m); setSlot(null); }} options={[{ value: 'in_person', label: `Chamber · ${money(doc.consultationFeeMinor)}` }, { value: 'online', label: `Video · ${money(doc.onlineFeeMinor ?? doc.consultationFeeMinor)}` }]} />
        <Pills value={date} onChange={(v) => { setDate(v); setSlot(null); }} options={days.map((x) => ({ value: x, label: dayLabel(x) }))} />
        {slots.loading ? <Loading /> : slots.data?.length === 0 ? <P muted>No free slots on this day.</P> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {slots.data?.map((s) => {
              const on = slot === s.time;
              return (
                <Pressable key={s.time} onPress={() => setSlot(s.time)} style={{ paddingVertical: 8, width: '30%', alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: on ? colors.teal : colors.border, backgroundColor: on ? colors.teal : '#fff' }} accessibilityState={{ selected: on }}>
                  <Text style={{ color: on ? '#fff' : colors.charcoal }}>{timeLabel(s.time)}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        <Input label="Reason for visit (optional)" value={reason} onChangeText={setReason} placeholder="e.g. Follow-up on blood sugar" />
        <Button
          title={slot ? `Book ${timeLabel(slot)}` : 'Choose a time'}
          disabled={!slot}
          busy={a.busy}
          onPress={() => a.run(async () => {
            const appt = await api.post<{ id: string }>('/appointments', { doctorId: doc.id, scheduledAt: slot, mode, reason: reason || undefined });
            router.replace(`/appointment/${appt.id}`);
          })}
        />
        <Alert>{a.error}</Alert>
      </Card>
    </Screen>
  );
}
