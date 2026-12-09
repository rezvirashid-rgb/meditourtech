'use client';
import { useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Table, Textarea, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Cms() {
  const pages = useApi<any[]>('/admin/cms');
  const [edit, setEdit] = useState<{ slug: string; title: string; body: string; published: boolean } | null>(null);
  const a = useAction();
  return (
    <>
      <PageHeader title="Content" subtitle="Public pages such as About, Privacy and Terms." actions={<Button onClick={() => setEdit({ slug: '', title: '', body: '', published: false })}>New page</Button>} />
      <Alert tone="error">{a.error}</Alert>
      <Card>
        <Table rows={pages.data} rowKey="slug" columns={[
          { key: 't', header: 'Page', render: (r) => <><div className="font-medium">{r.title}</div><a className="text-xs text-teal" href={`/pages/${r.slug}`} target="_blank" rel="noreferrer">/pages/{r.slug}</a></> },
          { key: 'p', header: 'Status', render: (r) => (r.published ? <Badge tone="success">published</Badge> : <Badge tone="warning">draft</Badge>) },
          { key: 'u', header: 'Updated', render: (r) => fmtDate(r.updatedAt) },
          { key: 'x', header: '', render: (r) => <Button variant="ghost" onClick={() => setEdit({ slug: r.slug, title: r.title, body: r.body, published: r.published })}>Edit</Button> },
        ]} />
      </Card>
      {edit && (
        <Card title={edit.slug ? `Edit /pages/${edit.slug}` : 'New page'} className="mt-6">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Slug"><Input value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} /></Field>
            <Field label="Title"><Input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
            <div className="md:col-span-2"><Field label="Body (plain text)"><Textarea value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} className="min-h-64" /></Field></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.published} onChange={(e) => setEdit({ ...edit, published: e.target.checked })} />Published</label>
          </div>
          <div className="mt-3 flex gap-2">
            <Button busy={a.busy} disabled={!edit.slug || edit.title.length < 2 || !edit.body} onClick={() => a.run(async () => { await api.put(`/admin/cms/${edit.slug}`, { title: edit.title, body: edit.body, published: edit.published }); setEdit(null); pages.reload(); })}>Save</Button>
            <Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
          </div>
        </Card>
      )}
    </>
  );
}
