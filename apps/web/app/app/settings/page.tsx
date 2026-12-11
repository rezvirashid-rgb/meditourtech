'use client';
import Link from 'next/link';
import { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { Alert, Button, Card, Field, Input, PageHeader, Table, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';

export default function Settings() {
  const { me, refresh } = useSession();
  const sessions = useApi<any[]>('/auth/sessions');
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const a = useAction();
  return (
    <>
      <PageHeader title="Security" subtitle={`${me?.fullName} · ${me?.email ?? me?.phone} · ${me?.roles.join(', ')}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-teal" />Two-factor authentication</span>}>
          {me?.mfaEnabled ? <Alert tone="success">Two-factor authentication is on. You’ll be asked for a code from your authenticator app at sign-in.</Alert> : !setup ? (
            <>
              <p className="text-sm text-muted">Protect your account with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…).{me?.mfaRecommended && ' Your role handles sensitive data, so this is strongly recommended.'}</p>
              <Button className="mt-3" busy={a.busy} onClick={() => a.run(async () => setSetup(await api.post('/auth/mfa/setup')))}>Set up</Button>
            </>
          ) : (
            <div className="space-y-3 text-sm">
              <p>Add this key to your authenticator app, then enter the 6-digit code it shows.</p>
              <code className="block break-all rounded-xl bg-soft p-3">{setup.secret}</code>
              <a className="text-teal" href={setup.otpauthUrl}>Open in authenticator app</a>
              <div className="flex items-end gap-2">
                <Field label="Code"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} className="w-32" /></Field>
                <Button busy={a.busy} disabled={code.length !== 6} onClick={() => a.run(async () => { await api.post('/auth/mfa/enable', { code }); await refresh(); setSetup(null); }, 'Two-factor authentication enabled')}>Verify & enable</Button>
              </div>
            </div>
          )}
          <div className="mt-3"><Alert tone="error">{a.error}</Alert><Alert tone="success">{a.ok}</Alert></div>
        </Card>
        <Card title="Active sessions">
          <Table rows={sessions.data} columns={[{ key: 'd', header: 'Signed in', render: (r) => fmtDate(r.createdAt) }, { key: 'ua', header: 'Device', render: (r) => <span className="text-xs">{r.userAgent ?? 'Unknown'}</span> }, { key: 'ip', header: 'IP', render: (r) => r.ip ?? '—' }]} />
        </Card>
        {me?.permissions.includes('integrations.manage.own') || me?.orgs.length ? (
          <Card title={<span className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-teal" />API keys & webhooks</span>}>
            <p className="text-sm text-muted">Connect your own systems to Revibe Care.</p>
            <Link href="/app/settings/integrations" className="mt-2 inline-block text-sm text-teal">Manage integrations →</Link>
          </Card>
        ) : null}
      </div>
    </>
  );
}
