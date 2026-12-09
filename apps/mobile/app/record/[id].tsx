import { Stack, useLocalSearchParams } from 'expo-router';
import { AiSummary, type RecordSummary } from '@/components/clinical';
import { Alert, Button, Card, Loading, P, Screen } from '@/components/ui';
import { api, fmtDay, label } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function RecordDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const recs = useApi<any[]>('/patients/me/records');
  const s = useApi<RecordSummary>(`/ai/records/${id}/summary`);
  const a = useAction();
  const rec = recs.data?.find((r) => r.id === id);

  return (
    <Screen onRefresh={() => { recs.reload(); s.reload(); }} refreshing={s.loading}>
      <Stack.Screen options={{ title: rec?.title ?? 'Health record' }} />
      {rec && (
        <Card title={rec.title}>
          <P small muted>{label(rec.type)} · {fmtDay(rec.recordDate ?? rec.createdAt)} · {rec.file?.fileName}</P>
        </Card>
      )}
      <Card title="AI summary">
        {s.loading && !s.data ? <Loading /> : s.data ? <AiSummary data={s.data} /> : <Alert>{s.error}</Alert>}
        <Button variant="secondary" title="Re-run summary" busy={a.busy} onPress={() => a.run(async () => { await api.post(`/ai/records/${id}/summarize`); s.reload(); })} />
        <Alert>{a.error}</Alert>
      </Card>
    </Screen>
  );
}
