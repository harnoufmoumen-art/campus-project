import ar from './locales/ar.json';
import en from './locales/en.json';
import fr from './locales/fr.json';
import webAr from './locales/web/ar.json';
import webEn from './locales/web/en.json';
import webFr from './locales/web/fr.json';
import mobileAr from './locales/mobile/ar.json';
import mobileEn from './locales/mobile/en.json';
import mobileFr from './locales/mobile/fr.json';

export const SUPPORTED_LANGUAGES = ['ar', 'fr', 'en'] as const;
export type Lang = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Lang = 'fr';
export const RTL_LANGUAGES: readonly Lang[] = ['ar'];

export type Messages = typeof en;
export const messages: Record<Lang, Messages> = { ar, fr, en };

/** Dashboard UI strings (ICU format, single braces) — used by apps/web via next-intl. */
export type WebMessages = typeof webEn;
export const webMessages: Record<Lang, WebMessages> = { ar: webAr, fr: webFr, en: webEn };

/** Mobile app UI strings (i18next format, {{var}}) — used by apps/mobile. */
export type MobileMessages = typeof mobileEn;
export const mobileMessages: Record<Lang, MobileMessages> = { ar: mobileAr, fr: mobileFr, en: mobileEn };

/** Format a number honouring the user's digit style (Western vs Arabic-Indic). */
export function formatNumber(value: number, lang: Lang, digitStyle: 'LATN' | 'ARAB' = 'LATN', opts?: Intl.NumberFormatOptions): string {
  const locale = lang === 'ar' ? 'ar' : lang === 'fr' ? 'fr-FR' : 'en-GB';
  // Post-process: some engines (Hermes/Android ICU) ignore the -u-nu- extension for "ar".
  return formatDigits(new Intl.NumberFormat(`${locale}-u-nu-${digitStyle === 'ARAB' ? 'arab' : 'latn'}`, opts).format(value), digitStyle);
}

export const isRtl = (lang: Lang) => RTL_LANGUAGES.includes(lang);
export const dir = (lang: Lang): 'rtl' | 'ltr' => (isRtl(lang) ? 'rtl' : 'ltr');

export function isSupportedLanguage(v: unknown): v is Lang {
  return typeof v === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(v);
}

function lookup(tree: unknown, key: string): string | undefined {
  let node: unknown = tree;
  for (const part of key.split('.')) {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) {
      node = (node as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof node === 'string' ? node : undefined;
}

/** Replace {{var}} placeholders. Unknown vars are left empty. */
export function interpolate(template: string, params: Record<string, unknown> = {}): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, name: string) => {
    const v = params[name];
    return v === undefined || v === null ? '' : String(v);
  });
}

/**
 * Translate a dotted key. Lookup order: overrides[lang] → messages[lang] → messages.en → key.
 * `overrides` lets the API inject per-tenant translations stored in the database.
 */
export function translate(
  lang: Lang,
  key: string,
  params?: Record<string, unknown>,
  overrides?: Partial<Record<Lang, Record<string, string>>>,
): string {
  const raw =
    overrides?.[lang]?.[key] ?? lookup(messages[lang], key) ?? lookup(messages.en, key) ?? key;
  return interpolate(raw, params);
}

/** Parse an Accept-Language header ("ar-DZ,ar;q=0.9,fr;q=0.8") into the best supported language. */
export function resolveLanguage(header: string | undefined | null, fallback: Lang = DEFAULT_LANGUAGE): Lang {
  if (!header) return fallback;
  const ranked = header
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.find((p) => p.trim().startsWith('q='));
      return { base: tag.trim().toLowerCase().split('-')[0], q: q ? Number(q.split('=')[1]) : 1 };
    })
    .filter((x) => x.base && !Number.isNaN(x.q))
    .sort((a, b) => b.q - a.q);
  for (const { base } of ranked) if (isSupportedLanguage(base)) return base;
  return fallback;
}

/** Pick the value for `lang` from a {ar,fr,en} JSON field, falling back sensibly. */
export function pickTranslation(
  value: Partial<Record<Lang, string>> | null | undefined,
  lang: Lang,
): string {
  if (!value) return '';
  return value[lang] || value.fr || value.en || value.ar || '';
}

// ---------------- Arabic text normalization ----------------

// Tashkeel (harakat), Quranic marks, superscript alef, and tatweel.
const TASHKEEL = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

/**
 * Normalize text for search: unify alef forms (أ إ آ ٱ → ا), ة → ه, ى → ي,
 * ؤ → و, ئ → ي, strip tashkeel/tatweel, map Arabic-Indic digits to ASCII,
 * lowercase Latin and collapse whitespace.
 * Apply to BOTH stored text and incoming queries.
 */
export function normalizeArabic(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .normalize('NFKC')
    .replace(TASHKEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const ARABIC_INDIC = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/**
 * Force a string into the user's digit style, in BOTH directions:
 *  - ARAB: 0-9 → ٠-٩ (and "." / "," inside numbers → ٫ / ٬)
 *  - LATN: ٠-٩ and Persian ۰-۹ → 0-9, ٫ → ".", ٬ → ","
 * Always apply this after Intl formatting: engines that ignore `-u-nu-latn`
 * for Arabic (e.g. Hermes on Android) would otherwise force Eastern digits.
 */
export function formatDigits(text: string, style: 'LATN' | 'ARAB'): string {
  if (style === 'ARAB') {
    return text
      .replace(/(\d)\.(?=\d)/g, '$1٫')
      .replace(/(\d),(?=\d)/g, '$1٬')
      .replace(/[0-9]/g, (d) => ARABIC_INDIC[Number(d)]);
  }
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

/** Format a date for a user, honoring language, digit style and calendar preference. */
export function formatDate(
  date: Date,
  opts: { lang: Lang; digitStyle?: 'LATN' | 'ARAB'; calendar?: 'GREGORIAN' | 'HIJRI'; timeZone?: string },
): string {
  const locale = opts.lang === 'ar' ? 'ar-DZ' : opts.lang === 'fr' ? 'fr-FR' : 'en-GB';
  const calendar = opts.calendar === 'HIJRI' ? 'islamic-umalqura' : 'gregory';
  const numberingSystem = opts.digitStyle === 'ARAB' ? 'arab' : 'latn';
  const out = new Intl.DateTimeFormat(`${locale}-u-ca-${calendar}-nu-${numberingSystem}`, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: opts.timeZone,
  }).format(date);
  return formatDigits(out, opts.digitStyle ?? 'LATN');
}
