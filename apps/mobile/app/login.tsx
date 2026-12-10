import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Alert, Button, Input, Pills, SimulatedBadge, colors } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAction } from '@/lib/hooks';

const DEMO = [
  { label: 'Patient', email: 'patient@revibecare.demo' },
  { label: 'Doctor', email: 'doctor@revibecare.demo' },
];

export default function Login() {
  const { refresh } = useAuth();
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [needTotp, setNeedTotp] = useState(false);
  const [target, setTarget] = useState('');
  const [code, setCode] = useState('');
  const [otpSent, setOtpSent] = useState<{ devCode?: string; simulated: boolean } | null>(null);
  const a = useAction();

  const finish = async (r: { accessToken?: string; mfaRequired?: true }) => {
    if (r.mfaRequired) return setNeedTotp(true);
    await refresh();
    router.replace('/');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.navy }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 16, flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 6, marginBottom: 8 }}>
            <Text style={{ color: colors.turquoise, fontWeight: '700', fontSize: 14, letterSpacing: 1 }}>REVIBE CARE</Text>
            <Text style={{ color: '#fff', fontSize: 28, fontWeight: '700' }}>Care at home and abroad</Text>
            <Text style={{ color: '#C9D6E3', fontSize: 15 }}>Book doctors, keep your records, and compare treatment options in one place.</Text>
          </View>
          <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 20, gap: 14 }}>
            <Pills value={mode} onChange={(m) => { setMode(m); a.setError(null); }} options={[{ value: 'password', label: 'Email & password' }, { value: 'otp', label: 'One-time code' }]} />
            {mode === 'password' ? (
              <>
                <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
                <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
                {needTotp && <Input label="Authenticator code" value={totp} onChangeText={setTotp} keyboardType="number-pad" maxLength={6} />}
                <Button title="Sign in" busy={a.busy} onPress={() => a.run(async () => finish(await api.login(email.trim(), password, totp || undefined)))} />
              </>
            ) : (
              <>
                <Input label="Phone or email" value={target} onChangeText={setTarget} autoCapitalize="none" placeholder="+8801…" />
                {!otpSent ? (
                  <Button title="Send code" busy={a.busy} onPress={() => a.run(async () => setOtpSent(await api.requestOtp(target.trim())))} />
                ) : (
                  <>
                    {otpSent.simulated && (
                      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                        <SimulatedBadge text="SIMULATED SMS" />
                        <Text style={{ color: colors.muted }}>Code: {otpSent.devCode ?? 'see dev inbox'}</Text>
                      </View>
                    )}
                    <Input label="Code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
                    {needTotp && <Input label="Authenticator code" value={totp} onChangeText={setTotp} keyboardType="number-pad" maxLength={6} />}
                    <Button title="Verify and sign in" busy={a.busy} onPress={() => a.run(async () => finish(await api.verifyOtp(target.trim(), code, totp || undefined)))} />
                  </>
                )}
              </>
            )}
            <Alert>{a.error}</Alert>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ color: '#C9D6E3', fontSize: 13 }}>Demo accounts (password Demo@1234)</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {DEMO.map((d) => (
                <Pressable key={d.email} onPress={() => { setMode('password'); setEmail(d.email); setPassword('Demo@1234'); }} style={{ borderWidth: 1, borderColor: colors.turquoise, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
                  <Text style={{ color: colors.turquoise }}>{d.label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={{ color: '#8FA3B8', fontSize: 12 }}>New patients can register on the web portal. Partner, hospital and staff portals are web-only in this release.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
