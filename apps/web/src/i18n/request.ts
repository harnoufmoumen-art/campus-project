import { getRequestConfig } from 'next-intl/server';
import { cookies, headers } from 'next/headers';
import { messages, resolveLanguage, webMessages, isSupportedLanguage, type Lang } from '@campus/i18n';

export const LOCALE_COOKIE = 'NEXT_LOCALE';

/**
 * Locale without URL prefixes: cookie (set by the language switcher / on login)
 * → Accept-Language → French.
 * Messages = shared domain strings (status, severity, categories…) + dashboard UI strings,
 * both from packages/i18n.
 */
export default getRequestConfig(async () => {
  const fromCookie = cookies().get(LOCALE_COOKIE)?.value;
  const locale: Lang = isSupportedLanguage(fromCookie) ? fromCookie : resolveLanguage(headers().get('accept-language'));
  const base = messages[locale];
  return {
    locale,
    messages: {
      ...webMessages[locale],
      domain: { status: base.status, severity: base.severity, role: base.role, category: base.category },
    },
    // Dates are formatted by our own helpers (digit style + Hijri support); this only covers next-intl defaults.
    timeZone: 'Africa/Algiers',
  };
});
