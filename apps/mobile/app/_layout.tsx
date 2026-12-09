import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '@medtour/ui-tokens';
import { AuthProvider } from '@/lib/auth';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.navy },
            headerTintColor: '#fff',
            headerTitleStyle: { fontWeight: '600' },
            contentStyle: { backgroundColor: colors.bgSoft },
            headerBackTitle: 'Back',
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="(patient)" options={{ headerShown: false }} />
          <Stack.Screen name="(doctor)" options={{ headerShown: false }} />
          <Stack.Screen name="unsupported" options={{ headerShown: false }} />
          <Stack.Screen name="doctor/[slug]" options={{ title: 'Doctor' }} />
          <Stack.Screen name="appointment/[id]" options={{ title: 'Appointment' }} />
          <Stack.Screen name="record/[id]" options={{ title: 'Health record' }} />
          <Stack.Screen name="case/[id]" options={{ title: 'Treatment abroad' }} />
          <Stack.Screen name="case/new" options={{ title: 'New case' }} />
          <Stack.Screen name="symptom-check" options={{ title: 'Symptom check' }} />
          <Stack.Screen name="prescriptions" options={{ title: 'Prescriptions' }} />
          <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
          <Stack.Screen name="messages/index" options={{ title: 'Messages' }} />
          <Stack.Screen name="messages/[id]" options={{ title: 'Conversation' }} />
          <Stack.Screen name="consult/[id]" options={{ title: 'Consultation' }} />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
