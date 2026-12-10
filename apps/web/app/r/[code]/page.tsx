'use client';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { Loading } from '@/components/ui';
import { api } from '@/lib/api';

/** Affiliate landing link: records the click, remembers the code for registration, then forwards. */
function Referral() {
  const { code } = useParams<{ code: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    window.localStorage.setItem('revibe.ref', code);
    api
      .post(`/r/${encodeURIComponent(code)}/click`, { channel: sp.get('via') === 'qr' ? 'qr' : 'link', landingPath: sp.get('to') ?? '/' })
      .catch(() => undefined)
      .finally(() => router.replace(sp.get('to')?.startsWith('/') ? sp.get('to')! : '/'));
  }, [code, sp, router]);
  return <Loading label="Taking you to ReVibe Care…" />;
}

export default function ReferralPage() {
  return <Suspense><Referral /></Suspense>;
}
