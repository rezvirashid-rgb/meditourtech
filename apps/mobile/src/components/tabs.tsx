import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, Tabs } from 'expo-router';
import { colors } from '@medtour/ui-tokens';
import { Loading } from './ui';
import { useAuth } from '@/lib/auth';

type Tab = { name: string; title: string; icon: keyof typeof Ionicons.glyphMap };

/** Bottom-tab shell shared by the patient and doctor groups; also guards the group by portal. */
export function PortalTabs({ portal, tabs }: { portal: 'patient' | 'doctor'; tabs: Tab[] }) {
  const { me, loading } = useAuth();
  if (loading) return <Loading />;
  if (!me) return <Redirect href="/login" />;
  if (me.portal !== portal) return <Redirect href="/" />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.navy },
        headerTintColor: '#fff',
        tabBarActiveTintColor: colors.teal,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bgSoft },
      }}
    >
      {tabs.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ title: t.title, tabBarIcon: ({ color, size }) => <Ionicons name={t.icon} color={String(color)} size={size} /> }} />
      ))}
    </Tabs>
  );
}
