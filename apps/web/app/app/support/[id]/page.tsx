'use client';
import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Alert, Loading } from '@/components/ui';
import { useApi } from '@/lib/hooks';

/** A ticket is a thread with the support team; open its conversation. */
export default function TicketRedirect() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const t = useApi<any[]>('/tickets');
  const ticket = t.data?.find((x) => x.id === id);
  useEffect(() => {
    if (ticket?.threadId) router.replace(`/app/messages/${ticket.threadId}`);
  }, [ticket, router]);
  if (t.data && !ticket) return <Alert tone="error">Ticket not found.</Alert>;
  return <Loading />;
}
