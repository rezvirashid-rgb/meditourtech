'use client';
import { createApiClient } from '@medtour/api-client';

const storage = {
  get: (k: string) => (typeof window === 'undefined' ? null : window.localStorage.getItem(k)),
  set: (k: string, v: string) => window.localStorage.setItem(k, v),
  remove: (k: string) => window.localStorage.removeItem(k),
};

export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? '/v1',
  storage,
  onAuthLost: () => {
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
  },
});
export { money, ApiError } from '@medtour/api-client';
export type { Me } from '@medtour/api-client';
