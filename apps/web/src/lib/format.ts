'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { formatDate, formatDigits, formatNumber, pickTranslation, type Lang } from '@campus/i18n';
import type { TranslatableText } from '@campus/api-client';
import { useAuth } from './auth';

/**
 * Formatting that honours the active locale AND the signed-in user's
 * digit style (0123 vs ٠١٢٣) and calendar (Gregorian vs Hijri). Use everywhere numbers/dates render.
 */
export function useFormat() {
  const lang = useLocale() as Lang;
  const { user } = useAuth();
  const t = useTranslations('common');
  const digitStyle = user?.digitStyle ?? 'LATN';
  const calendar = user?.calendarPreference ?? 'GREGORIAN';

  return useMemo(() => {
    const num = (n: number | null | undefined, opts?: Intl.NumberFormatOptions) =>
      n === null || n === undefined || Number.isNaN(n) ? '—' : formatNumber(n, lang, digitStyle, opts);
    const locale = lang === 'ar' ? 'ar' : lang === 'fr' ? 'fr-FR' : 'en-GB';
    const intlLocale = `${locale}-u-ca-${calendar === 'HIJRI' ? 'islamic-umalqura' : 'gregory'}-nu-${digitStyle === 'ARAB' ? 'arab' : 'latn'}`;
    const dateOnly = new Intl.DateTimeFormat(intlLocale, { dateStyle: 'medium' });
    const dayMonth = new Intl.DateTimeFormat(intlLocale, { day: 'numeric', month: 'short' });
    const time = new Intl.DateTimeFormat(intlLocale, { hour: '2-digit', minute: '2-digit' });
    const toDate = (d: string | Date) => (typeof d === 'string' ? new Date(d) : d);

    /** "3 h", "2 d", "45 min" — localized and digit-styled. */
    const duration = (ms: number) => {
      const min = Math.round(Math.abs(ms) / 60_000);
      if (min < 60) return t('minutes', { count: num(min) });
      const h = Math.round(min / 60);
      if (h < 48) return t('hours', { count: num(h) });
      return t('days', { count: num(Math.round(h / 24)) });
    };

    return {
      lang,
      num,
      pct: (n: number | null | undefined) => (n === null || n === undefined ? '—' : num(n / 100, { style: 'percent', maximumFractionDigits: 1 })),
      dateTime: (d: string | Date | null | undefined) =>
        d ? formatDate(toDate(d), { lang, digitStyle, calendar }) : '—',
      date: (d: string | Date | null | undefined) => (d ? formatDigits(dateOnly.format(toDate(d)), digitStyle) : '—'),
      dayMonth: (d: string | Date) => formatDigits(dayMonth.format(toDate(d)), digitStyle),
      time: (d: string | Date) => formatDigits(time.format(toDate(d)), digitStyle),
      duration,
      minutes: (m: number | null | undefined) => (m === null || m === undefined ? '—' : duration(m * 60_000)),
      tr: (v: TranslatableText | Record<string, string> | null | undefined) => pickTranslation(v as Record<Lang, string>, lang),
    };
  }, [lang, digitStyle, calendar, t]);
}
