import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { TicketCard } from '@/components/tickets';
import { Chip, Empty, ErrorView, Loading, Row } from '@/components/ui';
import { api } from '@/lib/api';
import { REPORT_FILTER_STATUSES, type ReportFilter } from '@/lib/tickets';
import { useTheme } from '@/lib/theme';

/** My Reports: status filter chips, pull to refresh, tap → detail with live timeline. */
export default function Reports() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ filter?: ReportFilter }>();
  const [filter, setFilter] = useState<ReportFilter>(params.filter ?? 'open');
  useEffect(() => {
    if (params.filter) setFilter(params.filter);
  }, [params.filter]);
  const list = useQuery({
    queryKey: ['tickets', 'mine', filter],
    queryFn: () => api.tickets.mine({ status: REPORT_FILTER_STATUSES[filter], pageSize: 100, sort: '-updatedAt' }),
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Row style={{ padding: 16, paddingBottom: 8, flexWrap: 'wrap' }}>
        {(['open', 'toVerify', 'done'] as const).map((k) => (
          <Chip key={k} label={t(`tickets.filter${k.charAt(0).toUpperCase()}${k.slice(1)}`)} selected={filter === k} onPress={() => setFilter(k)} />
        ))}
      </Row>
      {list.isLoading ? (
        <Loading />
      ) : list.isError && !list.data ? (
        <ErrorView error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <FlatList
          contentContainerStyle={{ padding: 16, paddingTop: 8, gap: 10 }}
          data={list.data?.items ?? []}
          keyExtractor={(i) => i.id}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} />}
          ListEmptyComponent={<Empty text={t('tickets.empty')} />}
          renderItem={({ item }) => (
            <TicketCard
              ticket={item}
              onPress={() =>
                item.status === 'RESOLVED'
                  ? router.push({ pathname: '/verify/[id]', params: { id: item.id } })
                  : router.push({ pathname: '/ticket/[id]', params: { id: item.id } })
              }
            />
          )}
        />
      )}
    </View>
  );
}
