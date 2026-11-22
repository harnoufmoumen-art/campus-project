import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MediaKind } from '@campus/api-client';
import { useFormat } from '@/lib/format';
import { currentPosition, MAX_PHOTOS, MAX_VIDEO_SECONDS, prepareMedia } from '@/lib/media';
import type { LocalMedia } from '@/lib/outbox/types';
import { TOUCH, useTheme } from '@/lib/theme';
import { fromLocal, MediaStrip } from './media';
import { Button, Text } from './ui';

export function PermissionGate({ onRequest, canAskAgain }: { onRequest: () => void; canAskAgain: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', padding: 24, gap: 16 }}>
      <Ionicons name="camera-outline" size={56} color="#fff" style={{ alignSelf: 'center' }} />
      <Text color="#fff" weight="bold" size={20} style={{ textAlign: 'center' }}>
        {t('report.permissionTitle')}
      </Text>
      <Text color="#ddd" style={{ textAlign: 'center' }}>
        {t('report.permissionBody')}
      </Text>
      <Button title={canAskAgain ? t('report.grant') : t('report.openSettings')} large onPress={canAskAgain ? onRequest : () => void Linking.openSettings()} />
    </View>
  );
}

/** Round, high-contrast camera control (≥ 56 dp) for one-handed use. */
function CamButton({ icon, label, onPress, active, size = 56 }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; active?: boolean; size?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: active ? '#DC2626' : 'rgba(255,255,255,0.18)',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icon} size={size * 0.5} color="#fff" />
    </Pressable>
  );
}

/**
 * Full-screen capture for BEFORE (reporter) or AFTER (technician) media:
 * up to 5 photos, one video ≤ 60 s, optional voice note, or pick from the gallery.
 * Every item is compressed and stamped with time + GPS before it's added.
 */
