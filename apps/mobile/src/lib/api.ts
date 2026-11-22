import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { createApiClient, type ApiClient, type TokenPair, type TokenStore } from '@campus/api-client';
import i18n from './i18n';

const API_URL_KEY = 'cm.apiUrl';
const TOKENS_KEY = 'cm.tokens';

const DEFAULT_URL: string = (Constants.expoConfig?.extra?.apiUrl as string) ?? 'http://localhost:3000';
export const WEB_URL: string = (Constants.expoConfig?.extra?.webUrl as string) ?? '';

let memoryTokens: TokenPair | null | undefined;
type Listener = (tokens: TokenPair | null) => void;
const listeners = new Set<Listener>();

/**
 * Tokens live in the OS keychain/keystore (expo-secure-store), readable after first
 * unlock so the background sync task can use them.
 */
export const tokenStore: TokenStore & { load(): Promise<TokenPair | null>; subscribe(l: Listener): () => void } = {
  async load() {
    if (memoryTokens !== undefined) return memoryTokens;
    const raw = await SecureStore.getItemAsync(TOKENS_KEY);
    memoryTokens = raw ? (JSON.parse(raw) as TokenPair) : null;
    return memoryTokens;
  },
  async get() {
    return this.load();
  },
  async set(tokens) {
    memoryTokens = tokens;
    if (tokens) await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(tokens), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
    else await SecureStore.deleteItemAsync(TOKENS_KEY);
    listeners.forEach((l) => l(tokens));
  },
  subscribe(l) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

let sessionExpiredHandler: (() => void) | undefined;
export const onSessionExpired = (fn: () => void) => (sessionExpiredHandler = fn);

function make(baseUrl: string): ApiClient {
  return createApiClient({
    baseUrl,
    tokenStore,
    getLanguage: () => (['ar', 'fr', 'en'].includes(i18n.language) ? i18n.language : 'fr') as 'ar' | 'fr' | 'en',
    onSessionExpired: () => sessionExpiredHandler?.(),
  });
}

let currentUrl = DEFAULT_URL;
/** Live binding: always import `api` and use it at call time (it is replaced when the server URL changes). */
export let api: ApiClient = make(currentUrl);

export const getApiUrl = () => currentUrl;

export async function loadApiUrl() {
  const saved = await AsyncStorage.getItem(API_URL_KEY);
  if (saved && saved !== currentUrl) setApiUrl(saved, false);
}

export function setApiUrl(url: string, persist = true) {
  currentUrl = url.trim().replace(/\/$/, '');
  api = make(currentUrl);
  if (persist) void AsyncStorage.setItem(API_URL_KEY, currentUrl);
}

/** True for transport failures (no network, DNS, timeout) — these are queued, not shown as errors. */
export function isNetworkError(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const err = e as { name?: string; message?: string; statusCode?: number };
  if (typeof err.statusCode === 'number') return err.statusCode >= 502 && err.statusCode <= 504;
  return err.name === 'TypeError' || /network request failed|failed to fetch|timeout/i.test(err.message ?? '');
}
