import Constants from 'expo-constants';
import { Alert } from 'react-native';

/**
 * Test builds: a fatal JavaScript error normally closes the app with no explanation.
 * Show it on screen instead so testers can send a screenshot of the exact cause.
 * Imported first in app/_layout.tsx so it covers errors thrown while other modules load.
 */
type Handler = (error: unknown, isFatal?: boolean) => void;
const EU = (globalThis as unknown as { ErrorUtils?: { getGlobalHandler(): Handler; setGlobalHandler(h: Handler): void } }).ErrorUtils;

if (EU && Constants.expoConfig?.extra?.variant !== 'production') {
  const previous = EU.getGlobalHandler();
  let shown = false;
  EU.setGlobalHandler((error, isFatal) => {
    if (!isFatal || __DEV__) return previous(error, isFatal);
    if (shown) return;
    shown = true;
    const e = error as { name?: string; message?: string; stack?: string } | undefined;
    const stack = (e?.stack ?? '').split('\n').slice(0, 6).join('\n');
    Alert.alert('Campus Fix: startup error', `${e?.name ?? 'Error'}: ${e?.message ?? String(error)}\n\n${stack}\n\nPlease send a screenshot of this message.`);
  });
}
