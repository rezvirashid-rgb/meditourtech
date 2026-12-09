'use client';
import { useState } from 'react';
import { ROLES } from '@medtour/shared';
import { Alert, Button, Input, PageHeader, Select, StatusChip, Table, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export default function Users() {
  const [q, setQ] = useState('');
  const [f, setF] = useState({ q: '', role: '', status: '' });
  const users = useApi<any[]>(`/admin/users?${new URLSearchParams(Object.entries(f).filter(([, v]) => v))}`);
  const a = useAction();
  return (
    <>
      <PageHeader title="Users" />
      <div className="mb-4 flex flex-wrap gap-2">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setF({ ...f, q }); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or phone" /><Button variant="secondary">Search</Button></form>
        <Select className="w-52" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} options={[{ value: '', label: 'All roles' }, ...ROLES]} />
        <Select className="w-40" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={[{ value: '', label: 'Any status' }, 'active', 'pending', 'suspended']} />
      </div>
      <Alert tone="error">{a.error}</Alert>
      <Table rows={users.data} columns={[
        { key: 'n', header: 'User', render: (r) => <>{r.fullName}<div className="text-xs text-muted">{r.email ?? r.phone}</div></> },
        { key: 'r', header: 'Roles', render: (r) => <span className="text-xs">{r.roles.join(', ')}</span> },
        { key: 'm', header: '2FA', render: (r) => (r.mfaEnabled ? 'On' : 'Off') },
        { key: 'l', header: 'Last sign-in', render: (r) => fmtDate(r.lastLoginAt) },
        { key: 's', header: 'Status', render: (r) => <StatusChip status={r.status} /> },
        { key: 'x', header: '', render: (r) => <Button variant="ghost" busy={a.busy} onClick={() => a.run(async () => { await api.patch(`/admin/users/${r.id}`, { status: r.status === 'suspended' ? 'active' : 'suspended' }); users.reload(); })}>{r.status === 'suspended' ? 'Reactivate' : 'Suspend'}</Button> },
      ]} />
    </>
  );
}
