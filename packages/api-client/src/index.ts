import createClient, { type Middleware } from 'openapi-fetch';
import type { ApiError, TokenPair } from '@campus/types';
import type { paths } from './schema';
import { createResources } from './resources';

export type { paths, components } from './schema';
export * from '@campus/types';
export * from './resources';

/**
 * Pluggable token storage so the same client works on web (localStorage)
 * and mobile (expo-secure-store).
 */
export interface TokenStore {
  get(): Promise<TokenPair | null> | TokenPair | null;
  set(tokens: TokenPair | null): Promise<void> | void;
}

export interface ApiClientOptions {
  /** API origin, e.g. https://api.example.com (paths include /api/v1). */
  baseUrl: string;
  tokenStore: TokenStore;
  /** Current UI language, sent as Accept-Language so errors/labels come back localized. */
  getLanguage?: () => 'ar' | 'fr' | 'en';
  /** SUPER_ADMIN only: act on another tenant. */
  getTenantOverride?: () => string | null | undefined;
  /** Called when refresh fails, e.g. to navigate to the login screen. */
  onSessionExpired?: () => void;
  fetch?: typeof fetch;
}

/** Error thrown by `request()` — carries the API's localized `{ statusCode, code, message, details }`. */
export class ApiRequestError extends Error implements ApiError {
  statusCode: number;
  code: string;
  details?: unknown;
  constructor(body: ApiError) {
    super(body.message);
    this.statusCode = body.statusCode;
    this.code = body.code;
    this.details = body.details;
  }
}

export type Query = Record<string, string | number | boolean | string[] | null | undefined>;

export function toQueryString(q?: Query): string {
  if (!q) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      if (v.length) p.set(k, v.join(','));
    } else p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

export function createApiClient(opts: ApiClientOptions) {
  const origin = opts.baseUrl.replace(/\/$/, '');
  const prefix = `${origin}/api/v1`;
  const fetchImpl: typeof fetch = opts.fetch ?? ((...a) => globalThis.fetch(...a));
  let refreshing: Promise<TokenPair | null> | null = null;

  async function refresh(): Promise<TokenPair | null> {
    const current = await opts.tokenStore.get();
    if (!current?.refreshToken) return null;
    const res = await fetchImpl(`${prefix}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: current.refreshToken }),
    });
    if (!res.ok) {
      await opts.tokenStore.set(null);
      opts.onSessionExpired?.();
      return null;
    }
    const tokens = (await res.json()) as TokenPair;
    await opts.tokenStore.set(tokens);
    return tokens;
  }

  async function headers(extra?: HeadersInit): Promise<Headers> {
    const h = new Headers(extra);
    const tokens = await opts.tokenStore.get();
    if (tokens?.accessToken) h.set('Authorization', `Bearer ${tokens.accessToken}`);
    if (opts.getLanguage) h.set('Accept-Language', opts.getLanguage());
    const tenant = opts.getTenantOverride?.();
    if (tenant) h.set('X-Tenant-Id', tenant);
    return h;
  }

  /** Fetch with auth headers and a single-flight token refresh + one replay on 401. */
  async function authedFetch(url: string, init: RequestInit = {}): Promise<Response> {
    let res = await fetchImpl(url, { ...init, headers: await headers(init.headers) });
    if (res.status === 401 && !url.includes('/auth/login') && !url.includes('/auth/refresh')) {
      refreshing ??= refresh().finally(() => (refreshing = null));
      const tokens = await refreshing;
      if (tokens) res = await fetchImpl(url, { ...init, headers: await headers(init.headers) });
    }
    return res;
  }

  /** JSON request against /api/v1. Throws ApiRequestError with the localized message on failure. */
  async function request<T>(method: string, path: string, body?: unknown, query?: Query): Promise<T> {
    const res = await authedFetch(`${prefix}${path}${toQueryString(query)}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      let err: ApiError;
      try {
        err = (await res.json()) as ApiError;
      } catch {
        err = { statusCode: res.status, code: 'http', message: res.statusText || `HTTP ${res.status}` };
      }
      throw new ApiRequestError(err);
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** Binary download (PDF/XLSX) with auth. */
  async function download(path: string, query?: Query): Promise<Blob> {
    const res = await authedFetch(`${prefix}${path}${toQueryString(query)}`);
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as ApiError | null;
      throw new ApiRequestError(err ?? { statusCode: res.status, code: 'http', message: `HTTP ${res.status}` });
    }
    return res.blob();
  }

  // Low-level OpenAPI-typed client (fully typed once `npm run api-client:generate` has run).
  // (No automatic refresh on this low-level client; `request()` below handles it.)
  const openapi = createClient<paths>({ baseUrl: origin, fetch: fetchImpl });
  const authHeaders: Middleware = {
    async onRequest({ request }) {
      (await headers()).forEach((v, k) => request.headers.set(k, v));
      return request;
    },
  };
  openapi.use(authHeaders);

  return {
    openapi,
    request,
    download,
    refresh,
    /** Upload a file straight to S3/MinIO using a URL from POST /media/upload-url. */
    async uploadToSignedUrl(target: { uploadUrl: string; headers: Record<string, string> }, body: Blob | ArrayBuffer | Uint8Array) {
      const h = { ...target.headers };
      delete h['Content-Length']; // browsers set it themselves
      const res = await fetchImpl(target.uploadUrl, { method: 'PUT', headers: h, body: body as BodyInit });
      if (!res.ok) throw new Error(`Upload failed with HTTP ${res.status}`);
    },
    ...createResources(request, download),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
