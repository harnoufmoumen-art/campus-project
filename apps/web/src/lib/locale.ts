'use client';

import type { Lang } from '@campus/i18n';

export const LOCALE_COOKIE = 'NEXT_LOCALE';

/** Persist the UI language; the server reads it in src/i18n/request.ts. Call router.refresh() afterwards. */
export function setLocaleCookie(lang: Lang) {
  document.cookie = `${LOCALE_COOKIE}=${lang}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
