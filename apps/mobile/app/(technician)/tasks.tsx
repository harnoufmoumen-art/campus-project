import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { TicketCard } from '@/components/tickets';
import { Chip, Empty, ErrorView, Loading } from '@/components/ui';
import { api } from '@/lib/api';
import { useOutbox } from '@/lib/outbox/provider';
import { sortTasks, TASK_FILTER_STATUSES, type TaskFilter } from '@/lib/tickets';
import { useTheme } from '@/lib/theme';

/** My Tasks: sorted by severity, then SLA deadline; pull to refresh; status filters. */
export default function Tasks() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { items } = useOutbox();
  const [filter, setFilter] = useState<TaskFilter>('all');
  const list = useQuery({ queryKey: ['tickets', 'assigned'], queryFn: () => api.tickets.assigned({ pageSize: 200 }) });
  const pendingIds = new Set(items.map((i) => ('ticketId' in i.op ? i.op.ticketId : null)).filter(Boolean));

  const tasks = useMemo(() => {
    const statuses = TASK_FILTER_STATUSES[filter];
    const all = (list.data?.items ?? []).filter((x) => x.status !== 'RESOLVED');
    return sortTasks(statuses ? all.filter((x) => statuses.includes(x.status)) : all);
  }, [list.data, filter]);

  if (list.isLoading) return <Loading />;
  if (list.isError && !list.data) return <ErrorView error={list.error} onRetry={() => list.refetch()} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: 8, gap: 8 }} style={{ flexGrow: 0 }}>
        {(['all', 'toAccept', 'active', 'onHold'] as const).map((k) => (
          <Chip key={k} label={t(`tasks.filter${k.charAt(0).toUpperCase()}${k.slice(1)}`)} selected={filter === k} onPress={() => setFilter(k)} />
        ))}
      </ScrollView>
      <FlatList
        contentContainerStyle={{ padding: 16, paddingTop: 8, gap: 10 }}
        data={tasks}
        keyExtractor={(i) => i.id}
        refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} />}
        ListEmptyComponent={<Empty text={t('tasks.empty')} icon="checkmark-done-outline" />}
        renderItem={({ item }) => (
          <TicketCard ticket={item} pendingSync={pendingIds.has(item.id)} onPress={() => router.push({ pathname: '/task/[id]', params: { id: item.id } })} />
        )}
      />
    </View>
  );
}
