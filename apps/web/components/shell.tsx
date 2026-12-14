'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Activity, Banknote, Bell, Bot, Briefcase, Building2, CalendarDays, ClipboardList, FileText, FlaskConical, Globe2, HeartPulse, Home, KeyRound, Landmark,
  LifeBuoy, LogOut, Menu, MessageSquare, Network, Pill, Plane, QrCode, Receipt, Scale, Settings, ShieldCheck, Stethoscope, Umbrella, Users, Wallet, X,
} from 'lucide-react';
import type { Me } from '@/lib/api';
import { useApi, useSession } from '@/lib/hooks';
import { LangSwitch, usePrefs } from '@/lib/lang';
import { PAGES } from '@/lib/pages-copy';
import { Loading } from './ui';

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; perm?: string };

const NAV: Record<Me['portal'], Item[]> = {
  patient: [
    { href: '/app/patient', label: 'Home', icon: Home },
    { href: '/app/patient/symptom-check', label: 'Symptom check', icon: HeartPulse },
    { href: '/app/patient/appointments', label: 'Appointments', icon: CalendarDays },
    { href: '/app/patient/records', label: 'Health records', icon: FileText },
    { href: '/app/patient/prescriptions', label: 'Prescriptions', icon: Pill },
    { href: '/app/patient/tests', label: 'Diagnostic tests', icon: FlaskConical },
    { href: '/app/cases', label: 'Treatment abroad', icon: Plane },
    { href: '/app/companion', label: 'Journeys I follow', icon: Users },
    { href: '/app/patient/insurance', label: 'Insurance', icon: Umbrella },
    { href: '/app/patient/financing', label: 'Financing', icon: Landmark },
    { href: '/app/patient/payments', label: 'Payments', icon: Receipt },
    { href: '/app/patient/privacy', label: 'Consent & privacy', icon: ShieldCheck },
  ],
  doctor: [
    { href: '/app/doctor', label: 'Today', icon: Home, perm: 'clinical.write' },
    { href: '/app/doctor/appointments', label: 'Appointments', icon: CalendarDays, perm: 'clinical.write' },
    { href: '/app/doctor/front-desk', label: 'Front desk', icon: ClipboardList, perm: 'appointments.front_desk' },
    { href: '/app/doctor/earnings', label: 'Earnings', icon: Banknote, perm: 'clinical.write' },
    { href: '/app/cases', label: 'Referrals abroad', icon: Plane, perm: 'clinical.write' },
    { href: '/app/doctor/profile', label: 'Profile & schedule', icon: Stethoscope, perm: 'clinical.write' },
    { href: '/app/affiliate', label: 'Referral earnings', icon: Wallet },
  ],
  hospital: [
    { href: '/app/hospital', label: 'Quotation requests', icon: ClipboardList },
    { href: '/app/hospital/catalogue', label: 'Packages & profile', icon: Building2 },
    { href: '/app/settings/integrations', label: 'API & webhooks', icon: KeyRound },
  ],
  diagnostic: [{ href: '/app/diagnostic', label: 'Bookings & reports', icon: FlaskConical }],
  agency: [
    { href: '/app/agency', label: 'Pipeline', icon: Briefcase },
    { href: '/app/agency/leads', label: 'Leads', icon: Users },
    { href: '/app/cases', label: 'Cases', icon: Plane },
    { href: '/hospitals', label: 'Hospital search', icon: Globe2 },
    { href: '/app/settings/integrations', label: 'API & webhooks', icon: KeyRound },
  ],
  affiliate: [
    { href: '/app/affiliate', label: 'Dashboard', icon: Home },
    { href: '/app/affiliate/leads', label: 'Leads', icon: Users },
    { href: '/app/affiliate/network', label: 'Network', icon: Network },
    { href: '/app/affiliate/wallet', label: 'Wallet', icon: Wallet },
  ],
  insurer: [{ href: '/app/partner', label: 'Applications', icon: Umbrella }],
  bank: [{ href: '/app/partner', label: 'Applications', icon: Landmark }],
  admin: [
    { href: '/app/admin', label: 'Overview', icon: Activity, perm: 'analytics.read' },
    { href: '/app/cases', label: 'Cases', icon: Plane, perm: 'cases.manage.all' },
    { href: '/app/admin/ai', label: 'AI control centre', icon: Bot, perm: 'ai.approvals.review' },
    { href: '/app/admin/verifications', label: 'Verifications', icon: ShieldCheck, perm: 'verifications.process' },
    { href: '/app/admin/users', label: 'Users', icon: Users, perm: 'users.manage' },
    { href: '/app/admin/finance', label: 'Finance', icon: Banknote, perm: 'ledger.read' },
    { href: '/app/admin/commissions', label: 'Commissions', icon: Scale, perm: 'commissions.approve' },
    { href: '/app/admin/tickets', label: 'Support', icon: LifeBuoy, perm: 'support.tickets.manage' },
    { href: '/app/admin/platform', label: 'Integrations', icon: Settings, perm: 'integrations.manage' },
    { href: '/app/admin/audit', label: 'Audit & access', icon: ShieldCheck, perm: 'audit.read' },
    { href: '/app/admin/cms', label: 'Content', icon: FileText, perm: 'cms.manage' },
  ],
};

