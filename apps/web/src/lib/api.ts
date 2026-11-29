'use client';

import { createApiClient, type TokenPair, type TokenStore } from '@campus/api-client';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

const TOKENS_KEY = 'cm.tokens';
const TENANT_OVERRIDE_KEY = 'cm.tenantOverride';

/**
 * Tokens live in localStorage (simple SPA model). For stricter XSS posture, move them
 * behind a Next.js route-handler BFF with httpOnly cookies — the client API stays the same.
 */
// `satisfies` keeps get() typed as synchronous (localStorage), unlike the async-capable TokenStore.
export const tokenStore = {
  get() {
    if (typeof window === 'undefined') return null;
    try {
      return JSON.parse(localStorage.getItem(TOKENS_KEY) ?? 'null') as TokenPair | null;
    } catch {
      return null;
    }
  },
  set(tokens: TokenPair | null) {
    if (typeof window === 'undefined') return;
    if (tokens) localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
    else localStorage.removeItem(TOKENS_KEY);
  },
} satisfies TokenStore;

export const tenantOverride = {
  get: (): { id: string; name: string } | null => {
    if (typeof window === 'undefined') return null;
    try {
      return JSON.parse(localStorage.getItem(TENANT_OVERRIDE_KEY) ?? 'null');
    } catch {
      return null;
    }
  },
  set: (v: { id: string; name: string } | null) => {
    if (v) localStorage.setItem(TENANT_OVERRIDE_KEY, JSON.stringify(v));
    else localStorage.removeItem(TENANT_OVERRIDE_KEY);
  },
};

const currentLang = () => {
  const l = typeof document !== 'undefined' ? document.documentElement.lang : 'fr';
  return (['ar', 'fr', 'en'].includes(l) ? l : 'fr') as 'ar' | 'fr' | 'en';
};

export const api = createApiClient({
  baseUrl: API_URL,
  tokenStore,
  getLanguage: currentLang,
  getTenantOverride: () => tenantOverride.get()?.id,
  onSessionExpired: () => {
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    }
  },
});
