import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CommentsSection, TicketHeader, TicketLocation, TicketMediaSections } from '@/components/ticket-sections';
import { ReasonModal, Timeline } from '@/components/tickets';
import { Button, Card, ErrorView, Loading, Row, Section, Text, isolate } from '@/components/ui';
import { api } from '@/lib/api';
import { useDrafts } from '@/lib/drafts';
import { useFormat } from '@/lib/format';
import { openInMaps } from '@/lib/maps';
import type { OutboxOp } from '@/lib/outbox/types';
import { useOutbox } from '@/lib/outbox/provider';
import { workElapsedMs } from '@/lib/tickets';
import { useTheme } from '@/lib/theme';

type Modal = null | 'decline' | 'hold' | 'parts';

/** Technician task detail: media, location + navigation, reporter note, actions, work timer. */
export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const { runOrQueue } = useOutbox();
  const { resetResolve, setResolve } = useDrafts();
  const q = useQuery({ queryKey: ['ticket', id], queryFn: () => api.tickets.get(id), refetchInterval: 30_000 });
  const [modal, setModal] = useState<Modal>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const tm = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tm);
  }, []);

  const act = async (op: OutboxOp): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await runOrQueue(op);
      if (r === 'queued') Alert.alert(t('common.noConnectionAction'));
      setModal(null);
      await qc.invalidateQueries({ queryKey: ['ticket', id] });
      void qc.invalidateQueries({ queryKey: ['tickets'] });
      return true;
    } catch (e) {
      // The API's state machine rejects invalid moves with a localized message.
      Alert.alert(t('common.error'), (e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const tk = q.data;
  const elapsed = workElapsedMs(tk, now);
  const action = (a: 'accept' | 'start', label: string, icon: ComponentProps<typeof Button>['icon'], variant: 'primary' | 'success' = 'primary') => (
    <Button key={a} title={label} icon={icon} variant={variant} large loading={busy} onPress={() => void act({ kind: 'action', ticketId: tk.id, action: a })} style={{ flex: 1 }} />
  );

  const primary: ReactNode[] = [];
  if (tk.status === 'ASSIGNED') {
    primary.push(<Button key="decline" title={t('tasks.decline')} icon="close-circle" variant="secondary" large onPress={() => setModal('decline')} style={{ flex: 1 }} />);
    primary.push(action('accept', t('tasks.accept'), 'checkmark-circle', 'success'));
  } else if (tk.status === 'ACCEPTED' || tk.status === 'REOPENED') primary.push(action('start', t('tasks.start'), 'play'));
  else if (tk.status === 'ON_HOLD') primary.push(action('start', t('tasks.resume'), 'play'));
  else if (tk.status === 'IN_PROGRESS') {
    primary.push(<Button key="hold" title={t('tasks.hold')} icon="pause" variant="secondary" large onPress={() => setModal('hold')} style={{ flex: 1 }} />);
    primary.push(
      <Button
        key="resolve"
        title={t('tasks.resolve')}
        icon="checkmark-done"
        variant="success"
        large
        style={{ flex: 1 }}
        onPress={() => {
          resetResolve({ deleteFiles: true });
          setResolve({ ticketId: tk.id });
          router.push({ pathname: '/task/resolve', params: { id: tk.id } });
        }}
      />,
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: `#${f.ref(tk.number)}` }} />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 140 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
      >
        <TicketHeader ticket={tk} />
        <TicketLocation ticket={tk} />
        <Button
          title={t('tasks.navigate')}
          icon="navigate"
          variant="secondary"
          onPress={() =>
            void openInMaps({
              lat: tk.building?.lat,
              lng: tk.building?.lng,
              label: [tk.building ? f.tr(tk.building.name) : null, f.tr(tk.campus.name)].filter(Boolean).join(', '),
              noCoordsMessage: t('map.noCoordinates'),
            })
          }
        />

        {elapsed !== null ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Ionicons name={tk.status === 'ON_HOLD' ? 'pause-circle' : 'timer-outline'} size={28} color={tk.status === 'ON_HOLD' ? colors.warning : colors.primary} />
            <View style={{ flex: 1 }}>
              <Text muted size={13}>
                {t('tasks.workTimer')}
                {tk.status === 'ON_HOLD' ? ` · ${t('tasks.timerPaused')}` : ''}
              </Text>
              <Text weight="bold" size={26} style={{ fontVariant: ['tabular-nums'] }}>
                {f.clock(elapsed)}
              </Text>
            </View>
          </Card>
        ) : null}

        {tk.description ? (
          <Section title={t('tasks.reporterNote')}>
            <Card>
              <Text auto>{tk.description}</Text>
              <Text size={13} muted style={{ marginTop: 6 }}>
                — {isolate(tk.reporter.fullName)} · {f.dateTime(tk.createdAt)}
              </Text>
            </Card>
          </Section>
        ) : null}

        <TicketMediaSections ticket={tk} />

        <Row>
          <Button title={t('tasks.requestParts')} icon="cube-outline" variant="secondary" onPress={() => setModal('parts')} style={{ flex: 1 }} />
        </Row>

        <Section title={t('tickets.timeline')}>
          <Timeline ticket={tk} />
        </Section>
        <CommentsSection ticket={tk} />
      </ScrollView>

      {primary.length ? (
        <View style={{ position: 'absolute', bottom: 0, start: 0, end: 0, padding: 16, paddingBottom: 28, flexDirection: 'row', gap: 12, backgroundColor: colors.background, borderTopWidth: 1, borderColor: colors.border }}>
          {primary}
        </View>
      ) : null}

      <ReasonModal
        visible={modal === 'decline'}
        title={t('tasks.declineTitle')}
        confirmLabel={t('tasks.decline')}
        loading={busy}
        onCancel={() => setModal(null)}
        onSubmit={(reason) => void act({ kind: 'action', ticketId: tk.id, action: 'decline', payload: { reason } }).then((ok) => ok && router.back())}
      />
      <ReasonModal
        visible={modal === 'hold'}
        title={t('tasks.holdTitle')}
        confirmLabel={t('tasks.hold')}
        loading={busy}
        onCancel={() => setModal(null)}
        onSubmit={(reason) => void act({ kind: 'action', ticketId: tk.id, action: 'hold', payload: { reason } })}
      />
      {/* Parts request = internal comment with a recognisable prefix (supervisors see it on the web). */}
      <ReasonModal
        visible={modal === 'parts'}
        title={t('tasks.requestParts')}
        placeholder={t('tasks.partsPlaceholder')}
        loading={busy}
        onCancel={() => setModal(null)}
        onSubmit={(text) => void act({ kind: 'comment', ticketId: tk.id, body: `${t('tasks.partsRequestPrefix')} ${text}`, isInternal: true })}
      />
    </View>
  );
}
