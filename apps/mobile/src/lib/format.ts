import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDigits, pickTranslation, type Lang } from '@campus/i18n';
import type { TranslatableText } from '@campus/api-client';
import { useAuth } from './auth';

const LOCALE: Record<Lang, string> = { ar: 'ar', fr: 'fr-FR', en: 'en-GB' };

/**
 * Hermes ships Intl, but numbering-system and Hijri-calendar support varies by platform/ICU.
 * We format with Latin digits, then convert digits ourselves (always correct), and try the
 * Hijri calendar with a safe fallback to Gregorian.
 */
export function makeFormatter(lang: Lang, digitStyle: 'LATN' | 'ARAB', calendar: 'GREGORIAN' | 'HIJRI') {
  const d = (s: string) => formatDigits(s, digitStyle);
  const dtf = (opts: Intl.DateTimeFormatOptions) => {
    const base = `${LOCALE[lang]}-u-nu-latn`;
    if (calendar === 'HIJRI') {
      try {
        const f = new Intl.DateTimeFormat(`${base}-ca-islamic-umalqura`, opts);
        if (f.resolvedOptions().calendar?.startsWith('islamic')) return f;
      } catch {
        /* fall back to Gregorian */
      }
    }
    return new Intl.DateTimeFormat(base, opts);
  };
  const dateTimeF = dtf({ dateStyle: 'medium', timeStyle: 'short' });
  const dateF = dtf({ dateStyle: 'medium' });
  const timeF = dtf({ hour: '2-digit', minute: '2-digit' });
  const numF = new Intl.NumberFormat(`${LOCALE[lang]}-u-nu-latn`);
  const toDate = (v: string | Date) => (typeof v === 'string' ? new Date(v) : v);

  return {
    num: (n: number | null | undefined) => (n === null || n === undefined ? '—' : d(numF.format(n))),
    /** Ticket numbers: no grouping separators */
    ref: (n: number) => d(String(n)),
    digits: d,
    dateTime: (v?: string | Date | null) => (v ? d(dateTimeF.format(toDate(v))) : '—'),
    date: (v?: string | Date | null) => (v ? d(dateF.format(toDate(v))) : '—'),
    time: (v: string | Date) => d(timeF.format(toDate(v))),
    /** mm:ss or h:mm:ss for timers */
    clock: (ms: number) => {
      const s = Math.max(0, Math.floor(ms / 1000));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = s % 60;
      const pad = (x: number) => String(x).padStart(2, '0');
      return d(h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`);
    },
    tr: (v: TranslatableText | Record<string, string> | null | undefined) => pickTranslation(v as Record<Lang, string>, lang),
  };
}

export function useFormat() {
  const { i18n, t } = useTranslation();
  const { user } = useAuth();
  const lang = (['ar', 'fr', 'en'].includes(i18n.language) ? i18n.language : 'fr') as Lang;
  return useMemo(() => {
    const f = makeFormatter(lang, user?.digitStyle ?? (lang === 'ar' ? 'ARAB' : 'LATN'), user?.calendarPreference ?? 'GREGORIAN');
    const duration = (ms: number) => {
      const min = Math.round(Math.abs(ms) / 60_000);
      if (min < 60) return t('time.minutes', { count: f.num(min) as unknown as number });
      const h = Math.round(min / 60);
      if (h < 48) return t('time.hours', { count: f.num(h) as unknown as number });
      return t('time.days', { count: f.num(Math.round(h / 24)) as unknown as number });
    };
    return { ...f, lang, duration };
  }, [lang, user?.digitStyle, user?.calendarPreference, t]);
}
