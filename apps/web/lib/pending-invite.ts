import { api } from './api';

const KEY = 'rc-invite';
/** The invite token travels in the URL fragment (never sent to a server) and waits here while the person signs in. */
export const holdInvite = (token: string) => window.sessionStorage.setItem(KEY, token);
export const hasInvite = () => !!window.sessionStorage.getItem(KEY);
/** Returns the new companion id, or null when nothing was waiting. Throws the API's message if the link is no good. */
export async function acceptHeldInvite(): Promise<string | null> {
  const t = window.sessionStorage.getItem(KEY);
  if (!t) return null;
  window.sessionStorage.removeItem(KEY);
  return (await api.post<{ id: string }>('/companion/accept', { token: t })).id;
}
