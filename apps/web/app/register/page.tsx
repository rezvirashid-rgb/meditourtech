'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Logo } from '@/components/shell';
import { Alert, Button, Field, Input, Select, SimulatedBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useSession } from '@/lib/hooks';

const ROLES = [
  { value: 'patient', label: 'Patient / family member' },
  { value: 'doctor', label: 'Doctor (BMDC registered)' },
  { value: 'nurse', label: 'Nurse' },
  { value: 'affiliate', label: 'Affiliate / referral partner' },
  { value: 'agency_owner', label: 'Medical travel agency' },
  { value: 'hospital_admin', label: 'Hospital (international desk)' },
  { value: 'diagnostic_admin', label: 'Diagnostic centre' },
];

function RegisterForm() {
  const sp = useSearchParams();
  const router = useRouter();
  const { refresh } = useSession();
  const [f, setF] = useState({ fullName: '', phone: '', email: '', password: '', role: sp.get('role') ?? 'patient', orgName: '', referralCode: '' });
  const [otp, setOtp] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const a = useAction();
  useEffect(() => {
    const ref = sp.get('ref') ?? window.localStorage.getItem('medtour.ref');
    if (ref) setF((x) => ({ ...x, referralCode: ref }));
  }, [sp]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const needsOrg = ['agency_owner', 'hospital_admin', 'diagnostic_admin'].includes(f.role);

  return (
    <div className="mx-auto max-w-md p-6">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold text-navy">Create your account</h1>
      <p className="mt-1 text-sm text-muted">Professional and organisation accounts are verified by our team before going live.</p>
      <form
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (devCode === null) return a.run(async () => setDevCode((await api.requestOtp(f.phone)).devCode ?? ''));
          a.run(async () => {
            await api.register({ ...f, email: f.email || undefined, password: f.password || undefined, orgName: needsOrg ? f.orgName : undefined, referralCode: f.referralCode || undefined, otp });
            window.localStorage.removeItem('medtour.ref');
            await refresh();
            router.replace('/app');
          });
        }}
      >
        <Field label="I am a"><Select value={f.role} onChange={set('role')} options={ROLES} /></Field>
        <Field label="Full name"><Input required value={f.fullName} onChange={set('fullName')} /></Field>
        {needsOrg && <Field label="Organisation name"><Input required value={f.orgName} onChange={set('orgName')} /></Field>}
        <Field label="Mobile number"><Input required value={f.phone} onChange={set('phone')} placeholder="01XXXXXXXXX" /></Field>
        <Field label="Email (optional)"><Input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Password" hint="At least 8 characters. You can also sign in with OTP."><Input type="password" minLength={8} value={f.password} onChange={set('password')} /></Field>
        <Field label="Referral code (optional)"><Input value={f.referralCode} onChange={set('referralCode')} /></Field>
        {devCode !== null && (
          <>
            <Field label="Verification code sent to your phone"><Input inputMode="numeric" maxLength={6} required value={otp} onChange={(e) => setOtp(e.target.value)} /></Field>
            {devCode && <Alert><span className="flex items-center gap-2">Dev code: <b>{devCode}</b> <SimulatedBadge /></span></Alert>}
          </>
        )}
        <Alert tone="error">{a.error}</Alert>
        <Button className="w-full" busy={a.busy}>{devCode === null ? 'Send verification code' : 'Create account'}</Button>
        <p className="text-xs text-muted">By continuing you agree to our <Link className="text-teal" href="/pages/privacy">privacy policy</Link>. Your medical records are only shared with your consent.</p>
      </form>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
