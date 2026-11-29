import type { ConfigContext, ExpoConfig } from 'expo/config';

const VARIANT = process.env.APP_VARIANT ?? 'development';
/** Expo project (eas init). Not a secret; can be overridden with EAS_PROJECT_ID. */
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID || 'b35905d7-59e2-4663-9960-6d51e24d087f';
const suffix = VARIANT === 'production' ? '' : `.${VARIANT}`;
const nameSuffix = VARIANT === 'production' ? '' : VARIANT === 'preview' ? ' (Preview)' : ' (Dev)';

/**
 * Native app config. Bundle ids differ per variant so dev / preview / production
 * builds can be installed side by side.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  owner: 'moumen-harnouf',
  name: `Campus Fix${nameSuffix}`,
  slug: 'campus-maintenance',
  scheme: 'campusfix',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  splash: { image: './assets/splash.png', resizeMode: 'contain', backgroundColor: '#11399A' },
  // Localized iOS permission strings / app name (ar, fr, en)
  locales: { ar: './locales/ar.json', fr: './locales/fr.json', en: './locales/en.json' },
  ios: {
    bundleIdentifier: `edu.campus.maintenance${suffix}`,
    supportsTablet: true,
    infoPlist: {
      CFBundleAllowMixedLocalizations: true,
      CFBundleLocalizations: ['ar', 'fr', 'en'],
      UIBackgroundModes: ['fetch', 'remote-notification'],
      LSApplicationQueriesSchemes: ['maps', 'comgooglemaps'],
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: `edu.campus.maintenance${suffix.replace(/\W/g, '')}`,
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#11399A' },
    permissions: [
      'android.permission.CAMERA',
      'android.permission.RECORD_AUDIO',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.POST_NOTIFICATIONS',
    ],
    config: { googleMaps: { apiKey: process.env.GOOGLE_MAPS_ANDROID_KEY ?? '' } },
    // Deep links from QR labels: https://<web>/r/<code> opens the report flow.
    intentFilters: process.env.EXPO_PUBLIC_WEB_URL
      ? [
          {
            action: 'VIEW',
            autoVerify: false,
            data: [{ scheme: 'https', host: new URL(process.env.EXPO_PUBLIC_WEB_URL).hostname, pathPrefix: '/r/' }],
            category: ['BROWSABLE', 'DEFAULT'],
          },
        ]
      : [],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-sqlite',
    'expo-localization',
    'expo-font',
    [
      'expo-camera',
      {
        cameraPermission: 'Campus Fix uses the camera to scan room QR codes and photograph problems.',
        microphonePermission: 'Campus Fix records sound with videos and voice notes.',
        recordAudioAndroid: true,
      },
    ],
    ['expo-av', { microphonePermission: 'Campus Fix records voice notes describing a problem.' }],
    ['expo-image-picker', { photosPermission: 'Campus Fix attaches photos and videos from your library to reports.' }],
    ['expo-location', { locationWhenInUsePermission: 'Campus Fix stamps photos with their location so technicians find the problem.' }],
    ['expo-notifications', { icon: './assets/notification-icon.png', color: '#11399A' }],
    ['expo-splash-screen', { image: './assets/splash.png', backgroundColor: '#11399A', imageWidth: 200 }],
    [
      'expo-build-properties',
      {
        android: {
          // R8 minification disabled: it stripped classes needed at startup (preview APK crashed on launch).
          enableProguardInReleaseBuilds: false,
          enableShrinkResourcesInReleaseBuilds: false,
          // Dev/preview talk to a local API over plain http://; production must use HTTPS.
          usesCleartextTraffic: VARIANT !== 'production',
        },
      },
    ],
    // Directly-installed test APKs: ARM only (no emulator x86 libs). 32-bit ARM is kept:
    // many phones run 32-bit Android and refuse an arm64-only APK ("App not installed").
    // Production AABs keep every ABI because Google Play serves each phone only its own.
    ...(VARIANT === 'preview' ? [['./plugins/with-android-abis', { abis: ['armeabi-v7a', 'arm64-v8a'] }] as [string, object]] : []),
  ],
  experiments: { typedRoutes: true, tsconfigPaths: true },
  updates: { url: `https://u.expo.dev/${EAS_PROJECT_ID}` },
  runtimeVersion: { policy: 'appVersion' },
  extra: {
    // Lets React Native honour I18nManager.forceRTL on both platforms.
    supportsRTL: true,
    variant: VARIANT,
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000',
    webUrl: process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:3001',
    eas: { projectId: EAS_PROJECT_ID },
  },
});
