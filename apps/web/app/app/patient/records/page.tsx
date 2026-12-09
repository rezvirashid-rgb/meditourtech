'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Alert, Button, Card, Field, Input, PageHeader, Select, StatusChip, Table, fmtDay } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Records() {
  const recs = useApi<any[]>('/patients/me/records');
  const [f, setF] = useState({ type: 'lab_report', title: '', recordDate: '' });
  const file = useRef<HTMLInputElement>(null);
  const a = useAction();
  return (
    <>
      <PageHeader title="Health records" subtitle="Your private vault. Doctors, hospitals and partners see a record only with your consent, and every access is logged." />
      <Card title="Upload a record" className="mb-6">
        <form
          className="grid gap-3 md:grid-cols-5"
          onSubmit={(e) => {
            e.preventDefault();
            const fl = file.current?.files?.[0];
            if (!fl) return a.setError('Choose a PDF or image first');
            const fd = new FormData();
            fd.append('file', fl);
            fd.append('type', f.type);
            fd.append('title', f.title || fl.name);
            if (f.recordDate) fd.append('recordDate', f.recordDate);
            a.run(async () => {
              await api.upload('/patients/records', fd);
              setF({ ...f, title: '' });
              if (file.current) file.current.value = '';
              recs.reload();
            }, 'Uploaded. Our document assistant is reading it now.');
          }}
        >
          <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={['lab_report', 'imaging', 'prescription', 'discharge_summary', 'other']} /></Field>
          <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. CBC March 2026" /></Field>
          <Field label="Date of report"><Input type="date" value={f.recordDate} onChange={(e) => setF({ ...f, recordDate: e.target.value })} /></Field>
          <Field label="File (PDF/JPG/PNG)"><input ref={file} type="file" accept="application/pdf,image/*" className="text-sm" /></Field>
          <div className="flex items-end"><Button busy={a.busy}><Upload className="h-4 w-4" />Upload</Button></div>
        </form>
        <div className="mt-3"><Alert tone="error">{a.error}</Alert><Alert tone="success">{a.ok}</Alert></div>
      </Card>
      <Table
        rows={recs.data}
        empty="No records yet."
        columns={[
          { key: 'title', header: 'Record', render: (r) => <Link className="font-medium text-teal" href={`/app/patient/records/${r.id}`}>{r.title}</Link> },
          { key: 'type', header: 'Type', render: (r) => r.type.replace(/_/g, ' ') },
          { key: 'date', header: 'Date', render: (r) => fmtDay(r.recordDate ?? r.createdAt) },
          { key: 'source', header: 'Source', render: (r) => r.source.replace(/_/g, ' ') },
          { key: 'ai', header: 'AI summary', render: (r) => <StatusChip status={r.aiStatus} /> },
        ]}
      />
    </>
  );
}
