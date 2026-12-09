'use client';
import Link from 'next/link';
import { Empty, Loading, PageHeader, fmtDate } from '@/components/ui';
import { useApi } from '@/lib/hooks';

export default function Messages() {
  const t = useApi<any[]>('/threads');
  if (!t.data) return <Loading />;
  return (
    <>
      <PageHeader title="Messages" subtitle="Conversations about your cases, appointments and support requests." />
      {!t.data.length && <Empty>No conversations yet. Each treatment case has its own group chat with your care team.</Empty>}
      <div className="divide-y divide-line rounded-2xl border border-line bg-white">
        {t.data.map((x) => (
          <Link key={x.id} href={`/app/messages/${x.id}`} className="flex items-center gap-4 p-4 hover:bg-soft">
            <div className="flex-1">
              <div className="flex items-center gap-2 font-medium text-navy">{x.title}{x.unread > 0 && <span className="rounded-full bg-teal px-2 text-xs text-white">{x.unread}</span>}</div>
              <div className="truncate text-sm text-muted">{x.lastMessage?.body ?? 'No messages yet'}</div>
              <div className="text-xs text-muted">{x.participants.map((p: any) => p.fullName).join(', ')}</div>
            </div>
            <div className="text-xs text-muted">{fmtDate(x.lastMessage?.createdAt)}</div>
          </Link>
        ))}
      </div>
    </>
  );
}
