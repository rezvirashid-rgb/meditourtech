import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Badge, Button, Input, Loading, colors } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction, useApi } from '@/lib/hooks';

export default function Thread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const t = useApi<any>(`/threads/${id}`);
  const [body, setBody] = useState('');
  const a = useAction();
  const scroll = useRef<ScrollViewInstance>(null);

  // Light polling keeps the conversation fresh; a live build would use the realtime socket and push.
  useEffect(() => {
    const iv = setInterval(() => t.reload(), 8000);
    return () => clearInterval(iv);
  }, [t.reload]);

  if (!t.data) return t.error ? <Alert>{t.error}</Alert> : <Loading />;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: t.data.title }} />
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 8 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
        <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center' }}>{t.data.participants.map((p: any) => p.user.fullName).join(', ')}</Text>
        {t.data.messages.map((m: any) => {
          if (m.kind === 'system') return <Text key={m.id} style={{ textAlign: 'center', color: colors.muted, fontSize: 12 }}>{m.body} · {fmtDate(m.createdAt)}</Text>;
          const mine = m.senderId === me?.id;
          return (
            <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%', backgroundColor: mine ? colors.teal : '#fff', borderRadius: 16, padding: 10, borderWidth: mine ? 0 : 1, borderColor: colors.border, gap: 2 }}>
              {!mine && (
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  <Text style={{ color: colors.teal, fontSize: 12, fontWeight: '600' }}>{m.sender?.fullName ?? 'ReVibe Care assistant'}</Text>
                  {m.kind === 'agent_draft' && <Badge tone="warning">AI draft</Badge>}
                </View>
              )}
              <Text style={{ color: mine ? '#fff' : colors.charcoal, fontSize: 15 }}>{m.body}</Text>
              <Text style={{ color: mine ? 'rgba(255,255,255,0.7)' : colors.muted, fontSize: 10 }}>{fmtDate(m.createdAt)}</Text>
            </View>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#fff' }}>
        <View style={{ flex: 1 }}>
          <Input value={body} onChangeText={setBody} placeholder="Message (no card numbers or passwords)" />
        </View>
        <Button title="Send" disabled={!body.trim()} busy={a.busy} onPress={() => a.run(async () => { await api.post(`/threads/${id}/messages`, { body }); setBody(''); t.reload(); })} />
      </View>
      {a.error && <View style={{ padding: 8 }}><Alert>{a.error}</Alert></View>}
    </KeyboardAvoidingView>
  );
}
