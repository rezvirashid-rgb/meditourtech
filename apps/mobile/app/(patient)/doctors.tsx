import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { FavouriteToggle, RatingText, nextSlotLabel } from '@/components/care';
import { Card, Empty, Input, Loading, P, Pills, Row, Screen, colors } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';

type Quick = '' | 'today' | 'female' | 'male' | 'rated' | 'mine';
const QUICK: { value: Quick; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'today', label: 'Available today' },
  { value: 'mine', label: 'My doctors' },
  { value: 'female', label: 'Female doctor' },
  { value: 'male', label: 'Male doctor' },
  { value: 'rated', label: 'Rated 4+' },
];

export default function Doctors() {
  const params = useLocalSearchParams<{ specialty?: string }>();
  const [q, setQ] = useState('');
  const [specialty, setSpecialty] = useState(params.specialty ?? '');
  const [quick, setQuick] = useState<Quick>('');
  const [sort, setSort] = useState<'' | 'soonest' | 'fee'>('');
  const specs = useApi<{ specialty: string; count: number }[]>('/doctors/specialties');
  const qs = new URLSearchParams({
    ...(q && { q }),
    ...(specialty && { specialty }),
    ...(sort && { sort }),
    ...(quick === 'today' && { availableToday: 'true' }),
    ...(quick === 'mine' && { favourites: 'true' }),
    ...((quick === 'female' || quick === 'male') && { gender: quick }),
    ...(quick === 'rated' && { minRating: '4' }),
  }).toString();
  const list = useApi<{ items: any[]; total: number }>(`/doctors?${qs}`);

  return (
    <Screen onRefresh={list.reload} refreshing={list.loading}>
      <Input placeholder="Search by name, hospital or condition" value={q} onChangeText={setQ} autoCorrect={false} returnKeyType="search" />
      <Pills value={quick} onChange={setQuick} options={QUICK} />
      <Pills value={specialty} onChange={setSpecialty} options={[{ value: '', label: 'All specialties' }, ...(specs.data ?? []).map((s) => ({ value: s.specialty, label: s.specialty }))]} />
      <Pills value={sort} onChange={setSort} options={[{ value: '', label: 'Best rated' }, { value: 'soonest', label: 'Soonest' }, { value: 'fee', label: 'Lowest fee' }]} />
      {list.loading && !list.data ? <Loading /> : list.data?.items.length === 0 ? <Empty>{quick === 'mine' ? 'Tap the heart on a doctor to save them here.' : 'No doctors match.'}</Empty> : (
        <>
          <P small muted>{list.data?.total ?? 0} verified doctors</P>
          {list.data?.items.map((d) => (
            <Card key={d.id} onPress={() => router.push(`/doctor/${d.slug}`)}>
              <Row>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 16, fontWeight: '600', color: colors.navy }}>{d.user.fullName}</Text>
                  <P small muted>{d.specialties.join(', ')} · {d.yearsExperience} yrs</P>
                  <P small muted>{d.hospitalAffiliation} · {d.city}</P>
                  <Row gap={10}>
                    <RatingText rating={d.rating} count={d.reviewCount} />
                    <Text style={{ fontSize: 12, color: d.nextSlot ? colors.success : colors.muted }}>{d.onLeave ? 'On leave today' : nextSlotLabel(d.nextSlot?.time) ?? 'No free slot in 2 weeks'}</Text>
                  </Row>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 10 }}>
                  <FavouriteToggle key={`${d.id}-${d.isFavourite}`} doctorId={d.id} initial={!!d.isFavourite} />
                  <Text style={{ fontWeight: '700', color: colors.navy }}>{money(d.consultationFeeMinor, d.currency)}</Text>
                </View>
              </Row>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
