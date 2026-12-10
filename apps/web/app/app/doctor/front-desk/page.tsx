'use client';
import { useState } from 'react';
import { MonitorPlay, UserPlus } from 'lucide-react';
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, PageHeader, Stat, StatusChip, fmtDate } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

/** Front desk: queue, walk-ins, check-in and chamber cash. No clinical content is shown here. */
export default function FrontDesk() {
  const day = useApi<any>('/front-desk/today');
  const [w, setW] = useState({ fullName: '', phone: '', reason: '' });
  const a = useAction();
  if (!day.data) return day.error ? <Alert tone="error">{day.error}</Alert> : <Loading />;
  const d = day.data;
  const list: any[] = d.appointments;
  const act = (path: string, ok: string) => a.run(async () => { await api.post(path, {}); day.reload(); }, ok);
  return (
    <>
      <PageHeader
        title="Front desk"
        subtitle={`${d.doctor.name} · ${new Date(`${d.date}T12:00:00+06:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        actions={<a href={`/queue/${d.doctor.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm text-teal"><MonitorPlay className="h-4 w-4" />Waiting-room screen ↗</a>}
      />
      <div className="grid gap-4 md:grid-cols-4">
        <Stat label="Today" value={list.length} />
        <Stat label="Checked in" value={list.filter((x) => x.status === 'checked_in').length} />
        <Stat label="Completed" value={list.filter((x) => x.status === 'completed').length} />
        <Stat label="Cash collected" value={money(list.reduce((s, x) => s + (x.cashPaidMinor ?? 0), 0))} />
      </div>
      <Alert tone="error">{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Queue" className="lg:col-span-2">
          {!list.length ? <Empty>No patients yet today.</Empty> : (
            <div className="divide-y divide-line">
              {list.map((x) => (
                <div key={x.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-turquoise-100 font-semibold text-teal">{x.tokenNumber ?? '–'}</div>
                  <div className="min-w-48 flex-1">
                    <div className="font-medium text-navy">{x.familyMember ? `${x.familyMember.fullName} (for ${x.patient.user.fullName})` : x.patient.user.fullName} {x.walkIn && <Badge>Walk-in</Badge>}</div>
                    <div className="text-xs text-muted">{fmtDate(x.scheduledAt)} · {x.mode === 'online' ? 'Video' : 'Chamber'} · {x.patient.user.phone ?? ''}</div>
                    <div className="text-xs text-muted">{money(x.cashPaidMinor ?? x.feeMinor)} · {x.cashPaidMinor != null ? 'paid cash' : x.paymentStatus}</div>
                  </div>
                  <StatusChip status={x.status} />
                  <div className="flex flex-wrap gap-1">
                    {['booked', 'confirmed'].includes(x.status) && x.mode === 'in_person' && <Button variant="secondary" busy={a.busy} onClick={() => act(`/front-desk/appointments/${x.id}/check-in`, 'Checked in.')}>Check in</Button>}
                    {x.paymentStatus !== 'paid' && !['cancelled', 'no_show'].includes(x.status) && x.mode === 'in_person' && <Button variant="secondary" busy={a.busy} onClick={() => act(`/front-desk/appointments/${x.id}/mark-paid-cash`, 'Cash payment recorded.')}>Mark paid (cash)</Button>}
                    {['confirmed', 'checked_in'].includes(x.status) && <Button variant="ghost" busy={a.busy} onClick={() => act(`/front-desk/appointments/${x.id}/no-show`, 'Marked as no-show.')}>No-show</Button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card title={<span className="flex items-center gap-2"><UserPlus className="h-4 w-4 text-teal" />Add a walk-in</span>}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { const r = await api.post('/front-desk/walk-ins', { fullName: w.fullName, phone: w.phone, reason: w.reason || undefined }); setW({ fullName: '', phone: '', reason: '' }); day.reload(); return r; }, 'Walk-in added and checked in.'); }}>
            <Field label="Full name"><Input value={w.fullName} onChange={(e) => setW({ ...w, fullName: e.target.value })} /></Field>
            <Field label="Mobile number" hint="Patients can later sign in with this number (OTP)"><Input value={w.phone} placeholder="+8801…" onChange={(e) => setW({ ...w, phone: e.target.value })} /></Field>
            <Field label="Reason (optional)"><Input value={w.reason} onChange={(e) => setW({ ...w, reason: e.target.value })} /></Field>
            <Button busy={a.busy} disabled={w.fullName.length < 2 || w.phone.length < 8}>Add and give token</Button>
          </form>
          <p className="mt-3 text-xs text-muted">Front-desk access covers the queue and payments only. Notes, prescriptions and records stay with the doctor.</p>
        </Card>
      </div>
    </>
  );
}
