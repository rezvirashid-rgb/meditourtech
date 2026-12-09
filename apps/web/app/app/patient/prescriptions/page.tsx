'use client';
import { FileDown } from 'lucide-react';
import { Button, Card, Empty, Loading, PageHeader, fmtDate, fmtDay } from '@/components/ui';
import { openRxPdf } from '@/components/clinical';
import { useApi } from '@/lib/hooks';

export default function Prescriptions() {
  const rx = useApi<any[]>('/prescriptions/mine');
  if (!rx.data) return <Loading />;
  return (
    <>
      <PageHeader title="Prescriptions" subtitle="Digitally signed by your doctor." />
      {!rx.data.length && <Empty>No prescriptions yet.</Empty>}
      <div className="space-y-4">
        {rx.data.map((p) => (
          <Card key={p.id} title={<span id={p.id}>{p.diagnosis ?? 'Prescription'}</span>} actions={<Button variant="secondary" onClick={() => openRxPdf(p.id)}><FileDown className="h-4 w-4" />PDF</Button>}>
            <div className="text-xs text-muted">Dr. {p.doctor.user.fullName} · signed {fmtDate(p.signedAt)}</div>
            <table className="mt-3 w-full text-sm">
              <tbody>{(p.items as any[]).map((i, k) => <tr key={k} className="border-b border-line/60"><td className="py-1.5 font-medium">{i.drug}</td><td>{i.dose}</td><td>{i.frequency}</td><td>{i.duration}</td><td className="text-muted">{i.instructions}</td></tr>)}</tbody>
            </table>
            {p.investigations?.length > 0 && <p className="mt-2 text-sm">Tests: {p.investigations.join(', ')}</p>}
            {p.advice && <p className="mt-2 text-sm">Advice: {p.advice}</p>}
            {p.followUpDate && <p className="mt-2 text-sm font-medium text-teal">Follow-up: {fmtDay(p.followUpDate)}</p>}
          </Card>
        ))}
      </div>
    </>
  );
}
