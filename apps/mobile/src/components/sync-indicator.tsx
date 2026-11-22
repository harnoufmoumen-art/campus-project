import { ActivityIndicator, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useFormat } from '@/lib/format';
import { useOutbox } from '@/lib/outbox/provider';
import { useTheme } from '@/lib/theme';
import { Text } from './ui';

/**
 * Header pill showing the offline queue: offline / sending / N waiting / N failed.
 * Hidden when online with nothing queued. Tap → Profile › Pending uploads.
 */
export function SyncIndicator() {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const { online, pending, failed, syncing } = useOutbox();
  if (online && !pending && !failed) return null;

  let label: string;
  let color = colors.warning;
  let icon: keyof typeof Ionicons.glyphMap = 'cloud-upload-outline';
  if (failed) {
    label = t('sync.failed', { count: f.num(failed) as unknown as number });
    color = colors.danger;
    icon = 'alert-circle-outline';
  } else if (!online) {
    label = t('sync.offline', { count: f.num(pending) as unknown as number });
    icon = 'cloud-offline-outline';
  } else if (syncing) label = t('sync.syncing');
  else label = t('sync.pending', { count: f.num(pending) as unknown as number });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      onPress={() => router.push('/outbox')}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, minHeight: 32, borderRadius: 16, backgroundColor: `${color}22`, marginEnd: 8 }}
    >
      {syncing && online ? <ActivityIndicator size="small" color={color} /> : <Ionicons name={icon} size={16} color={color} />}
      <View>
        <Text size={12} weight="bold" color={color}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
