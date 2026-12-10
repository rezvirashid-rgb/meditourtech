'use client';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { Alert, Badge, Button, Input, Loading, PageHeader, fmtDate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi, useSession } from '@/lib/hooks';

export default function Thread() {
  const { id } = useParams<{ id: string }>();
  const { me } = useSession();
  const t = useApi<any>(`/threads/${id}`);
  const [body, setBody] = useState('');
  const a = useAction();
  const end = useRef<HTMLDivElement>(null);
  // Light polling keeps the conversation fresh without a socket connection in the web POC.
  useEffect(() => {
    const iv = setInterval(() => t.reload(), 8000);
    return () => clearInterval(iv);
  }, [t.reload]);
  useEffect(() => {
    // Newer browsers return a Promise from smooth scrolling; never return it as an effect cleanup.
    end.current?.scrollIntoView({ behavior: 'smooth' });
  }, [t.data?.messages?.length]);
  if (t.error) return <Alert tone="error">{t.error}</Alert>;
  if (!t.data) return <Loading />;
  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col">
      <PageHeader title={t.data.title} subtitle={t.data.participants.map((p: any) => p.user.fullName).join(', ')} />
      <div className="flex-1 space-y-3 overflow-y-auto rounded-2xl border border-line bg-white p-4">
        {t.data.messages.map((m: any) => {
          const mine = m.senderId === me?.id;
          if (m.kind === 'system') return <div key={m.id} className="text-center text-xs text-muted">{m.body} · {fmtDate(m.createdAt)}</div>;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[75%] rounded-2xl px-4 py-2 text-sm ${mine ? 'bg-teal text-white' : 'bg-soft'}`}>
                {!mine && <div className="mb-0.5 text-xs font-medium text-teal">{m.sender?.fullName ?? 'ReVibe Care assistant'} {m.kind === 'agent_draft' && <Badge tone="warning">AI draft</Badge>}</div>}
                <div className="whitespace-pre-line">{m.body}</div>
                <div className={`mt-1 text-[10px] ${mine ? 'text-white/70' : 'text-muted'}`}>{fmtDate(m.createdAt)}</div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api.post(`/threads/${id}/messages`, { body }); setBody(''); t.reload(); }); }}>
        <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a message… (please don’t share card numbers or passwords)" />
        <Button busy={a.busy} disabled={!body.trim()}><Send className="h-4 w-4" /></Button>
      </form>
      <Alert tone="error">{a.error}</Alert>
    </div>
  );
}
