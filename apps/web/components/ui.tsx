'use client';
import Link from 'next/link';
import { statusTone } from '@medtour/ui-tokens';
import { AlertTriangle, CheckCircle2, Info, Loader2, Sparkles } from 'lucide-react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Button({ variant = 'primary', busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; busy?: boolean }) {
  const styles = {
    primary: 'bg-teal text-white hover:bg-teal/90',
    secondary: 'bg-white text-navy border border-line hover:bg-soft',
    ghost: 'text-teal hover:bg-turquoise-100',
    danger: 'bg-error text-white hover:bg-error/90',
  }[variant];
  return (
    <button {...p} disabled={busy || p.disabled} className={cx('inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition disabled:opacity-50', styles, className)}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function LinkButton({ href, children, variant = 'primary' }: { href: string; children: ReactNode; variant?: 'primary' | 'secondary' }) {
  return (
    <Link href={href} className={cx('inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium', variant === 'primary' ? 'bg-teal text-white hover:bg-teal/90' : 'border border-line bg-white text-navy hover:bg-soft')}>
      {children}
    </Link>
  );
}

export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-white p-5 shadow-sm', className)}>
      {(title || actions) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-semibold text-navy">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-navy">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function StatusChip({ status }: { status?: string | null }) {
  if (!status) return null;
  const tone = statusTone(status);
  const styles = { success: 'bg-success/10 text-success', warning: 'bg-warning/10 text-warning', error: 'bg-error/10 text-error', info: 'bg-turquoise-100 text-teal', neutral: 'bg-soft text-muted' }[tone];
  return <span className={cx('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize', styles)}>{status.replace(/_/g, ' ')}</span>;
}

export function Badge({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warning' | 'success' | 'error' }) {
  const styles = { info: 'bg-turquoise-100 text-teal', warning: 'bg-warning/10 text-warning', success: 'bg-success/10 text-success', error: 'bg-error/10 text-error' }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', styles)}>{children}</span>;
}

/** Labels any simulated (non-live) integration or AI output, per the "no fake live integrations" rule. */
export function SimulatedBadge({ show = true, label = 'SIMULATED' }: { show?: boolean; label?: string }) {
  if (!show) return null;
  return <span className="inline-flex rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-warning">{label}</span>;
}

export function AiNotice({ text, simulated }: { text: string; simulated?: boolean }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-turquoise/40 bg-turquoise-100 p-3 text-xs text-navy">
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
      <div className="flex-1">{text}</div>
      <SimulatedBadge show={!!simulated} label="SIMULATED AI" />
    </div>
  );
}

export function Alert({ tone = 'info', children }: { tone?: 'info' | 'error' | 'success' | 'warning'; children: ReactNode }) {
  if (!children) return null;
  const s = { info: 'bg-turquoise-100 text-navy', error: 'bg-error/10 text-error', success: 'bg-success/10 text-success', warning: 'bg-warning/10 text-warning' }[tone];
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertTriangle;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('flex items-start gap-2 rounded-xl p-3 text-sm', s)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-charcoal">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-teal';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(inputCls, 'min-h-24', p.className)} />;
export function Select({ options, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { options: (string | { value: string; label: string })[] }) {
  return (
    <select {...p} className={cx(inputCls, p.className)}>
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o.replace(/_/g, ' ')}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-muted">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">{children}</div>;
}

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => ReactNode;
  className?: string;
}

export function Table<T extends Record<string, any>>({ rows, columns, empty = 'Nothing here yet.', rowKey = 'id' }: { rows: T[] | null | undefined; columns: Column<T>[]; empty?: string; rowKey?: string }) {
  if (!rows) return <Loading />;
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
            {columns.map((c) => (
              <th key={c.key} className={cx('px-3 py-2 font-medium', c.className)}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r[rowKey] ?? i} className="border-b border-line/60 last:border-0 hover:bg-soft/60">
              {columns.map((c) => (
                <td key={c.key} className={cx('px-3 py-2 align-top', c.className)}>{c.render ? c.render(r) : String(r[c.key] ?? '—')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-navy">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

export const fmtDate = (d?: string | Date | null) => (d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtDay = (d?: string | Date | null) => (d ? new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', year: 'numeric' }) : '—');

export function Timeline({ items }: { items: { id: string; message: string; createdAt: string; type?: string }[] }) {
  return (
    <ol className="relative ml-2 border-l border-line">
      {items.map((e) => (
        <li key={e.id} className="mb-4 ml-4">
          <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-turquoise" />
          <div className="text-xs text-muted">{fmtDate(e.createdAt)}</div>
          <div className="text-sm">{e.message}</div>
        </li>
      ))}
    </ol>
  );
}

export function Json({ value }: { value: unknown }) {
  return <pre className="max-h-80 overflow-auto rounded-xl bg-soft p-3 text-xs">{JSON.stringify(value, null, 2)}</pre>;
}
