import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { Badge, Card, Empty, Input, Loading, P, Pills, Row, Screen, colors } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';

export default function Doctors() {
  const params = useLocalSearchParams<{ specialty?: string }>();
  const [q, setQ] = useState('');
  const [specialty, setSpecialty] = useState(params.specialty ?? '');
  const specs = useApi<{ specialty: string; count: number }[]>('/doctors/specialties');
  const qs = new URLSearchParams({ pageSize: '30', ...(q && { q }), ...(specialty && { specialty }) }).toString();
  const list = useApi<{ items: any[]; total: number }>(`/doctors?${qs}`);

  return (
    <Screen onRefresh={list.reload} refreshing={list.loading}>
      <Input placeholder="Search by name, hospital or condition" value={q} onChangeText={setQ} autoCorrect={false} returnKeyType="search" />
      <Pills value={specialty} onChange={setSpecialty} options={[{ value: '', label: 'All' }, ...(specs.data ?? []).map((s) => ({ value: s.specialty, label: s.specialty }))]} />
      {list.loading && !list.data ? <Loading /> : list.data?.items.length === 0 ? <Empty>No doctors match.</Empty> : (
        <>
          <P small muted>{list.data?.total ?? 0} verified doctors</P>
          {list.data?.items.map((d) => (
            <Card key={d.id} onPress={() => router.push(`/doctor/${d.slug}`)}>
              <Row>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 16, fontWeight: '600', color: colors.navy }}>{d.user.fullName}</Text>
                  <P small muted>{d.specialties.join(', ')} · {d.yearsExperience} yrs</P>
                  <P small muted>{d.hospitalAffiliation} · {d.city}</P>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={{ fontWeight: '700', color: colors.navy }}>{money(d.consultationFeeMinor, d.currency)}</Text>
                  <Badge tone="success">★ {d.rating}</Badge>
                </View>
              </Row>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
