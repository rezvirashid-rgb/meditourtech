'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { Download } from 'lucide-react';
import { JourneyBar, NextStep } from '@/components/journey-bar';
import { Alert, Card, Empty, Loading, PageHeader, Select, fmtDay } from '@/components/ui';
import { api, money } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { acceptHeldInvite, hasInvite } from '@/lib/pending-invite';

const TASKS: Record<string, string> = { passport: 'My passport is valid and ready', visa: 'My visa is applied for or ready', flight: 'My ticket is booked', stay: 'I have a place to stay near the hospital', emergency_contact: 'I have shared an emergency contact' };
const LABEL: Record<string, string> = { visa: 'Visa', flight: 'Flights', hotel: 'Hotel', airport_transfer: 'Airport pickup', interpreter: 'Interpreter' };

function Inner() {
  const router = useRouter();
  const sp = useSearchParams();
  const mine = useApi<any[]>('/companion/mine');
  const id = sp.get('id') ?? mine.data?.[0]?.id ?? null;
  const v = useApi<any>(id ? `/companion/${id}` : null);
  const a = useAction();

  useEffect(() => {
    if (hasInvite()) acceptHeldInvite().then((nid) => nid && router.replace(`/app/companion?id=${nid}`), () => router.replace('/invite'));
  }, [router]);

  if (mine.loading) return <Loading />;
  if (!mine.data?.length) {
    return (
      <>
        <PageHeader title="Journeys I follow" subtitle="When someone invites you to walk beside them, their journey appears here." />
        <Empty>No one has invited you yet. Ask them to send you the invitation link.</Empty>
      </>
    );
  }
  const x = v.data;
  return (
    <>
      <PageHeader title={x ? `${x.patientFirstName}’s journey` : 'Journey'} subtitle={x ? `You are following as: ${x.relation}` : undefined} actions={mine.data.length > 1 ? <Select value={id ?? ''} onChange={(e) => router.replace(`/app/companion?id=${e.target.value}`)} options={mine.data.map((m) => ({ value: m.id, label: `${m.patientFirstName} (${m.relation})` }))} /> : undefined} />
      {v.error && <Alert tone="error">{v.error}</Alert>}
      {!x ? <Loading /> : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card title="Where they are"><JourneyBar index={x.stageIndex} paused={x.paused} /><div className="mt-4"><NextStep index={x.stageIndex} /></div></Card>
            <Card title="Hospital and dates">
              {x.hospital ? <p className="text-sm"><b>{x.hospital.name}</b>, {x.hospital.city}. {x.admissionDate ? `Admission on ${fmtDay(x.admissionDate)}.` : 'The admission date is not set yet.'}</p> : <Empty>No hospital has been chosen yet.</Empty>}
              {x.costs && <p className="mt-2 text-sm">Total quoted: <b>{money(x.costs.totalMinor, x.costs.currency)}</b></p>}
            </Card>
            {x.travel.length > 0 && (
              <Card title="Travel list">
                <ul className="divide-y divide-line text-sm">
                  {x.travel.map((t: any) => <li key={t.id} className="flex justify-between py-2"><span>{LABEL[t.type] ?? t.type.replace(/_/g, ' ')}</span><span className="text-muted">{t.status === 'done' ? 'Done' : t.status === 'in_progress' ? 'In progress' : 'To do'}</span></li>)}
                </ul>
              </Card>
            )}
            {x.permissions.canSeeDocuments && (
              <Card title="Shared documents">
                {!x.documents.length ? <Empty>No documents have been attached yet.</Empty> : (
                  <ul className="divide-y divide-line text-sm">
                    {x.documents.map((d: any) => (
                      <li key={d.id} className="flex items-center justify-between py-2">
                        <span>{d.title}</span>
                        <button className="inline-flex items-center gap-1 text-teal" onClick={() => a.run(async () => { const r = await api.raw(`/companion/${x.id}/documents/${d.id}/file`); const b = await r.blob(); const u = URL.createObjectURL(b); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60_000); })}><Download className="h-4 w-4" />Open</button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-xs text-muted">Each time you open a document, it is recorded for the patient to see.</p>
              </Card>
            )}
          </div>
          <div className="space-y-6">
            <Card title="Your own checklist">
              <p className="mb-3 text-xs text-muted">Only you can see this. You are travelling too, so look after yourself as well.</p>
              <ul className="space-y-2">
                {x.tasks.map((t: any) => (
                  <li key={t.type}>
                    <label className="flex items-start gap-2 text-sm">
                      <input type="checkbox" className="mt-1" checked={t.status === 'done'} onChange={(e) => a.run(async () => { await api.patch(`/companion/${x.id}/tasks/${t.type}`, { status: e.target.checked ? 'done' : 'todo' }); v.reload(); })} />
                      {TASKS[t.type] ?? t.type}
                    </label>
                  </li>
                ))}
              </ul>
              <Alert tone="error">{a.error}</Alert>
            </Card>
            <Card title="Good to know">
              <p className="text-sm text-muted">You see only what {x.patientFirstName} chose to share. Their notes, messages and other records stay private. <Link className="text-teal" href="/companions">Read the guide for companions</Link>.</p>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

export default function CompanionPage() {
  return <Suspense><Inner /></Suspense>;
}
