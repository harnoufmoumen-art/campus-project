import { useEffect, useRef, useState } from 'react';
import { I18nManager, Image, Modal, PanResponder, Pressable, ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { Audio, ResizeMode, Video } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { MediaType, TicketMediaDto } from '@campus/api-client';
import { useFormat } from '@/lib/format';
import type { LocalMedia } from '@/lib/outbox/types';
import { RADIUS, TOUCH, useTheme } from '@/lib/theme';
import { IconButton, Row, Text } from './ui';

/** Unified shape for remote (API) and local (outbox) media. */
export interface ViewableMedia {
  id: string;
  uri: string;
  thumb?: string | null;
  type: MediaType;
  takenAt?: string | null;
  lat?: number | null;
  lng?: number | null;
}
export const fromRemote = (m: TicketMediaDto): ViewableMedia => ({ id: m.id, uri: m.url, thumb: m.thumbnailUrl, type: m.type, takenAt: m.takenAt, lat: m.lat, lng: m.lng });
export const fromLocal = (m: LocalMedia, i: number): ViewableMedia => ({ id: `${i}-${m.localUri}`, uri: m.localUri, type: m.type, takenAt: m.takenAt, lat: m.lat, lng: m.lng });

function Thumb({ m, size, onPress }: { m: ViewableMedia; size: number; onPress: () => void }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable onPress={onPress} accessibilityRole="imagebutton" accessibilityLabel={t(m.type === 'VIDEO' ? 'report.video' : m.type === 'AUDIO' ? 'report.voiceNote' : 'report.photo')}>
      <View style={{ width: size, height: size, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
        {m.type === 'IMAGE' || m.thumb ? <Image source={{ uri: m.thumb ?? m.uri }} style={{ width: size, height: size }} /> : null}
        {m.type === 'VIDEO' ? <Ionicons name="play-circle" size={36} color="#fff" style={{ position: 'absolute' }} /> : null}
        {m.type === 'AUDIO' ? <Ionicons name="mic" size={30} color={colors.primary} /> : null}
      </View>
    </Pressable>
  );
}

/** Horizontal strip of thumbnails with a full-screen viewer. Optional remove buttons for drafts. */
export function MediaStrip({ items, size = 84, onRemove }: { items: ViewableMedia[]; size?: number; onRemove?: (index: number) => void }) {
  const [open, setOpen] = useState<ViewableMedia | null>(null);
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {items.map((m, i) => (
          <View key={m.id}>
            <Thumb m={m} size={size} onPress={() => setOpen(m)} />
            {onRemove ? (
              <Pressable
                onPress={() => onRemove(i)}
                accessibilityLabel={t('report.removeMedia')}
                hitSlop={10}
                style={{ position: 'absolute', top: -6, end: -6, backgroundColor: colors.danger, borderRadius: 14, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="close" size={18} color="#fff" />
              </Pressable>
            ) : null}
          </View>
        ))}
      </ScrollView>
      <MediaViewer media={open} onClose={() => setOpen(null)} />
    </>
  );
}

function AudioPlayer({ uri }: { uri: string }) {
  const sound = useRef<Audio.Sound | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => void sound.current?.unloadAsync(), []);
  const toggle = async () => {
    if (!sound.current) {
      const { sound: s } = await Audio.Sound.createAsync({ uri });
      s.setOnPlaybackStatusUpdate((st) => {
        if (st.isLoaded && st.didJustFinish) setPlaying(false);
      });
      sound.current = s;
    }
    if (playing) await sound.current.pauseAsync();
    else await sound.current.playAsync();
    setPlaying(!playing);
  };
  return <IconButton icon={playing ? 'pause-circle' : 'play-circle'} label="audio" onPress={() => void toggle()} size={72} color="#fff" />;
}

/** Full-screen viewer. Shows the capture stamp (time + GPS). Media itself is never mirrored. */
export function MediaViewer({ media, onClose }: { media: ViewableMedia | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <Modal visible={!!media} animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' }}>
        {media?.type === 'IMAGE' ? <Image source={{ uri: media.uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /> : null}
        {media?.type === 'VIDEO' ? (
          <Video source={{ uri: media.uri }} style={{ width: '100%', height: '80%' }} useNativeControls shouldPlay resizeMode={ResizeMode.CONTAIN} />
        ) : null}
        {media?.type === 'AUDIO' ? <AudioPlayer uri={media.uri} /> : null}
        <View style={{ position: 'absolute', top: 48, end: 12 }}>
          <IconButton icon="close" label={t('common.close')} onPress={onClose} color="#fff" size={32} />
        </View>
        {media?.takenAt ? (
          <View style={{ position: 'absolute', bottom: 32, start: 16, end: 16, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 8, padding: 10 }}>
            <Row>
              <Ionicons name="time-outline" size={16} color="#fff" />
              <Text size={13} color="#fff">
                {f.dateTime(media.takenAt)}
              </Text>
            </Row>
            {media.lat != null && media.lng != null ? (
              <Row>
                <Ionicons name="location-outline" size={16} color="#fff" />
                <Text size={13} color="#fff">
                  {f.digits(`${media.lat.toFixed(5)}, ${media.lng.toFixed(5)}`)}
                </Text>
              </Row>
            ) : null}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/**
 * Before/After swipe comparison. "Before" sits on the inline-start side (left in LTR,
 * RIGHT in Arabic) and "After" on the end side; dragging the divider reveals more of one.
 * Images are anchored to the frame so they never shift or mirror.
 */
export function BeforeAfterSlider({ before, after, height = 320 }: { before: string; after: string; height?: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [pos, setPos] = useState(0.5); // fraction of width covered by "Before", measured from the start edge
  const start = useRef(0.5);
  const posRef = useRef(0.5);
  const widthRef = useRef(0);
  const rtl = I18nManager.isRTL;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        start.current = posRef.current;
      },
      onPanResponderMove: (_e, g) => {
        if (!widthRef.current) return;
        // dx is physical; in RTL moving left grows the start-side area.
        const delta = (rtl ? -g.dx : g.dx) / widthRef.current;
        const next = Math.min(1, Math.max(0, start.current + delta));
        posRef.current = next;
        setPos(next);
      },
    }),
  ).current;

  const onLayout = (e: LayoutChangeEvent) => {
    widthRef.current = e.nativeEvent.layout.width;
    setWidth(e.nativeEvent.layout.width);
  };

  const afterWidth = width * (1 - pos);
  return (
    <View>
      <View onLayout={onLayout} style={{ height, borderRadius: RADIUS, overflow: 'hidden', backgroundColor: '#000' }} {...pan.panHandlers} accessibilityHint={t('verify.swipeHint')}>
        {/* Before: full frame */}
        <Image source={{ uri: before }} style={{ position: 'absolute', top: 0, bottom: 0, start: 0, width }} resizeMode="cover" />
        {/* After: clipped panel on the end side; inner image pinned to the frame's end edge */}
        <View style={{ position: 'absolute', top: 0, bottom: 0, end: 0, width: afterWidth, overflow: 'hidden' }}>
          <Image source={{ uri: after }} style={{ position: 'absolute', top: 0, bottom: 0, end: 0, width }} resizeMode="cover" />
        </View>
        {/* Divider + handle */}
        <View style={{ position: 'absolute', top: 0, bottom: 0, start: width * pos - 1.5, width: 3, backgroundColor: '#fff' }} />
        <View
          style={{
            position: 'absolute',
            top: height / 2 - TOUCH / 2,
            start: width * pos - TOUCH / 2,
            width: TOUCH,
            height: TOUCH,
            borderRadius: TOUCH / 2,
            backgroundColor: '#fff',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="swap-horizontal" size={24} color={colors.primary} />
        </View>
        <View style={{ position: 'absolute', top: 10, start: 10, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text color="#fff" weight="bold" size={13}>
            {t('tickets.before')}
          </Text>
        </View>
        <View style={{ position: 'absolute', top: 10, end: 10, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text color="#fff" weight="bold" size={13}>
            {t('tickets.after')}
          </Text>
        </View>
      </View>
      <Text size={13} muted style={{ marginTop: 6, textAlign: 'center' }}>
        {t('verify.swipeHint')}
      </Text>
    </View>
  );
}
