'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Logo } from '@/components/shell';
import { Alert, Button, Field, Input, SimulatedBadge } from '@/components/ui';
import { api } from '@/lib/api';
import { useAction, useSession } from '@/lib/hooks';

const DEMO = [
  ['Patient', 'patient@revibecare.demo'],
  ['Doctor', 'doctor@revibecare.demo'],
  ['Front desk', 'assistant@revibecare.demo'],
  ['Hospital (India)', 'hospital@revibecare.demo'],
  ['Diagnostic centre', 'diagnostic@revibecare.demo'],
  ['Agency owner', 'agency@revibecare.demo'],
  ['Agent', 'agent@revibecare.demo'],
  ['Affiliate', 'affiliate@revibecare.demo'],
  ['Insurer', 'insurer@revibecare.demo'],
  ['Bank', 'bank@revibecare.demo'],
  ['Case manager', 'cm@revibecare.demo'],
  ['Finance', 'finance@revibecare.demo'],
  ['Super admin', 'admin@revibecare.demo'],
];

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get('next') ?? '/app';
  const { refresh } = useSession();
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [target, setTarget] = useState('');
  const [code, setCode] = useState('');
  const [totp, setTotp] = useState('');
  const [needTotp, setNeedTotp] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const a = useAction();

  async function done(r: { accessToken?: string; mfaRequired?: true }) {
    if (r.mfaRequired) return setNeedTotp(true);
    await refresh();
    router.replace(next);
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="hidden bg-navy p-10 text-white md:flex md:flex-col">
        <Logo light />
        <div className="mt-auto">
          <h1 className="text-3xl font-semibold">Welcome back.</h1>
          <p className="mt-2 max-w-sm text-white/70">One account for appointments, records, treatment abroad and partner tools.</p>
          <div className="mt-8 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="mb-2 text-xs font-medium uppercase tracking-wide text-white/60">Demo accounts · password Demo@1234</div>
            <div className="grid grid-cols-2 gap-1 text-sm">
              {DEMO.map(([label, e]) => (
                <button
                  key={e}
                  className="rounded-lg px-2 py-1 text-left hover:bg-white/10"
                  onClick={() => {
                    setMode('password');
                    setEmail(e);
                    setPassword('Demo@1234');
                  }}
                >
                  <span className="text-turquoise">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="md:hidden"><Logo /></div>
          <h2 className="mt-6 text-2xl font-semibold text-navy">Sign in</h2>
          <div className="mt-4 flex rounded-xl bg-white p-1 text-sm ring-1 ring-line">
            {(['password', 'otp'] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`flex-1 rounded-lg py-1.5 ${mode === m ? 'bg-teal text-white' : 'text-muted'}`}>
                {m === 'password' ? 'Email & password' : 'Phone OTP'}
              </button>
            ))}
          </div>
          <form
            className="mt-6 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (mode === 'password') a.run(async () => done(await api.login(email, password, totp || undefined)));
              else if (!devCode && !code) a.run(async () => setDevCode((await api.requestOtp(target)).devCode ?? ''));
              else a.run(async () => done(await api.verifyOtp(target, code, totp || undefined)));
            }}
          >
            {mode === 'password' ? (
              <>
                <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
                <Field label="Password"><Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
              </>
            ) : (
              <>
                <Field label="Phone or email"><Input required value={target} onChange={(e) => setTarget(e.target.value)} placeholder="01XXXXXXXXX" /></Field>
                {devCode !== null && (
                  <>
                    <Field label="6-digit code"><Input inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} /></Field>
                    {devCode && (
                      <Alert>
                        <span className="flex items-center gap-2">SMS not sent — dev code: <b>{devCode}</b> <SimulatedBadge /></span>
                      </Alert>
                    )}
                  </>
                )}
              </>
            )}
            {needTotp && <Field label="Authenticator code"><Input inputMode="numeric" maxLength={6} required value={totp} onChange={(e) => setTotp(e.target.value)} /></Field>}
            <Alert tone="error">{a.error}</Alert>
            <Button className="w-full" busy={a.busy}>{mode === 'otp' && devCode === null ? 'Send code' : 'Sign in'}</Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted">
            New here? <Link className="text-teal" href="/register">Create an account</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
