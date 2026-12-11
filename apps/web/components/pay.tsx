'use client';
import { useState } from 'react';
import { CreditCard, X } from 'lucide-react';
import { api, money } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { Alert, Button, Select, SimulatedBadge } from './ui';

type Purpose = 'consultation' | 'diagnostic_test' | 'treatment_deposit' | 'treatment_balance' | 'insurance_premium';

/** Opens the (simulated) payment gateway. Card details are never collected or stored by Revibe Care. */
export function PayButton({ purpose, purposeId, label = 'Pay now', onPaid }: { purpose: Purpose; purposeId: string; label?: string; onPaid?: () => void }) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState('bkash');
  const [intent, setIntent] = useState<{ payment: { reference: string; amountMinor: number; status: string }; description?: string; simulated: boolean } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const a = useAction();
  return (
    <>
      <Button onClick={() => { setKey(crypto.randomUUID()); setIntent(null); setDone(null); setOpen(true); }}>
        <CreditCard className="h-4 w-4" />
        {label}
      </Button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-navy">Checkout <SimulatedBadge label="SIMULATED GATEWAY" /></div>
              <button onClick={() => { setOpen(false); if (done === 'succeeded') onPaid?.(); }} aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            {!intent ? (
              <>
                <Select value={method} onChange={(e) => setMethod(e.target.value)} options={[{ value: 'bkash', label: 'bKash' }, { value: 'nagad', label: 'Nagad' }, { value: 'card', label: 'Card (via gateway)' }, { value: 'bank', label: 'Bank transfer' }]} />
                <Button className="mt-4 w-full" busy={a.busy} onClick={() => a.run(async () => setIntent(await api.post('/payments/intents', { purpose, purposeId, method }, { 'Idempotency-Key': key })))}>Continue</Button>
              </>
            ) : done ? (
              <Alert tone={done === 'succeeded' ? 'success' : 'error'}>{done === 'succeeded' ? `Payment received. Reference ${intent.payment.reference}.` : 'Payment failed. You have not been charged.'}</Alert>
            ) : (
              <>
                <div className="rounded-xl bg-soft p-4 text-sm">
                  <div className="text-muted">{intent.description}</div>
                  <div className="mt-1 text-2xl font-semibold">{money(intent.payment.amountMinor)}</div>
                  <div className="mt-1 text-xs text-muted">Ref {intent.payment.reference}</div>
                </div>
                <p className="mt-3 text-xs text-muted">In production you would be redirected to the payment provider. This demo simulates the provider’s response.</p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => { const r = await api.post<{ status: string }>(`/payments/${intent.payment.reference}/complete`, { outcome: 'fail' }); setDone(r.status); })}>Simulate failure</Button>
                  <Button busy={a.busy} onClick={() => a.run(async () => { const r = await api.post<{ status: string }>(`/payments/${intent.payment.reference}/complete`, { outcome: 'success' }); setDone(r.status); })}>Simulate success</Button>
                </div>
              </>
            )}
            <div className="mt-3"><Alert tone="error">{a.error}</Alert></div>
          </div>
        </div>
      )}
    </>
  );
}
