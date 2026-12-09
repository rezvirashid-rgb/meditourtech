import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Alert, Button, Card, Empty, Input, Loading, P, Pills, Row, Screen, StatusChip, colors } from '@/components/ui';
import { api, fmtDay, label } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const TYPES = ['lab_report', 'imaging', 'prescription', 'discharge_summary', 'other'] as const;

export default function Records() {
  const r = useApi<any[]>('/patients/me/records');
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<(typeof TYPES)[number]>('lab_report');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const a = useAction();

  const upload = () =>
    a.run(async () => {
      if (!file) throw new Error('Choose a file first');
      const fd = new FormData();
      // Native FormData takes a {uri,name,type} descriptor; the web build has a real File.
      if (Platform.OS === 'web' && file.file) fd.append('file', file.file);
      else fd.append('file', { uri: file.uri, name: file.name, type: file.mimeType ?? 'application/octet-stream' } as unknown as Blob);
      fd.append('type', type);
      fd.append('title', title || file.name);
      const rec = await api.upload<{ id: string }>('/patients/records', fd);
      setOpen(false);
      setFile(null);
      setTitle('');
      r.reload();
      router.push(`/record/${rec.id}`);
    });

  return (
    <Screen onRefresh={r.reload} refreshing={r.loading}>
      {!open ? (
        <Button title="Upload a report" onPress={() => setOpen(true)} />
      ) : (
        <Card title="Upload a report">
          <Pills value={type} onChange={setType} options={TYPES.map((t) => ({ value: t, label: label(t) }))} />
          <Input label="Title" value={title} onChangeText={setTitle} placeholder="e.g. CBC March 2026" />
          <Button
            variant="secondary"
            title={file ? `Selected: ${file.name}` : 'Choose PDF, image or text file'}
            onPress={async () => {
              const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*', 'text/plain'], copyToCacheDirectory: true });
              if (!res.canceled) setFile(res.assets[0]);
            }}
          />
          <P small muted>The document assistant extracts findings for your doctor to review. Only you, and people you give consent to, can see your records.</P>
          <Row>
            <View style={{ flex: 1 }}><Button title="Upload" busy={a.busy} onPress={upload} /></View>
            <View style={{ flex: 1 }}><Button title="Cancel" variant="secondary" onPress={() => setOpen(false)} /></View>
          </Row>
          <Alert>{a.error}</Alert>
        </Card>
      )}
      {!r.data ? <Loading /> : r.data.length === 0 ? <Empty>No records yet. Upload lab reports, scans and discharge summaries to keep them in one place.</Empty> : r.data.map((x) => (
        <Card key={x.id} onPress={() => router.push(`/record/${x.id}`)}>
          <Row>
            <Text style={{ flex: 1, fontWeight: '600', fontSize: 15, color: colors.navy }}>{x.title}</Text>
            <StatusChip status={x.aiStatus} />
          </Row>
          <P small muted>{label(x.type)} · {fmtDay(x.recordDate ?? x.createdAt)}</P>
          {x.extracted?.summary && <P small>{x.extracted.summary}</P>}
        </Card>
      ))}
    </Screen>
  );
}
