'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Siren } from 'lucide-react';
import { AiNotice, Alert, Button, Card, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';

type Result = {
  urgent: boolean;
  urgentMessage: string | null;
  suggestedSpecialties: { specialty: string; reason: string }[];
  explanation: string;
  questionsToAskDoctor: string[];
  disclaimer: string;
  simulated: boolean;
  doctors: { id: string; slug: string; title: string; user: { fullName: string }; specialties: string[]; hospitalAffiliation: string | null }[];
};

export default function SymptomCheck() {
  const [f, setF] = useState({ symptoms: '', age: '', gender: '', durationDays: '' });
  const [r, setR] = useState<Result | null>(null);
  const a = useAction();
  return (
    <>
      <PageHeader title="Symptom check" subtitle="Describe what you are feeling. We’ll suggest which kind of doctor to see first." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              a.run(async () => setR(await api.post<Result>('/ai/navigator', { symptoms: f.symptoms, age: f.age ? +f.age : undefined, gender: f.gender || undefined, durationDays: f.durationDays ? +f.durationDays : undefined })));
            }}
          >
            <Field label="Your symptoms"><Textarea required minLength={3} value={f.symptoms} onChange={(e) => setF({ ...f, symptoms: e.target.value })} placeholder="e.g. Knee pain for 3 months, worse when climbing stairs" className="min-h-32" /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Age"><Input type="number" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} /></Field>
              <Field label="Gender"><Select value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })} options={[{ value: '', label: '—' }, 'female', 'male', 'other']} /></Field>
              <Field label="For how many days?"><Input type="number" value={f.durationDays} onChange={(e) => setF({ ...f, durationDays: e.target.value })} /></Field>
            </div>
            <Alert tone="warning">If you have chest pain, difficulty breathing, signs of a stroke or heavy bleeding, call 999 or go to the nearest emergency department now.</Alert>
            <Alert tone="error">{a.error}</Alert>
            <Button busy={a.busy}>Get guidance</Button>
          </form>
        </Card>
        {r && (
          <div className="space-y-4">
            {r.urgent && (
              <div className="flex gap-3 rounded-2xl bg-error p-5 text-white" role="alert">
                <Siren className="h-6 w-6 shrink-0" />
                <div><div className="font-semibold">Seek emergency care now</div><p className="text-sm">{r.urgentMessage}</p></div>
              </div>
            )}
            <AiNotice text={r.disclaimer} simulated={r.simulated} />
            {!r.urgent && (
              <Card title="Suggested specialties">
                <div className="space-y-3">
                  {r.suggestedSpecialties.map((s) => (
                    <div key={s.specialty} className="rounded-xl bg-soft p-3">
                      <Link href={`/doctors?specialty=${encodeURIComponent(s.specialty)}`} className="font-medium text-teal">{s.specialty} →</Link>
                      <p className="text-sm text-muted">{s.reason}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-sm">{r.explanation}</p>
              </Card>
            )}
            <Card title="Questions to ask your doctor"><ul className="list-disc space-y-1 pl-5 text-sm">{r.questionsToAskDoctor.map((q) => <li key={q}>{q}</li>)}</ul></Card>
            {r.doctors.length > 0 && (
              <Card title="Available doctors">
                <div className="space-y-2">{r.doctors.map((d) => <Link key={d.id} href={`/doctors/${d.slug}`} className="block rounded-xl border border-line p-3 text-sm hover:border-teal"><b>{d.title} {d.user.fullName}</b> · {d.specialties.join(', ')}<div className="text-xs text-muted">{d.hospitalAffiliation}</div></Link>)}</div>
              </Card>
            )}
          </div>
        )}
      </div>
    </>
  );
}
