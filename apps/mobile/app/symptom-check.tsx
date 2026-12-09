import { useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { AiNotice, Alert, Button, Card, Input, P, Screen, SectionLabel, colors } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';

type Result = {
  runId: string;
  simulated: boolean;
  disclaimer: string;
  urgent: boolean;
  urgentMessage: string | null;
  suggestedSpecialties: { specialty: string; reason: string }[];
  explanation: string;
  questionsToAskDoctor: string[];
  doctors: { id: string; slug: string; user: { fullName: string }; specialties: string[]; city: string }[];
};

/** Patient Navigator: points to the right kind of doctor. It never diagnoses; red flags escalate to urgent care. */
export default function SymptomCheck() {
  const [symptoms, setSymptoms] = useState('');
  const [days, setDays] = useState('');
  const [r, setR] = useState<Result | null>(null);
  const a = useAction();

  return (
    <Screen>
      <AiNotice text="This assistant helps you find the right specialist. It does not diagnose. In an emergency call 999 or go to the nearest hospital." />
      <Card>
        <Input label="Describe your symptoms" value={symptoms} onChangeText={setSymptoms} multiline placeholder="e.g. Knee pain for 3 months, worse when climbing stairs" />
        <Input label="How many days? (optional)" value={days} onChangeText={setDays} keyboardType="number-pad" />
        <Button title="Get guidance" disabled={symptoms.trim().length < 3} busy={a.busy} onPress={() => a.run(async () => setR(await api.post<Result>('/ai/navigator', { symptoms, durationDays: days ? +days : undefined })))} />
        <Alert>{a.error}</Alert>
      </Card>
      {r && (
        <>
          {r.urgent && (
            <View style={{ backgroundColor: colors.error, borderRadius: 16, padding: 16, gap: 4 }}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 17 }}>Seek urgent care now</Text>
              <Text style={{ color: '#fff' }}>{r.urgentMessage}</Text>
            </View>
          )}
          <Card title="Guidance">
            <AiNotice text={r.disclaimer} simulated={r.simulated} />
            <P>{r.explanation}</P>
            <SectionLabel>Suggested specialties</SectionLabel>
            {r.suggestedSpecialties.map((s) => (
              <View key={s.specialty} style={{ gap: 2 }}>
                <Text style={{ fontWeight: '600', color: colors.navy }}>{s.specialty}</Text>
                <P small muted>{s.reason}</P>
              </View>
            ))}
            <SectionLabel>Questions to ask your doctor</SectionLabel>
            {r.questionsToAskDoctor.map((q) => <P key={q} small>• {q}</P>)}
          </Card>
          {r.doctors?.length > 0 && (
            <Card title="Doctors you could see">
              {r.doctors.slice(0, 5).map((d) => (
                <Button key={d.id} variant="secondary" title={`${d.user.fullName} · ${d.specialties[0]} · ${d.city}`} onPress={() => router.push(`/doctor/${d.slug}`)} />
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
