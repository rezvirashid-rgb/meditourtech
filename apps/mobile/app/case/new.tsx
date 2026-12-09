import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Alert, Button, Card, Input, Loading, P, Row, Screen, SectionLabel, colors } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const COUNTRIES = [
  { code: 'IN', name: 'India' },
  { code: 'TH', name: 'Thailand' },
  { code: 'SG', name: 'Singapore' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'AE', name: 'UAE' },
];

function Check({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: on ? colors.teal : colors.border, backgroundColor: on ? colors.teal : '#fff', alignItems: 'center', justifyContent: 'center' }}>
        {on && <Text style={{ color: '#fff', fontWeight: '700' }}>✓</Text>}
      </View>
      <Text style={{ flex: 1, color: colors.charcoal }}>{label}</Text>
    </Pressable>
  );
}

export default function NewCase() {
  const treatments = useApi<{ id: string; name: string; specialty: string }[]>('/treatments');
  const records = useApi<any[]>('/patients/me/records');
  const [treatmentId, setTreatmentId] = useState('');
  const [summary, setSummary] = useState('');
  const [countries, setCountries] = useState<string[]>(['IN', 'TH']);
  const [recordIds, setRecordIds] = useState<string[]>([]);
  const [share, setShare] = useState(false);
  const a = useAction();
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const t = treatments.data?.find((x) => x.id === treatmentId);

  return (
    <Screen>
      <P small muted>Tell us what treatment your doctor has suggested. Hospitals send quotations; you compare and decide.</P>
      <Card title="Treatment">
        {!treatments.data ? <Loading /> : treatments.data.map((x) => <Check key={x.id} on={treatmentId === x.id} label={`${x.name} · ${x.specialty}`} onPress={() => setTreatmentId(x.id)} />)}
      </Card>
      <Card title="Details">
        <Input label="What has your doctor advised?" value={summary} onChangeText={setSummary} multiline placeholder="e.g. Orthopaedic surgeon advised knee replacement for osteoarthritis" />
        <SectionLabel>Preferred countries</SectionLabel>
        {COUNTRIES.map((c) => <Check key={c.code} on={countries.includes(c.code)} label={c.name} onPress={() => setCountries(toggle(countries, c.code))} />)}
      </Card>
      <Card title="Attach records">
        {records.data?.length ? records.data.map((r) => <Check key={r.id} on={recordIds.includes(r.id)} label={r.title} onPress={() => setRecordIds(toggle(recordIds, r.id))} />) : <P small muted>No records uploaded yet.</P>}
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '600', color: colors.charcoal }}>Share attached documents with quoting hospitals</Text>
            <P small muted>Off by default. Hospitals see a de-identified summary until you allow this. You can stop sharing at any time.</P>
          </View>
          <Switch value={share} onValueChange={setShare} trackColor={{ true: colors.teal }} />
        </Row>
      </Card>
      <Button
        title="Submit case"
        disabled={!t || countries.length === 0}
        busy={a.busy}
        onPress={() => a.run(async () => {
          const c = await api.post<{ id: string }>('/cases', { title: t!.name, specialty: t!.specialty, treatmentId: t!.id, summary: summary || undefined, preferredCountries: countries, recordIds, shareWithHospitals: share, submit: true });
          router.replace(`/case/${c.id}`);
        })}
      />
      <Alert>{a.error}</Alert>
    </Screen>
  );
}
