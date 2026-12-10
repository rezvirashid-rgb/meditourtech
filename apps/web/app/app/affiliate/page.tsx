'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Copy, Info } from 'lucide-react';
import { Alert, Button, Card, Loading, PageHeader, Stat, StatusChip } from '@/components/ui';
import { money } from '@/lib/api';
import { useApi } from '@/lib/hooks';

export default function AffiliateHome() {
  const me = useApi<any>('/affiliates/me');
  const w = useApi<any>('/affiliates/me/wallet');
  const [copied, setCopied] = useState(false);
  if (me.error) return <Alert tone="error">{me.error}</Alert>;
  if (!me.data) return <Loading />;
  const x = me.data;
  const leads = x.leadsByStatus as Record<string, number>;
  return (
    <>
      <PageHeader title="Referral dashboard" subtitle={`Code ${x.code} · ${x.category.replace(/_/g, ' ')} · tier ${x.tier}`} actions={<StatusChip status={x.kycStatus === 'verified' ? 'kyc_verified' : 'kyc_pending'} />} />
      <div className="grid gap-4 md:grid-cols-5">
        <Stat label="Link clicks" value={x.clicks} />
        <Stat label="Leads" value={Object.values(leads).reduce((s, n) => s + n, 0)} />
        <Stat label="Converted" value={leads.converted ?? 0} />
        <Stat label="Pending commission" value={money((w.data?.pendingMinor ?? 0) + (w.data?.approvedMinor ?? 0))} />
        <Stat label="Available to withdraw" value={money(w.data?.availableToWithdrawMinor)} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Your link & QR code" className="lg:col-span-2">
          <div className="flex flex-col gap-6 sm:flex-row">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={x.qrDataUrl} alt="Referral QR code" className="h-40 w-40 rounded-xl border border-line" />
            <div className="flex-1 space-y-3">
              <div className="flex gap-2">
                <code className="flex-1 truncate rounded-xl bg-soft px-3 py-2 text-sm">{x.link}</code>
                <Button variant="secondary" onClick={() => { navigator.clipboard.writeText(x.link); setCopied(true); }}><Copy className="h-4 w-4" />{copied ? 'Copied' : 'Copy'}</Button>
              </div>
              <a download={`revibecare-${x.code}.png`} href={x.qrDataUrl} className="text-sm text-teal">Download QR code</a>
              <p className="text-sm text-muted">Share it with people who may need care. When someone registers through your link and later pays for a consultation, test or treatment, you earn a commission after the refund window.</p>
            </div>
          </div>
        </Card>
        <Card title="How you earn">
          <div className="flex gap-2 text-sm"><Info className="mt-0.5 h-4 w-4 shrink-0 text-teal" />{x.policy}</div>
          {x.parent && <p className="mt-3 text-xs text-muted">Your upline: {x.parent.name} ({x.parent.code}) {x.parent.approved ? '' : '· awaiting approval'}</p>}
          <div className="mt-4 flex flex-col gap-1 text-sm">
            <Link className="text-teal" href="/app/affiliate/wallet">Commissions & withdrawals →</Link>
            <Link className="text-teal" href="/app/affiliate/network">Network →</Link>
          </div>
        </Card>
      </div>
    </>
  );
}
