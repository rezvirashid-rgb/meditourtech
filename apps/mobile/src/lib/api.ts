import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Alert as RNAlert, Platform } from 'react-native';
import { createApiClient, type TokenStorage } from '@medtour/api-client';

/**
 * Tokens live in the iOS Keychain / Android Keystore via expo-secure-store.
 * On the web build (Expo for web) they fall back to localStorage, as the web portal does.
 */
const storage: TokenStorage =
  Platform.OS === 'web'
    ? {
        get: (k) => (typeof window === 'undefined' ? null : window.localStorage.getItem(k)),
        set: (k, v) => window.localStorage.setItem(k, v),
        remove: (k) => window.localStorage.removeItem(k),
      }
    : {
        get: (k) => SecureStore.getItemAsync(k),
        set: (k, v) => SecureStore.setItemAsync(k, v),
        remove: (k) => SecureStore.deleteItemAsync(k),
      };

/**
 * API base URL. Set EXPO_PUBLIC_API_URL for a deployed API. In development the app talks to the API
 * on the machine running the Expo dev server (port 4000), which also works from a phone on the same Wi-Fi.
 */
function resolveBaseUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  if (Platform.OS === 'web') return typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:4000/v1` : 'http://localhost:4000/v1';
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? (Platform.OS === 'android' ? '10.0.2.2' : 'localhost')}:4000/v1`;
}

export const API_URL = resolveBaseUrl();

let onAuthLost: (() => void) | undefined;
export const setAuthLostHandler = (fn: () => void) => (onAuthLost = fn);

export const api = createApiClient({ baseUrl: API_URL, storage, onAuthLost: () => onAuthLost?.() });
export { money, ApiError } from '@medtour/api-client';
export type { Me } from '@medtour/api-client';

/** Random idempotency key for payment intents (crypto.randomUUID is not available on every RN runtime). */
export function idempotencyKey() {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtDay = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const label = (s: string) => s.replace(/_/g, ' ');

/** Cross-platform confirm/notify: React Native's Alert is a no-op on the web build. */
export function confirm(title: string, message: string, onYes: () => void, yes = 'OK') {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onYes();
    return;
  }
  RNAlert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: yes, onPress: onYes }]);
}
export function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else RNAlert.alert(title, message);
}
