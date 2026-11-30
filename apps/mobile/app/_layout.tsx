// Test builds: show fatal JS errors on screen instead of closing (must be the first import).
import '@/lib/crash-guard';
// Polyfills first: RN's URL/URLSearchParams are incomplete (used by the shared API client).
import 'react-native-url-polyfill/auto';
import 'react-native-gesture-handler';
import '@/lib/outbox/sync'; // defines the background sync task at module scope

import { useEffect, useRef, useState } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from '@react-navigation/native';
import { IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_700Bold, useFonts } from '@expo-google-fonts/ibm-plex-sans-arabic';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { defaultShouldDehydrateQuery, QueryClient, type Query } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useTranslation } from 'react-i18next';
import { ApiRequestError } from '@campus/api-client';
import { loadApiUrl } from '@/lib/api';
import { AuthProvider, useAuth } from '@/lib/auth';
import { DraftsProvider } from '@/lib/drafts';
import { initLanguage } from '@/lib/i18n';
import { listenForNotificationTaps } from '@/lib/notifications';
import { OutboxProvider } from '@/lib/outbox/provider';
import { useRealtime } from '@/lib/realtime';
import { ThemeProvider, useTheme } from '@/lib/theme';

// A screen that throws while rendering shows an error page with "Retry" instead of closing the app.
export { ErrorBoundary } from 'expo-router';

void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 7 * 24 * 3600_000, // keep for the persisted cache (offline reading)
      retry: (n, e) => !(e instanceof ApiRequestError && e.statusCode < 500) && n < 2,
      networkMode: 'offlineFirst',
    },
    mutations: { networkMode: 'always' },
  },
});
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'cm.queryCache', throttleTime: 2000 });

/**
 * Never persist a signed-out user. Saves are throttled (2 s), so a reload right after sign-in
 * (RTL/LTR switch) could restore the stale `me = null` from before login, and with its 10-min
 * staleTime the app showed the login screen again. Without it, `me` is fetched from the token.
 */
const shouldDehydrateQuery = (q: Query) =>
  defaultShouldDehydrateQuery(q) && !(q.queryKey[0] === 'me' && q.state.data == null);

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ IBMPlexSansArabic_400Regular, IBMPlexSansArabic_500Medium, IBMPlexSansArabic_700Bold });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Language must be resolved before first render: it may force RTL and reload the app.
    void Promise.all([initLanguage(), loadApiUrl()]).finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (fontsLoaded && ready) void SplashScreen.hideAsync();
  }, [fontsLoaded, ready]);

  if (!fontsLoaded || !ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 7 * 24 * 3600_000, buster: 'v1', dehydrateOptions: { shouldDehydrateQuery } }}>
          <ThemeProvider>
            <AuthProvider>
              <OutboxProvider>
                <DraftsProvider>
                  <Shell />
                </DraftsProvider>
              </OutboxProvider>
            </AuthProvider>
          </ThemeProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Shell() {
  const { t } = useTranslation();
  const { colors, dark } = useTheme();
  const { role } = useAuth();
  const roleRef = useRef(role);
  roleRef.current = role;
  useRealtime();

  // Push-notification taps → ticket (reporter) or task (technician).
  useEffect(() => (role ? listenForNotificationTaps(() => roleRef.current) : undefined), [role]);

  const navTheme = {
    ...(dark ? DarkTheme : DefaultTheme),
    colors: { ...(dark ? DarkTheme : DefaultTheme).colors, primary: colors.primary, background: colors.background, card: colors.card, text: colors.text, border: colors.border },
  };

  return (
    <NavThemeProvider value={navTheme}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {/* Native stack: the back arrow and swipe-back gesture mirror automatically in RTL. */}
      <Stack screenOptions={{ headerTitleStyle: { fontWeight: '700' }, headerBackTitle: t('common.back') }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(reporter)" options={{ headerShown: false }} />
        <Stack.Screen name="(technician)" options={{ headerShown: false }} />
        <Stack.Screen name="report/scan" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="report/location" options={{ title: t('report.chooseLocation') }} />
        <Stack.Screen name="report/capture" options={{ headerShown: false }} />
        <Stack.Screen name="report/details" options={{ title: t('report.detailsTitle') }} />
        <Stack.Screen name="ticket/[id]" options={{ title: '' }} />
        <Stack.Screen name="verify/[id]" options={{ title: t('verify.title') }} />
        <Stack.Screen name="task/[id]" options={{ title: '' }} />
        <Stack.Screen name="task/resolve" options={{ title: t('tasks.resolveTitle') }} />
        <Stack.Screen name="task/capture" options={{ headerShown: false }} />
        <Stack.Screen name="outbox" options={{ title: t('profile.outbox') }} />
        <Stack.Screen name="r/[code]" options={{ headerShown: false }} />
      </Stack>
    </NavThemeProvider>
  );
}
