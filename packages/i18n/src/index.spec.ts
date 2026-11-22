import { formatDate, formatDigits, formatNumber, messages, normalizeArabic, resolveLanguage, translate, webMessages, mobileMessages } from './index';

describe('normalizeArabic', () => {
  it('unifies alef forms', () => {
    expect(normalizeArabic('أحمد إبراهيم آمال')).toBe('احمد ابراهيم امال');
  });
  it('maps taa marbuta and alef maqsura', () => {
    expect(normalizeArabic('قاعة مستشفى')).toBe('قاعه مستشفي');
  });
  it('strips tashkeel and tatweel', () => {
    expect(normalizeArabic('مَكْتَبَـــة')).toBe('مكتبه');
  });
  it('maps Arabic-Indic digits and lowercases Latin', () => {
    expect(normalizeArabic('Salle ١٠٢  B')).toBe('salle 102 b');
  });
  it('makes query and stored text match', () => {
    expect(normalizeArabic('إنارة')).toBe(normalizeArabic('انارة'));
  });
});

describe('resolveLanguage', () => {
  it('honours q-values and regional tags', () => {
    expect(resolveLanguage('de;q=1, ar-DZ;q=0.9, fr;q=0.8')).toBe('ar');
    expect(resolveLanguage('en-US,en;q=0.9')).toBe('en');
    expect(resolveLanguage(undefined)).toBe('fr');
  });
});

describe('translate', () => {
  it('interpolates and falls back', () => {
    expect(translate('en', 'errors.invalidTransition', { from: 'New', to: 'Closed' })).toContain('New');
    expect(translate('ar', 'does.not.exist')).toBe('does.not.exist');
    expect(translate('fr', 'status.NEW', {}, { fr: { 'status.NEW': 'Ouvert' } })).toBe('Ouvert');
  });
  it('has the same keys in every locale', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
    const en = keys(messages.en).sort();
    expect(keys(messages.fr).sort()).toEqual(en);
    expect(keys(messages.ar).sort()).toEqual(en);
    const webEn = keys(webMessages.en).sort();
    expect(keys(webMessages.fr).sort()).toEqual(webEn);
    expect(keys(webMessages.ar).sort()).toEqual(webEn);
    const mobEn = keys(mobileMessages.en).sort();
    expect(keys(mobileMessages.fr).sort()).toEqual(mobEn);
    expect(keys(mobileMessages.ar).sort()).toEqual(mobEn);
  });
});

describe('formatDigits', () => {
  it('renders Arabic-Indic digits', () => {
    expect(formatDigits('Ticket 42', 'ARAB')).toBe('Ticket ٤٢');
    expect(formatDigits('1,234.5', 'ARAB')).toBe('١٬٢٣٤٫٥');
  });
  it('converts Eastern Arabic (and Persian) digits back to Western', () => {
    // What Hermes/Android returns for "ar" even when asked for -u-nu-latn
    expect(formatDigits('٢٣ نوفمبر ٢٠٢٦، ١٠:٣٠', 'LATN')).toBe('23 نوفمبر 2026، 10:30');
    expect(formatDigits('١٬٢٣٤٫٥', 'LATN')).toBe('1,234.5');
    expect(formatDigits('۱۲۳', 'LATN')).toBe('123');
  });
  it('is idempotent', () => {
    expect(formatDigits(formatDigits('42', 'ARAB'), 'ARAB')).toBe('٤٢');
    expect(formatDigits(formatDigits('٤٢', 'LATN'), 'LATN')).toBe('42');
  });
});

describe('formatNumber / formatDate honour the digit style in Arabic', () => {
  const d = new Date('2026-11-23T10:30:00Z');
  it('Western digits in Arabic', () => {
    expect(formatNumber(1234, 'ar', 'LATN')).toMatch(/^[0-9.,  ٬]+$/);
    expect(formatDate(d, { lang: 'ar', digitStyle: 'LATN', timeZone: 'UTC' })).not.toMatch(/[٠-٩]/);
  });
  it('Eastern digits in Arabic', () => {
    expect(formatNumber(1234, 'ar', 'ARAB')).toMatch(/[٠-٩]/);
    expect(formatDate(d, { lang: 'ar', digitStyle: 'ARAB', timeZone: 'UTC' })).not.toMatch(/[0-9]/);
  });
});
