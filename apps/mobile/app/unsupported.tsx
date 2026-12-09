import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View } from 'react-native';
import { Button, Card, H1, P } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function Unsupported() {
  const { me, signOut } = useAuth();
  return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
      <Card>
        <H1>Use the web portal</H1>
        <P muted>
          {me?.fullName}, the {me?.portal} portal is available on the web in this release. The mobile app currently covers patients and doctors.
        </P>
        <View style={{ marginTop: 8 }}>
          <Button title="Sign out" variant="secondary" onPress={async () => { await signOut(); router.replace('/login'); }} />
        </View>
      </Card>
    </SafeAreaView>
  );
}
