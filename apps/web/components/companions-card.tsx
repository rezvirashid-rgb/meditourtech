'use client';
import { useState } from 'react';
import { Copy, Share2, Trash2, UserPlus } from 'lucide-react';
import { Alert, Button, Card, Empty, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

const RELATIONS = ['Spouse', 'Son or daughter', 'Parent', 'Brother or sister', 'Friend', 'Other'];

/** Patient only: invite the people who will be beside you, and choose what they may see. */
export function CompanionsCard({ caseId }: { caseId: string }) {
  const list = useApi<any[]>(`/cases/${caseId}/companions`);
  const a = useAction();
  const [f, setF] = useState({ name: '', relation: RELATIONS[0], canSeeCosts: false, canSeeDocuments: false });
  const [link, setLink] = useState<{ url: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const share = link ? `Hello ${link.name}, I would like you to follow my treatment journey on ReVibe Care. Open this link (it works once and expires in 7 days): ${link.url}` : '';
  return (
    <Card title="People beside you">
      <p className="text-sm text-muted">Invite a family member or friend to follow your journey. They see where you are and the travel list. They never see your notes or chat, and you choose whether they see costs and documents.</p>
      {!list.data?.length ? <div className="mt-3"><Empty>No one invited yet.</Empty></div> : (
        <ul className="mt-3 space-y-3">
          {list.data.map((c) => (
            <li key={c.id} className="rounded-xl border border-line p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-medium">{c.name}</div><div className="text-xs text-muted">{c.relation} · {c.status === 'active' ? 'joined' : 'invitation waiting'}</div></div>
                <button aria-label={`Remove ${c.name}`} className="text-muted hover:text-error" onClick={() => confirm(`Stop ${c.name} from following this journey?`) && a.run(async () => { await api.del(`/cases/${caseId}/companions/${c.id}`); list.reload(); })}><Trash2 className="h-4 w-4" /></button>
              </div>
              <div className="mt-2 flex flex-wrap gap-4">
                {(['canSeeCosts', 'canSeeDocuments'] as const).map((k) => (
                  <label key={k} className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={c[k]} onChange={(e) => a.run(async () => { await api.patch(`/cases/${caseId}/companions/${c.id}`, { [k]: e.target.checked }); list.reload(); })} />
                    {k === 'canSeeCosts' ? 'May see costs' : 'May see documents'}
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      <form
        className="mt-4 space-y-3 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          a.run(async () => {
            const r = await api.post<{ token: string }>(`/cases/${caseId}/companions`, f);
            setLink({ url: `${window.location.origin}/invite#${r.token}`, name: f.name });
            setF({ ...f, name: '' });
            list.reload();
          });
        }}
      >
        <Field label="Their name"><Input required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Who are they to you?">
          <select className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })}>{RELATIONS.map((r) => <option key={r}>{r}</option>)}</select>
        </Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.canSeeCosts} onChange={(e) => setF({ ...f, canSeeCosts: e.target.checked })} />They may see costs</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.canSeeDocuments} onChange={(e) => setF({ ...f, canSeeDocuments: e.target.checked })} />They may see documents attached to this case</label>
        <Button busy={a.busy}><UserPlus className="h-4 w-4" />Create invitation link</Button>
      </form>
      {link && (
        <div className="mt-4 rounded-xl border border-teal/40 bg-turquoise-100/40 p-3 text-sm">
          <p className="font-medium">Send this to {link.name} yourself. It is shown only now.</p>
          <p className="mt-1 break-all text-xs text-muted">{link.url}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={async () => { await navigator.clipboard?.writeText(link.url); setCopied(true); }}><Copy className="h-4 w-4" />{copied ? 'Copied' : 'Copy link'}</Button>
            <a className="inline-flex items-center gap-2 rounded-xl border border-line bg-white px-4 py-2 text-sm font-medium text-navy hover:bg-soft" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer"><Share2 className="h-4 w-4" />WhatsApp</a>
          </div>
        </div>
      )}
      <Alert tone="error">{a.error}</Alert>
    </Card>
  );
}