export function CaptureScreen({
  kind,
  media,
  onChange,
  onDone,
  doneLabel,
  allowVoice = true,
}: {
  kind: MediaKind;
  media: LocalMedia[];
  onChange: (m: LocalMedia[]) => void;
  onDone: () => void;
  doneLabel: string;
  allowVoice?: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const cam = useRef<CameraView>(null);
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const [mode, setMode] = useState<'picture' | 'video'>('picture');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState<Audio.Recording | null>(null);
  const position = useRef<{ lat: number; lng: number } | undefined>();

  // Get a GPS fix once up front so each capture is stamped instantly.
  useEffect(() => {
    void currentPosition().then((p) => (position.current = p));
  }, []);
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  const photos = media.filter((m) => m.type === 'IMAGE').length;
  const hasVideo = media.some((m) => m.type === 'VIDEO');
  const visual = media.filter((m) => m.type !== 'AUDIO').length;
  const add = async (uri: string, type: LocalMedia['type'], durationMs?: number) => {
    setBusy(true);
    try {
      const m = await prepareMedia(uri, type, kind, { durationMs, position: position.current });
      onChange([...media, m]);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      setBusy(false);
    }
  };

  const shoot = async () => {
    if (!cam.current || busy) return;
    if (mode === 'picture') {
      if (photos >= MAX_PHOTOS) return;
      const p = await cam.current.takePictureAsync({ quality: 0.8, exif: false });
      if (p?.uri) await add(p.uri, 'IMAGE');
      return;
    }
    if (recording) {
      cam.current.stopRecording();
      return;
    }
    if (hasVideo) return;
    if (!micPerm?.granted) await requestMic();
    setSeconds(0);
    setRecording(true);
    const started = Date.now();
    try {
      const v = await cam.current.recordAsync({ maxDuration: MAX_VIDEO_SECONDS });
      if (v?.uri) await add(v.uri, 'VIDEO', Date.now() - started);
    } finally {
      setRecording(false);
    }
  };

  const pickFromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: hasVideo ? ['images'] : ['images', 'videos'],
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, MAX_PHOTOS - photos),
      videoMaxDuration: MAX_VIDEO_SECONDS,
      quality: 0.8,
    });
    if (res.canceled) return;
    let next = [...media];
    setBusy(true);
    try {
      for (const a of res.assets) {
        const isVideo = a.type === 'video';
        if (isVideo && (next.some((m) => m.type === 'VIDEO') || (a.duration ?? 0) > MAX_VIDEO_SECONDS * 1000 + 500)) continue;
        if (!isVideo && next.filter((m) => m.type === 'IMAGE').length >= MAX_PHOTOS) continue;
        next = [...next, await prepareMedia(a.uri, isVideo ? 'VIDEO' : 'IMAGE', kind, { durationMs: a.duration ?? undefined, position: position.current })];
      }
      onChange(next);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = async () => {
    if (voice) {
      await voice.stopAndUnloadAsync();
      const uri = voice.getURI();
      const status = await voice.getStatusAsync();
      setVoice(null);
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
      if (uri) await add(uri, 'AUDIO', status.durationMillis);
      return;
    }
    const perm = await Audio.requestPermissionsAsync();
    if (!perm.granted) return;
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
    const { recording: r } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
    setVoice(r);
  };

  if (!camPerm) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!camPerm.granted) return <PermissionGate onRequest={() => void requestCam()} canAskAgain={camPerm.canAskAgain} />;

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView ref={cam} style={{ flex: 1 }} facing="back" mode={mode} videoQuality="720p" />

      {/* Top: title + counters */}
      <View style={{ position: 'absolute', top: insets.top + 8, start: 16, end: 16, gap: 4 }}>
        <Text color="#fff" weight="bold" size={18}>
          {recording ? t('report.recording', { seconds: f.num(MAX_VIDEO_SECONDS - seconds) }) : t('report.captureTitle')}
        </Text>
        <Text color="#ddd" size={13}>
          {t('report.maxPhotos', { max: f.num(MAX_PHOTOS) })} · {t('report.maxVideo')}
        </Text>
      </View>

      {/* Bottom controls */}
      <View style={{ position: 'absolute', bottom: 0, start: 0, end: 0, paddingBottom: insets.bottom + 12, paddingTop: 12, backgroundColor: 'rgba(0,0,0,0.55)', gap: 12 }}>
        {media.length ? (
          <View style={{ paddingHorizontal: 16 }}>
            <MediaStrip items={media.map(fromLocal)} size={64} onRemove={(i) => onChange(media.filter((_, j) => j !== i))} />
          </View>
        ) : null}

        {/* Mode switch */}
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
          {(['picture', 'video'] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => !recording && setMode(m)}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === m }}
              style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', backgroundColor: mode === m ? '#fff' : 'transparent' }}
            >
              <Text weight="bold" color={mode === m ? '#000' : '#fff'}>
                {t(m === 'picture' ? 'report.photo' : 'report.video')}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' }}>
          <CamButton icon="images-outline" label={t('report.gallery')} onPress={() => void pickFromGallery()} />
          {/* Shutter */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={mode === 'picture' ? t('report.photo') : t('report.video')}
            onPress={() => void shoot()}
            disabled={busy || (mode === 'picture' && photos >= MAX_PHOTOS) || (mode === 'video' && hasVideo && !recording)}
            style={({ pressed }) => ({
              width: 84,
              height: 84,
              borderRadius: 42,
              borderWidth: 5,
              borderColor: '#fff',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <View style={{ width: recording ? 32 : 64, height: recording ? 32 : 64, borderRadius: recording ? 6 : 32, backgroundColor: mode === 'video' ? '#DC2626' : '#fff' }} />
            )}
          </Pressable>
          {allowVoice ? (
            <CamButton icon={voice ? 'stop' : 'mic-outline'} label={voice ? t('report.stopVoice') : t('report.recordVoice')} onPress={() => void toggleVoice()} active={!!voice} />
          ) : (
            <View style={{ width: 56 }} />
          )}
        </View>

        <View style={{ paddingHorizontal: 16 }}>
          <Button title={visual ? doneLabel : t('report.mediaRequired')} disabled={!visual || recording || busy} onPress={onDone} large icon="checkmark-circle" />
        </View>
      </View>
      {voice ? (
        <View style={{ position: 'absolute', top: '45%', alignSelf: 'center', backgroundColor: colors.danger, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 8, minHeight: TOUCH, justifyContent: 'center' }}>
          <Text color="#fff" weight="bold">
            ● {t('report.voiceNote')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
