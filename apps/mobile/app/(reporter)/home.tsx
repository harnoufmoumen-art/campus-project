import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { TicketCard } from '@/components/tickets';
import { Card, DirIcon, Empty, Loading, Row, Section, Text, isolate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDrafts } from '@/lib/drafts';
import { useFormat } from '@/lib/format';
import { useBuildings, useCampuses, useCategories, useFloors, useRooms } from '@/lib/locations';
import { useOutbox } from '@/lib/outbox/provider';
import { useTheme } from '@/lib/theme';

/**
 * Reporter home. The big button is tap 1 → QR scanner (tap 2 = shutter on the capture
 * screen after the scan auto-advances): a report starts in ≤ 3 taps.
 */
export default function Home() {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const { user, role } = useAuth();
  const isManager = role === 'MANAGER';
  const { resetReport } = useDrafts();
  const { items } = useOutbox();
  const mine = useQuery({ queryKey: ['tickets', 'mine', 'recent'], queryFn: () => api.tickets.mine({ pageSize: 5, sort: '-createdAt' }) });
  const toVerify = useQuery({ queryKey: ['tickets', 'mine', 'toVerify'], queryFn: () => api.tickets.mine({ status: ['RESOLVED'], pageSize: 20 }) });
  // Warm the offline cache for the report flow.
  useRooms();
  useFloors();
  useBuildings();
  useCampuses();
  useCategories();

  const queued = items.filter((i) => i.op.kind === 'createTicket');
  const start = () => {
    resetReport({ deleteFiles: true });
    router.push('/report/scan');
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 24 }}
      refreshControl={<RefreshControl refreshing={mine.isRefetching} onRefresh={() => void Promise.all([mine.refetch(), toVerify.refetch()])} />}
    >
      <Text size={22} weight="bold">
        {t('home.greeting', { name: isolate(user?.fullName.split(' ')[0]) })}
      </Text>

      {/* Primary action: huge, thumb-reachable */}
      <Pressable
        onPress={start}
        accessibilityRole="button"
        accessibilityLabel={t('home.reportButton')}
        accessibilityHint={t('home.reportHint')}
        style={({ pressed }) => ({
          minHeight: 160,
          borderRadius: 20,
          backgroundColor: colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          padding: 20,
          opacity: pressed ? 0.9 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        })}
      >
        <Ionicons name="qr-code-outline" size={52} color={colors.onPrimary} />
        <Text size={24} weight="bold" color={colors.onPrimary}>
          {t('home.reportButton')}
        </Text>
        <Text color={colors.onPrimary} style={{ opacity: 0.85 }}>
          {t('home.reportHint')}
        </Text>
      </Pressable>

      {/* Managers see this screen as their Report tab; the full reports list lives in the reporter tabs only. */}
      {!isManager && toVerify.data?.items.length ? (
        <Card onPress={() => router.push({ pathname: '/reports', params: { filter: 'toVerify' } })} style={{ borderColor: colors.success, backgroundColor: `${colors.success}14` }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row>
              <Ionicons name="checkmark-done-circle" size={26} color={colors.success} />
              <Text weight="bold" color={colors.success}>
                {t('home.toVerify', { count: f.num(toVerify.data.items.length) as unknown as number })}
              </Text>
            </Row>
            <DirIcon name="chevron-forward" color={colors.success} />
          </Row>
        </Card>
      ) : null}

      <Section
        title={t('home.recent')}
        right={isManager ? undefined : <Text color={colors.primary} onPress={() => router.push('/reports')}>{t('common.seeAll')}</Text>}
      >
        {queued.map((q) =>
          q.op.kind === 'createTicket' ? (
            <Card key={q.id} style={{ borderStyle: 'dashed' }}>
              <Row>
                <Ionicons name="cloud-upload-outline" size={20} color={colors.warning} />
                <View style={{ flex: 1 }}>
                  <Text weight="bold" auto numberOfLines={1}>
                    {q.op.body.title}
                  </Text>
                  <Text size={13} color={colors.warning}>
                    {q.status === 'failed' ? q.lastError : t('tickets.pendingSync')}
                  </Text>
                </View>
              </Row>
            </Card>
          ) : null,
        )}
        {mine.isLoading ? (
          <Loading />
        ) : !mine.data?.items.length && !queued.length ? (
          <Empty text={t('home.noRecent')} />
        ) : (
          mine.data?.items.map((tk) => <TicketCard key={tk.id} ticket={tk} onPress={() => router.push({ pathname: '/ticket/[id]', params: { id: tk.id } })} />)
        )}
      </Section>
    </ScrollView>
  );
}
