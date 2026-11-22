import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import * as Updates from 'expo-updates';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DevSettings, I18nManager } from 'react-native';
import { isSupportedLanguage, messages, mobileMessages, type Lang } from '@campus/i18n';

const LANG_KEY = 'cm.lang';
const RELOAD_GUARD_KEY = 'cm.rtlReloadGuard';

/** i18next resources = mobile UI strings + shared domain strings (status, severity…) from packages/i18n. */
const resources = Object.fromEntries(
  (['ar', 'fr', 'en'] as const).map((l) => [
    l,
    {
      translation: {
        ...mobileMessages[l],
        domain: { status: messages[l].status, severity: messages[l].severity, role: messages[l].role },
      },
    },
  ]),
);

void i18n.use(initReactI18next).init({
  resources,
  lng: 'fr',
  fallbackLng: 'en',
  interpolation: { escapeValue: false }, // React Native renders text, no HTML
  returnNull: false,
});

export default i18n;

export const isRtlLang = (l: string) => l === 'ar';

function deviceLanguage(): Lang {
  const code = getLocales()[0]?.languageCode;
  return isSupportedLanguage(code) ? code : 'fr';
}

async function reloadApp() {
  try {
    await Updates.reloadAsync();
  } catch {
    // expo-updates is unavailable in some dev setups
    DevSettings.reload();
  }
}

/**
 * Load the saved language (or the device language) and make sure the native layout
 * direction matches it. RN only applies a direction change after a restart, so when
 * they differ we force the direction and reload once (guarded against reload loops).
 */
export async function initLanguage(): Promise<Lang> {
  const saved = await AsyncStorage.getItem(LANG_KEY);
  const lang = isSupportedLanguage(saved) ? saved : deviceLanguage();
  await i18n.changeLanguage(lang);
  const wantRtl = isRtlLang(lang);
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL !== wantRtl) {
    const guard = await AsyncStorage.getItem(RELOAD_GUARD_KEY);
    if (guard !== lang) {
      await AsyncStorage.setItem(RELOAD_GUARD_KEY, lang);
      I18nManager.forceRTL(wantRtl);
      await reloadApp();
    }
  } else {
    await AsyncStorage.removeItem(RELOAD_GUARD_KEY);
  }
  return lang;
}

/**
 * Switch language. Arabic → I18nManager.forceRTL(true) + automatic reload;
 * French/English → forceRTL(false) + reload when coming from Arabic.
 * Returns true when a reload was triggered.
 */
export async function changeLanguage(lang: Lang): Promise<boolean> {
  await AsyncStorage.setItem(LANG_KEY, lang);
  await i18n.changeLanguage(lang);
  const wantRtl = isRtlLang(lang);
  if (I18nManager.isRTL !== wantRtl) {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(wantRtl);
    await AsyncStorage.setItem(RELOAD_GUARD_KEY, lang);
    await reloadApp();
    return true;
  }
  return false;
}

export const currentLang = () => (isSupportedLanguage(i18n.language) ? i18n.language : 'fr') as Lang;
