import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { api, idempotencyKey, money } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { Alert, Button, Pills, SimulatedBadge, colors } from './ui';

type Purpose = 'consultation' | 'diagnostic_test' | 'treatment_deposit' | 'treatment_balance' | 'insurance_premium';
type Intent = { payment: { reference: string; amountMinor: number; currency?: string; status: string }; description?: string; simulated: boolean };

/**
 * Simulated checkout. ReVibe Care never collects or stores card details: a live build hands off to the
 * gateway's hosted page or wallet app (bKash, Nagad, SSLCommerz). The idempotency key is fixed per
 * checkout so a retried tap cannot create a second charge.
 */
export function PayButton({ purpose, purposeId, title = 'Pay now', onPaid }: { purpose: Purpose; purposeId: string; title?: string; onPaid?: () => void }) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<'bkash' | 'nagad' | 'card' | 'bank'>('bkash');
  const [intent, setIntent] = useState<Intent | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const a = useAction();

  const close = () => {
    setOpen(false);
    if (done === 'succeeded') onPaid?.();
  };

  return (
    <>
      <Button title={title} onPress={() => { setKey(idempotencyKey()); setIntent(null); setDone(null); a.setError(null); setOpen(true); }} />
      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={close} accessibilityLabel="Close checkout" />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 14, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.navy }}>Checkout</Text>
            <SimulatedBadge text="SIMULATED GATEWAY" />
          </View>
          {!intent ? (
            <>
              <Text style={{ color: colors.muted }}>Choose how to pay</Text>
              <Pills value={method} onChange={setMethod} options={[{ value: 'bkash', label: 'bKash' }, { value: 'nagad', label: 'Nagad' }, { value: 'card', label: 'Card (via gateway)' }, { value: 'bank', label: 'Bank transfer' }]} />
              <Button title="Continue" busy={a.busy} onPress={() => a.run(async () => setIntent(await api.post<Intent>('/payments/intents', { purpose, purposeId, method }, { 'Idempotency-Key': key })))} />
            </>
          ) : done ? (
            <>
              <Alert tone={done === 'succeeded' ? 'success' : 'error'}>{done === 'succeeded' ? `Payment received. Reference ${intent.payment.reference}.` : 'Payment failed. You have not been charged.'}</Alert>
              <Button title="Done" onPress={close} />
            </>
          ) : (
            <>
              <View style={{ backgroundColor: colors.bgSoft, borderRadius: 12, padding: 14, gap: 4 }}>
                <Text style={{ color: colors.muted }}>{intent.description ?? 'Amount due'}</Text>
                <Text style={{ fontSize: 24, fontWeight: '700', color: colors.navy }}>{money(intent.payment.amountMinor, intent.payment.currency)}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>Ref {intent.payment.reference}</Text>
              </View>
              <Text style={{ color: colors.muted, fontSize: 13 }}>This demo gateway lets you choose the outcome. No money moves.</Text>
              <Button title="Approve payment" busy={a.busy} onPress={() => a.run(async () => setDone((await api.post<{ status: string }>(`/payments/${intent.payment.reference}/complete`, { outcome: 'success' })).status))} />
              <Button title="Simulate failure" variant="secondary" busy={a.busy} onPress={() => a.run(async () => setDone((await api.post<{ status: string }>(`/payments/${intent.payment.reference}/complete`, { outcome: 'fail' })).status))} />
            </>
          )}
          <Alert>{a.error}</Alert>
        </View>
      </Modal>
    </>
  );
}
