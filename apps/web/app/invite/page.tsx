'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/shell';
import { Alert, Button, Loading } from '@/components/ui';
import { useSession } from '@/lib/hooks';
import { acceptHeldInvite, hasInvite, holdInvite } from '@/lib/pending-invite';

export default function InvitePage() {
  const router = useRouter();
  const { me, loading } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const t = window.location.hash.slice(1);
    if (t) {
      holdInvite(t);
      window.history.replaceState(null, '', '/invite'); // keep the token out of the address bar and history
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || loading || !me) return;
    acceptHeldInvite().then((id) => router.replace(id ? `/app/companion?id=${id}` : '/app/companion'), (e) => setError(e instanceof Error ? e.message : 'This invitation could not be used.'));
  }, [ready, loading, me, router]);

  return (
    <div className="mx-auto max-w-md p-6">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold text-navy">Someone asked you to walk beside them</h1>
      {error ? <div className="mt-4"><Alert tone="error">{error}</Alert><p className="mt-3 text-sm text-muted">Ask them to send you a new link.</p></div>
        : loading || !ready ? <Loading />
        : me ? <Loading label="Opening the journey…" />
        : !hasInvite() ? <p className="mt-4 text-sm text-muted">This page needs the link you were sent. Please open it again from your message.</p>
        : (
          <>
            <p className="mt-3 text-sm text-muted">You will see how their journey is going and keep your own travel checklist. You will never see their private notes or messages. Sign in, or create a free account, to continue.</p>
            <div className="mt-6 flex gap-3">
              <Link href="/login?next=/invite"><Button>Sign in</Button></Link>
              <Link href="/register"><Button variant="secondary">Create account</Button></Link>
            </div>
            <p className="mt-4 text-xs text-muted">After you register, you will be taken back here automatically.</p>
          </>
        )}
    </div>
  );
}
