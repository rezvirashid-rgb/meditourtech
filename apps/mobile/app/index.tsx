import { Redirect } from 'expo-router';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** Routes each signed-in user to their portal. Partner and staff portals stay on the web for now. */
export default function Index() {
  const { me, loading } = useAuth();
  if (loading) return <Loading />;
  if (!me) return <Redirect href="/login" />;
  if (me.portal === 'patient') return <Redirect href="/(patient)/home" />;
  // Front-desk assistants use the web front desk for now.
  if (me.portal === 'doctor' && me.permissions.includes('clinical.write')) return <Redirect href="/(doctor)/today" />;
  return <Redirect href="/unsupported" />;
}
