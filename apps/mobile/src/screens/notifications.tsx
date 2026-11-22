import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, Empty, ErrorView, Loading, Row, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { openFromNotification } from '@/lib/notifications';
import { TOUCH, useTheme } from '@/lib/theme';

/** In-app notification inbox (read / unread), shared by both roles. */
export function NotificationsScreen() {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const { role } = useAuth();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['notifications', 'list'], queryFn: () => api.notifications.list({ pageSize: 50 }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const read = useMutation({ mutationFn: (id: string) => api.notifications.read(id), onSettled: refresh });
  const readAll = useMutation({ mutationFn: () => api.notifications.readAll(), onSettled: refresh });

  if (list.isLoading) return <Loading />;
  if (list.isError && !list.data) return <ErrorView error={list.error} onRetry={() => list.refetch()} />;
  const items = list.data?.items ?? [];

  return (
    <FlatList
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      data={items}
      keyExtractor={(n) => n.id}
      refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} />}
      ListHeaderComponent={
        items.some((n) => !n.readAt) ? (
          <Row style={{ justifyContent: 'flex-end' }}>
            <Button title={t('notifications.markAllRead')} variant="ghost" onPress={() => readAll.mutate()} />
          </Row>
        ) : null
      }
      ListEmptyComponent={<Empty text={t('notifications.empty')} icon="notifications-off-outline" />}
      renderItem={({ item: n }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (!n.readAt) read.mutate(n.id);
            openFromNotification({ ticketId: n.ticketId }, role);
          }}
          style={({ pressed }) => ({
            minHeight: TOUCH + 16,
            padding: 14,
            borderRadius: 12,
            backgroundColor: n.readAt ? colors.card : colors.primarySoft,
            borderWidth: 1,
            borderColor: colors.border,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Row style={{ alignItems: 'flex-start' }} gap={12}>
            <Ionicons name={n.readAt ? 'notifications-outline' : 'notifications'} size={22} color={n.readAt ? colors.muted : colors.primary} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text weight={n.readAt ? 'regular' : 'bold'} auto>
                {n.title}
              </Text>
              <Text size={14} muted auto>
                {n.body}
              </Text>
              <Text size={12} muted>
                {f.dateTime(n.createdAt)}
              </Text>
            </View>
            {!n.readAt ? <View accessibilityLabel="unread" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary, marginTop: 6 }} /> : null}
          </Row>
        </Pressable>
      )}
    />
  );
}
