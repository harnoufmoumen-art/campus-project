import { formatDigits, messages, normalizeArabic, resolveLanguage, translate, webMessages, mobileMessages } from './index';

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
  });
});
