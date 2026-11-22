import { FlatList, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Button, Card, Empty, Row, Text } from '@/components/ui';
import { useFormat } from '@/lib/format';
import { useOutbox } from '@/lib/outbox/provider';
import { useTheme } from '@/lib/theme';

/** Queue inspector: what's waiting, what failed (with the API's message), retry or discard. */
export function OutboxScreen() {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const { items, online, syncing, syncNow, retry, discard } = useOutbox();
  return (
    <FlatList
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      data={items}
      keyExtractor={(i) => i.id}
      ListHeaderComponent={
        <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <Row>
            <Ionicons name={online ? 'cloud-done-outline' : 'cloud-offline-outline'} size={20} color={online ? colors.success : colors.warning} />
            <Text muted>{online ? (syncing ? t('sync.syncing') : t('sync.idle')) : t('common.offline')}</Text>
          </Row>
          <Button title={t('profile.syncNow')} variant="secondary" onPress={syncNow} disabled={!online || !items.length} />
        </Row>
      }
      ListEmptyComponent={<Empty text={t('sync.idle')} icon="cloud-done-outline" />}
      renderItem={({ item }) => {
        const media = 'media' in item.op ? item.op.media : [];
        const uploaded = media.filter((m) => m.key).length;
        return (
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text weight="bold">{t(`sync.kind.${item.op.kind}`)}</Text>
              <Text size={13} muted>
                {f.dateTime(new Date(item.createdAt))}
              </Text>
            </Row>
            {media.length ? (
              <Text size={13} muted>
                {f.num(uploaded)} / {f.num(media.length)} ⬆
              </Text>
            ) : null}
            {item.status === 'failed' || item.lastError ? (
              <Text size={13} color={item.status === 'failed' ? colors.danger : colors.warning} auto>
                {item.lastError}
              </Text>
            ) : null}
            {item.status === 'failed' ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <Button title={t('common.retry')} variant="secondary" onPress={() => void retry(item.id)} style={{ flex: 1 }} />
                <Button title={t('profile.discard')} variant="ghost" onPress={() => void discard(item)} style={{ flex: 1 }} />
              </View>
            ) : null}
          </Card>
        );
      }}
    />
  );
}
