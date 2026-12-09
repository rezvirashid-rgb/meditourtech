'use client';
import Link from 'next/link';
import { Button, Empty, Loading, PageHeader, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';

export default function Notifications() {
  const n = useApi<any[]>('/notifications');
  if (!n.data) return <Loading />;
  return (
    <>
      <PageHeader title="Notifications" actions={<Button variant="secondary" onClick={async () => { await api.post('/notifications/read'); n.reload(); }}>Mark all read</Button>} />
      {!n.data.length && <Empty>You’re all caught up.</Empty>}
      <div className="divide-y divide-line rounded-2xl border border-line bg-white">
        {n.data.map((x) => {
          const body = (
            <div className={`flex gap-3 p-4 ${x.readAt ? '' : 'bg-turquoise-100/40'}`}>
              {!x.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-teal" />}
              <div className="flex-1">
                <div className="font-medium text-navy">{x.title}</div>
                <div className="text-sm text-muted">{x.body}</div>
                <div className="mt-1 text-xs text-muted">{fmtDate(x.createdAt)} · {x.channels.join(', ')}</div>
              </div>
            </div>
          );
          const markRead = () => { if (!x.readAt) api.post(`/notifications/${x.id}/read`).catch(() => undefined); };
          return x.link ? <Link key={x.id} href={x.link} onClick={markRead} className="block hover:bg-soft">{body}</Link> : <div key={x.id} onClick={markRead}>{body}</div>;
        })}
      </div>
    </>
  );
}
