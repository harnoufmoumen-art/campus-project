import { RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CommentsSection, TicketHeader, TicketLocation, TicketMediaSections } from '@/components/ticket-sections';
import { Timeline } from '@/components/tickets';
import { Button, ErrorView, Loading, Row, Section, Text, isolate } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { useTheme } from '@/lib/theme';

/** Reporter ticket detail with a live status timeline (Socket.IO + 20 s polling fallback). */
export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['ticket', id], queryFn: () => api.tickets.get(id), refetchInterval: 20_000 });

  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const tk = q.data;
  const canVerify = tk.status === 'RESOLVED' && tk.reporterId === user?.id;

  return (
    <>
      <Stack.Screen options={{ title: `#${f.ref(tk.number)}` }} />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
      >
        <TicketHeader ticket={tk} />
        <TicketLocation ticket={tk} />
        {canVerify ? <Button title={t('verify.cta')} icon="checkmark-done" variant="success" large onPress={() => router.push({ pathname: '/verify/[id]', params: { id: tk.id } })} /> : null}
        <View style={{ gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text muted>{t('tickets.reportedAt')}</Text>
            <Text>{f.dateTime(tk.createdAt)}</Text>
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text muted>{t('tickets.technician')}</Text>
            <Text>{tk.assignee ? isolate(tk.assignee.fullName) : t('tickets.unassigned')}</Text>
          </Row>
        </View>
        {tk.description ? (
          <Section title={t('tickets.description')}>
            <Text auto>{tk.description}</Text>
          </Section>
        ) : null}
        <TicketMediaSections ticket={tk} />
        <Section title={t('tickets.timeline')}>
          <Timeline ticket={tk} />
        </Section>
        <CommentsSection ticket={tk} />
      </ScrollView>
    </>
  );
}