const COMMON: Item[] = [
  { href: '/app/messages', label: 'Messages', icon: MessageSquare },
  { href: '/app/notifications', label: 'Notifications', icon: Bell },
  { href: '/app/support', label: 'Help', icon: LifeBuoy },
  { href: '/app/settings', label: 'Security', icon: KeyRound },
];

export function LogoMark({ light, className = 'h-8 w-8' }: { light?: boolean; className?: string }) {
  const petal = 'M0-50C7-42 11-35 11-28C11-20 6-12 0-8C-6-12-11-20-11-28C-11-35-7-42 0-50Z';
  const vertical = light ? '#FFFFFF' : '#0F6B6B';
  const horizontal = light ? '#C4EEE4' : '#2FA39A';
  return (
    <svg viewBox="-50 -50 100 100" className={className} aria-hidden="true">
      <path d={petal} fill={vertical} />
      <path d={petal} fill={horizontal} transform="rotate(90)" />
      <path d={petal} fill={vertical} transform="rotate(180)" />
      <path d={petal} fill={horizontal} transform="rotate(270)" />
      <circle r="8" fill={light ? '#FFB3A1' : '#F2765E'} />
    </svg>
  );
}

export function Logo({ light }: { light?: boolean }) {
  return (
    <Link href="/" className={`flex items-center gap-2 whitespace-nowrap text-xl tracking-tight ${light ? 'text-white' : 'text-navy'}`}>
      <LogoMark light={light} />
      <span>
        <span className="font-semibold">Revibe</span> <span className={light ? 'text-mint' : 'text-teal'}>Care</span>
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, loading, logout } = useSession();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const unread = useApi<{ id: string }[]>(me ? '/notifications?unread=true' : null, [path]);

  useEffect(() => {
    if (!loading && !me) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [loading, me, path, router]);
  useEffect(() => setOpen(false), [path]);

  if (loading || !me) return <Loading label="Signing you in…" />;
  const items = [...NAV[me.portal].filter((i) => (!i.perm || me.permissions.includes(i.perm)) && (i.href !== '/app/affiliate' || me.portal === 'affiliate' || !!me.affiliate)), ...COMMON];

  const nav = (
    <nav className="flex flex-col gap-0.5">
      {items.map((i) => {
        const active = path === i.href || (i.href.split('/').length > 3 && path.startsWith(i.href + '/'));
        return (
          <Link key={i.href} href={i.href} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${active ? 'bg-white/15 font-medium text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'}`}>
            <i.icon className="h-4 w-4" />
            <span className="flex-1">{i.label}</span>
            {i.href === '/app/notifications' && !!unread.data?.length && <span className="rounded-full bg-turquoise px-1.5 text-xs text-navy">{unread.data.length}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-navy p-4 transition lg:static lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="mb-6 flex items-center justify-between">
          <Logo light />
          <button className="text-white lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mb-4 rounded-xl bg-white/10 p-3 text-white">
          <div className="truncate text-sm font-medium">{me.fullName}</div>
          <div className="text-xs capitalize text-white/70">{me.portal} portal{me.orgs[0] ? ` · ${me.orgs[0].name}` : ''}</div>
        </div>
        {nav}
        <button onClick={logout} className="mt-6 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-white/75 hover:bg-white/10">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="flex-1">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5 text-navy" />
          </button>
          <Logo />
        </header>
        {me.mfaRecommended && (
          <div className="border-b border-warning/30 bg-warning/10 px-6 py-2 text-xs text-warning">
            Your role handles sensitive data. Please <Link className="underline" href="/app/settings">enable two-factor authentication</Link>.
          </div>
        )}
        <main className="mx-auto max-w-7xl p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}

export function PublicNav() {
  const { me } = useSession();
  const { lang } = usePrefs();
  const path = usePathname();
  const t = PAGES[lang].nav;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const links = [['/doctors', t.doctors], ['/hospitals', t.hospitals], ['/treatments', t.treatments], ['/companions', t.companions], ['/insurance', t.insurance], ['/partners', t.partners]] as const;
  const on = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <header lang={lang} className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3">
        <Logo />
        <nav aria-label={t.menu} className="hidden flex-1 gap-5 whitespace-nowrap text-sm text-muted xl:flex">
          {links.map(([href, label]) => <Link key={href} href={href} aria-current={on(href) ? 'page' : undefined} className={on(href) ? 'font-medium text-teal' : 'hover:text-navy'}>{label}</Link>)}
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <LangSwitch />
          {me ? (
            <Link href="/app" className="hidden whitespace-nowrap rounded-xl bg-teal px-4 py-2 text-sm font-medium text-white sm:block">{t.dashboard}</Link>
          ) : (
            <>
              <Link href="/login" className="hidden whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium text-navy hover:bg-soft sm:block">{t.signIn}</Link>
              <Link href="/register" className="hidden whitespace-nowrap rounded-xl bg-teal px-4 py-2 text-sm font-medium text-white sm:block">{t.start}</Link>
            </>
          )}
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="public-menu" aria-label={open ? t.close : t.menu} className="flex h-11 w-11 items-center justify-center rounded-xl text-navy hover:bg-soft xl:hidden">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
      </div>
      {open && (
        <nav id="public-menu" aria-label={t.menu} className="absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-auto border-b border-line bg-white px-4 pb-4 pt-2 shadow-xl xl:hidden">
          {links.map(([href, label]) => <Link key={href} href={href} aria-current={on(href) ? 'page' : undefined} className={`flex min-h-12 items-center border-b border-line/60 text-base ${on(href) ? 'font-medium text-teal' : 'text-navy'}`}>{label}</Link>)}
          <div className="mt-4 flex gap-2 sm:hidden">
            {me ? <Link href="/app" className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-teal text-sm font-medium text-white">{t.dashboard}</Link> : <>
              <Link href="/login" className="flex min-h-11 flex-1 items-center justify-center rounded-xl border border-line text-sm font-medium text-navy">{t.signIn}</Link>
              <Link href="/register" className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-teal text-sm font-medium text-white">{t.start}</Link>
            </>}
          </div>
        </nav>
      )}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-16 bg-navy text-white/80">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm md:grid-cols-4">
        <div>
          <Logo light />
          <p className="mt-3 text-xs text-white/60">Demo platform. Doctors shown are fictional examples. Package prices are indicative.</p>
        </div>
        <div className="space-y-1">
          <div className="font-medium text-white">Patients</div>
          <Link href="/doctors" className="block">Find a doctor</Link>
          <Link href="/hospitals" className="block">Treatment abroad</Link>
          <Link href="/companions" className="block">For companions</Link>
          <Link href="/insurance" className="block">Insurance & financing</Link>
        </div>
        <div className="space-y-1">
          <div className="font-medium text-white">Partners</div>
          <Link href="/partners" className="block">Hospitals & clinics</Link>
          <Link href="/partners" className="block">Agencies & affiliates</Link>
          <Link href="/docs" className="block">Developer API</Link>
        </div>
        <div className="space-y-1">
          <div className="font-medium text-white">Trust</div>
          <Link href="/pages/ai-policy" className="block">How we use AI</Link>
          <Link href="/pages/privacy" className="block">Privacy</Link>
          <p className="text-xs text-white/60">Emergency? Call 999.</p>
        </div>
      </div>
    </footer>
  );
}

// re-export for pages that need the icon set
export { QrCode };
