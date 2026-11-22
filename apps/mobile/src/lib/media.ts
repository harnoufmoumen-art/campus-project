import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Location from 'expo-location';
import type { MediaKind, MediaType } from '@campus/api-client';
import type { LocalMedia } from './outbox/types';

const DIR = `${FileSystem.documentDirectory}outbox/`;
export const MAX_PHOTOS = 5;
export const MAX_VIDEO_SECONDS = 60;

async function ensureDir() {
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
}

/** Best-effort GPS fix for stamping media (never blocks capture for long). */
export async function currentPosition(): Promise<{ lat: number; lng: number } | undefined> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    const granted = perm.granted || (perm.canAskAgain && (await Location.requestForegroundPermissionsAsync()).granted);
    if (!granted) return undefined;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 120_000 });
    const pos =
      last ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((r) => setTimeout(() => r(null), 4000)),
      ]));
    return pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : undefined;
  } catch {
    return undefined;
  }
}

/** Downscale + recompress photos (long edge 1600 px, JPEG 0.7) — typically 300–600 KB. */
async function compressImage(uri: string): Promise<string> {
  const r = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1600 } }], {
    compress: 0.7,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return r.uri;
}

/** H.264 re-encode via react-native-compressor (native module; requires a dev/EAS build, not Expo Go). */
async function compressVideo(uri: string): Promise<string> {
  try {
    const { Video } = await import('react-native-compressor');
    return await Video.compress(uri, { compressionMethod: 'auto', maxSize: 1280 });
  } catch (e) {
    console.warn('[media] video compression unavailable, uploading original', e);
    return uri;
  }
}

/**
 * Turn a fresh capture into a durable LocalMedia: compress, move into the app's
 * documents folder (cache can be purged by the OS), and stamp time + GPS.
 */
export async function prepareMedia(
  uri: string,
  type: MediaType,
  kind: MediaKind,
  extra: { durationMs?: number; position?: { lat: number; lng: number } } = {},
): Promise<LocalMedia> {
  await ensureDir();
  const takenAt = new Date().toISOString();
  const position = extra.position ?? (await currentPosition());
  let processed = uri;
  let mime = 'image/jpeg';
  let ext = 'jpg';
  if (type === 'IMAGE') processed = await compressImage(uri);
  else if (type === 'VIDEO') {
    processed = await compressVideo(uri);
    mime = 'video/mp4';
    ext = 'mp4';
  } else {
    mime = 'audio/mp4';
    ext = 'm4a';
  }
  const dest = `${DIR}${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  await FileSystem.copyAsync({ from: processed, to: dest });
  const info = await FileSystem.getInfoAsync(dest);
  return {
    localUri: dest,
    type,
    mime,
    kind,
    sizeBytes: info.exists ? info.size : undefined,
    takenAt,
    lat: position?.lat,
    lng: position?.lng,
    durationMs: extra.durationMs,
  };
}

export async function deleteLocalMedia(items: LocalMedia[]) {
  await Promise.all(items.map((m) => FileSystem.deleteAsync(m.localUri, { idempotent: true }).catch(() => undefined)));
}
