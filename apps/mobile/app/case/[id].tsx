import { Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { PayButton } from '@/components/pay';
import { AiNotice, Alert, Badge, Button, Card, Divider, H1, Loading, P, Row, Screen, SectionLabel, StatusChip, colors } from '@/components/ui';
import { api, confirm, fmtDate, fmtDay, label, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const COUNTRY: Record<string, string> = { IN: 'India', TH: 'Thailand', SG: 'Singapore', MY: 'Malaysia', AE: 'UAE', BD: 'Bangladesh' };

export default function CaseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cs = useApi<any>(`/cases/${id}`);
  const c = cs.data;
  const cmp = useApi<any>(c && c.quotations.length ? `/cases/${id}/quotations/compare` : null, [c?.quotations.length, c?.status]);
  const a = useAction();
  if (!c) return cs.error ? <Screen><Alert>{cs.error}</Alert></Screen> : <Loading />;

  const isOwner = c.access === 'owner';
  const canSelect = isOwner && ['quotes_received', 'patient_deciding'].includes(c.status);
  const shared = !!c.shareConsentAt;
  const reload = () => { cs.reload(); cmp.reload(); };

  return (
    <Screen onRefresh={reload} refreshing={cs.loading}>
      <Stack.Screen options={{ title: c.reference }} />
      <Card>
        <Row><View style={{ flex: 1 }}><H1>{c.title}</H1></View><StatusChip status={c.status} /></Row>
        <P muted>{c.specialty} · opened {fmtDay(c.createdAt)}</P>
        <P small>Preferred: {c.preferredCountries.map((x: string) => COUNTRY[x] ?? x).join(', ')}</P>
        {c.summary && <P small muted>{c.summary}</P>}
        <Button
          variant="secondary"
          title="Case chat"
          busy={a.busy}
          onPress={() => a.run(async () => { const t = await api.post<{ id: string }>(`/cases/${c.id}/thread`); router.push(`/messages/${t.id}`); })}
        />
      </Card>

      {isOwner && (
        <Card title="Sharing with hospitals">
          <P small muted>{shared ? `Hospitals asked to quote can see your attached documents (since ${fmtDate(c.shareConsentAt)}).` : 'Hospitals only see a de-identified summary. Allow sharing so they can review your reports before quoting.'}</P>
          <Button variant={shared ? 'secondary' : 'primary'} title={shared ? 'Stop sharing documents' : 'Allow hospitals to see my documents'} busy={a.busy} onPress={() => a.run(async () => { await api.post(`/cases/${c.id}/share-consent`, { share: !shared }); reload(); })} />
        </Card>
      )}

      {c.quotations.length > 0 && (
        <Card title="Quotations">
          {!cmp.data ? <Loading /> : (
            <View style={{ gap: 12 }}>
              {cmp.data.analysis && (
                <View style={{ gap: 6 }}>
                  <AiNotice text={cmp.data.analysis.narrative} simulated={cmp.data.analysis.simulated} />
                  {cmp.data.analysis.keyDifferences.map((k: string) => <P key={k} small>• {k}</P>)}
                  {cmp.data.analysis.questionsToAsk.length > 0 && <P small><Text style={{ fontWeight: '600' }}>Questions to ask: </Text>{cmp.data.analysis.questionsToAsk.join(' ')}</P>}
                </View>
              )}
              {cmp.data.matrix.map((q: any) => (
                <View key={q.quotationId} style={{ borderWidth: 1, borderColor: q.quotationId === c.selectedQuotationId ? colors.teal : colors.border, borderRadius: 14, padding: 14, gap: 6 }}>
                  <Row>
                    <Text style={{ flex: 1, fontWeight: '700', fontSize: 16, color: colors.navy }}>{q.hospital.name}</Text>
                    {q.lowestPrice && <Badge tone="success">Lowest</Badge>}
                  </Row>
                  <P small muted>{q.hospital.city}, {COUNTRY[q.hospital.country] ?? q.hospital.country} · {q.hospital.accreditations.join(', ')}</P>
                  <Text style={{ fontSize: 22, fontWeight: '700', color: colors.navy }}>{money(q.totalMinor, q.currency)}</Text>
                  <P small muted>≈ {money(q.indicativeBdtMinor)}{q.vsLowestPct ? ` · +${q.vsLowestPct}%` : ''} · {q.lengthOfStayDays} days</P>
                  {cmp.data.allInclusions.map((inc: string) => {
                    const has = q.inclusions.includes(inc);
                    return <Text key={inc} style={{ fontSize: 13, color: has ? colors.charcoal : colors.muted, textDecorationLine: has ? 'none' : 'line-through' }}>{has ? '✓' : '✕'} {inc}</Text>;
                  })}
                  <P small muted>Valid until {fmtDay(q.validUntil)}{q.expired ? ' (expired)' : ''}</P>
                  {q.quotationId === c.selectedQuotationId && <Badge tone="success">Selected</Badge>}
                  {canSelect && !q.expired && (
                    <Button
                      title="Choose this hospital"
                      busy={a.busy}
                      onPress={() => confirm('Choose hospital', `Choose ${q.hospital.name}? You can still discuss with your doctor before paying.`, () => a.run(async () => { await api.post(`/cases/${c.id}/quotations/${q.quotationId}/select`); reload(); }), 'Choose')}
                    />
                  )}
                </View>
              ))}
              <P small muted>{cmp.data.fxNote}</P>
            </View>
          )}
        </Card>
      )}

      {c.booking && (
        <Card title="Booking & travel" right={<StatusChip status={c.booking.status} />}>
          <P small>Total quoted: <Text style={{ fontWeight: '700' }}>{money(c.booking.totalMinor, c.booking.currency)}</Text>. A 20% deposit confirms your admission; the hospital invoices the balance.</P>
          {isOwner && c.booking.status === 'pending_payment' && <PayButton purpose="treatment_deposit" purposeId={c.booking.id} title="Pay 20% deposit" onPaid={reload} />}
          {isOwner && c.booking.status === 'confirmed' && <PayButton purpose="treatment_balance" purposeId={c.booking.id} title="Pay balance" onPaid={reload} />}
          <SectionLabel>Travel checklist</SectionLabel>
          {c.booking.travelItems.map((t: any) => (
            <Row key={t.id}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '500', color: colors.charcoal, textTransform: 'capitalize' }}>{label(t.type)}</Text>
                {t.details && <P small muted>{t.details}</P>}
              </View>
              <StatusChip status={t.status} />
            </Row>
          ))}
        </Card>
      )}

      <Card title="Timeline">
        {c.events.map((e: any, i: number) => (
          <View key={e.id}>
            {i > 0 && <Divider />}
            <P small muted>{fmtDate(e.createdAt)}</P>
            <P small>{e.message}</P>
          </View>
        ))}
      </Card>
      <Alert>{a.error}</Alert>
    </Screen>
  );
}
