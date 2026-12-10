/**
 * Typed fetch client shared by the web portals and the Expo app.
 * Handles bearer tokens, silent refresh-token rotation, JSON and multipart uploads.
 */
export interface TokenStorage {
  get(key: string): Promise<string | null> | string | null;
  set(key: string, value: string): Promise<void> | void;
  remove(key: string): Promise<void> | void;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
  }
}

export interface Me {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  roles: string[];
  portal: 'patient' | 'doctor' | 'hospital' | 'diagnostic' | 'agency' | 'affiliate' | 'insurer' | 'bank' | 'admin';
  permissions: string[];
  mfaEnabled: boolean;
  mfaRecommended: boolean;
  patientId: string | null;
  doctorId: string | null;
  doctorSlug?: string | null;
  affiliate: { id: string; code: string; category: string } | null;
  orgs: { id: string; name: string; type: string; role: string }[];
}

export interface LoginResult {
  accessToken?: string;
  refreshToken?: string;
  user?: Me;
  mfaRequired?: true;
}

const ACCESS = 'revibe.access';
const REFRESH = 'revibe.refresh';

export function createApiClient(opts: { baseUrl: string; storage: TokenStorage; onAuthLost?: () => void }) {
  let refreshing: Promise<boolean> | null = null;

  async function refresh(): Promise<boolean> {
    const rt = await opts.storage.get(REFRESH);
    if (!rt) return false;
    const res = await fetch(`${opts.baseUrl}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) });
    if (!res.ok) {
      await opts.storage.remove(ACCESS);
      await opts.storage.remove(REFRESH);
      return false;
    }
    const body = (await res.json()) as LoginResult;
    if (body.accessToken) await opts.storage.set(ACCESS, body.accessToken);
    if (body.refreshToken) await opts.storage.set(REFRESH, body.refreshToken);
    return !!body.accessToken;
  }

  async function request<T>(method: string, path: string, body?: unknown, init: { headers?: Record<string, string>; raw?: boolean } = {}, retried = false): Promise<T> {
    const token = await opts.storage.get(ACCESS);
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    const res = await fetch(`${opts.baseUrl}${path}`, {
      method,
      headers: { ...(isForm || body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
    if (res.status === 401 && !retried && (await opts.storage.get(REFRESH))) {
      refreshing ??= refresh().finally(() => (refreshing = null));
      if (await refreshing) return request<T>(method, path, body, init, true);
      opts.onAuthLost?.();
    }
    if (!res.ok) {
      let payload: unknown;
      try {
        payload = await res.json();
      } catch {
        payload = undefined;
      }
      const msg = (payload as { message?: string | string[] })?.message;
      throw new ApiError(res.status, Array.isArray(msg) ? msg.join(', ') : msg ?? res.statusText, payload);
    }
    if (init.raw) return res as unknown as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  const api = {
    get: <T = any>(path: string) => request<T>('GET', path),
    post: <T = any>(path: string, body?: unknown, headers?: Record<string, string>) => request<T>('POST', path, body ?? {}, { headers }),
    put: <T = any>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
    patch: <T = any>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
    del: <T = any>(path: string) => request<T>('DELETE', path),
    upload: <T = any>(path: string, form: FormData) => request<T>('POST', path, form),
    raw: (path: string) => request<Response>('GET', path, undefined, { raw: true }),

    async login(email: string, password: string, totp?: string) {
      const r = await request<LoginResult>('POST', '/auth/login', { email, password, totp });
      if (r.accessToken) {
        await opts.storage.set(ACCESS, r.accessToken);
        await opts.storage.set(REFRESH, r.refreshToken!);
      }
      return r;
    },
    async requestOtp(target: string) {
      return request<{ sent: boolean; userExists: boolean; devCode?: string; simulated: boolean }>('POST', '/auth/otp/request', { target });
    },
    async verifyOtp(target: string, code: string, totp?: string) {
      const r = await request<LoginResult>('POST', '/auth/otp/verify', { target, code, totp });
      if (r.accessToken) {
        await opts.storage.set(ACCESS, r.accessToken);
        await opts.storage.set(REFRESH, r.refreshToken!);
      }
      return r;
    },
    async register(input: { fullName: string; phone?: string; email?: string; password?: string; role: string; otp: string; orgName?: string; referralCode?: string }) {
      const r = await request<LoginResult>('POST', '/auth/register', input);
      if (r.accessToken) {
        await opts.storage.set(ACCESS, r.accessToken);
        await opts.storage.set(REFRESH, r.refreshToken!);
      }
      return r;
    },
    me: () => request<Me>('GET', '/auth/me'),
    async logout() {
      const rt = await opts.storage.get(REFRESH);
      try {
        if (rt) await request('POST', '/auth/logout', { refreshToken: rt });
      } catch {
        /* ignore */
      }
      await opts.storage.remove(ACCESS);
      await opts.storage.remove(REFRESH);
    },
    async isLoggedIn() {
      return !!(await opts.storage.get(ACCESS));
    },
  };
  return api;
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** Format integer minor units. */
export function money(minor: number | null | undefined, currency = 'BDT') {
  if (minor == null) return '—';
  const major = minor / 100;
  const symbol: Record<string, string> = { BDT: '৳', USD: '$', INR: '₹', THB: '฿', SGD: 'S$', MYR: 'RM', AED: 'AED ' };
  return `${symbol[currency] ?? currency + ' '}${major.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}
