import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { BeforeAfterSlider, fromRemote, MediaStrip } from '@/components/media';
import { TicketHeader, TicketLocation } from '@/components/ticket-sections';
import { ReasonModal, StarRating } from '@/components/tickets';
import { Button, ErrorView, Input, Loading, Row, Section, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useOutbox } from '@/lib/outbox/provider';
import { useTheme } from '@/lib/theme';

/**
 * Verify the fix: swipe Before/After (mirrored in RTL: "Before" on the right),
 * then Confirm ✅ or Reject ❌ (reason) → star rating.
 */
export default function Verify() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const { runOrQueue } = useOutbox();
  const q = useQuery({ queryKey: ['ticket', id], queryFn: () => api.tickets.get(id) });
  const [step, setStep] = useState<'compare' | 'rate' | 'done'>('compare');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');

  const act = async (op: Parameters<typeof runOrQueue>[0], next: () => void) => {
    setBusy(true);
    try {
      const r = await runOrQueue(op);
      if (r === 'queued') Alert.alert(t('common.noConnectionAction'));
      void qc.invalidateQueries({ queryKey: ['tickets'] });
      void qc.invalidateQueries({ queryKey: ['ticket', id] });
      next();
    } catch (e) {
      Alert.alert(t('common.error'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={() => q.refetch()} />;
  const tk = q.data;
  const beforeImg = tk.media.find((m) => m.kind === 'BEFORE' && m.type === 'IMAGE');
  const afterImg = tk.media.find((m) => m.kind === 'AFTER' && m.type === 'IMAGE');

  if (step === 'done')
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
        <Ionicons name="heart-circle" size={72} color={colors.success} />
        <Text size={20} weight="bold" style={{ textAlign: 'center' }}>
          {t('verify.thanks')}
        </Text>
        <Button title={t('common.done')} onPress={() => router.replace('/reports')} style={{ alignSelf: 'stretch' }} />
      </View>
    );

  if (step === 'rate')
    return (
      <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 24, gap: 20 }}>
        <Text size={20} weight="bold" style={{ textAlign: 'center' }}>
          {t('verify.ratingTitle')}
        </Text>
        <StarRating value={score} onChange={setScore} />
        <Input value={comment} onChangeText={setComment} multiline auto placeholder={t('tickets.addComment')} style={{ minHeight: 90, textAlignVertical: 'top' }} />
        <Button
          title={t('verify.ratingSubmit')}
          large
          disabled={!score}
          loading={busy}
          onPress={() => void act({ kind: 'action', ticketId: tk.id, action: 'rate', payload: { score, comment: comment.trim() || undefined } }, () => setStep('done'))}
        />
        <Button title={t('verify.skip')} variant="ghost" onPress={() => setStep('done')} />
      </ScrollView>
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 140 }}>
        <TicketHeader ticket={tk} />
        <TicketLocation ticket={tk} />
        {beforeImg && afterImg ? (
          <BeforeAfterSlider before={beforeImg.url} after={afterImg.url} />
        ) : (
          // Videos / audio only: show both strips (Before first = inline start)
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Section title={t('tickets.before')}>
                <MediaStrip items={tk.media.filter((m) => m.kind === 'BEFORE').map(fromRemote)} size={96} />
              </Section>
            </View>
            <View style={{ flex: 1 }}>
              <Section title={t('tickets.after')}>
                <MediaStrip items={tk.media.filter((m) => m.kind === 'AFTER').map(fromRemote)} size={96} />
              </Section>
            </View>
          </Row>
        )}
        {tk.resolutionNote ? (
          <Section title={t('tasks.resolutionNote')}>
            <Text auto>{tk.resolutionNote}</Text>
          </Section>
        ) : null}
      </ScrollView>

      {/* Big, thumb-friendly decision buttons */}
      <View style={{ position: 'absolute', bottom: 0, start: 0, end: 0, padding: 16, paddingBottom: 28, flexDirection: 'row', gap: 12, backgroundColor: colors.background, borderTopWidth: 1, borderColor: colors.border }}>
        <Button title={`❌ ${t('verify.reject')}`} variant="danger" large style={{ flex: 1 }} disabled={busy || tk.status !== 'RESOLVED'} onPress={() => setRejecting(true)} />
        <Button
          title={`✅ ${t('verify.confirm')}`}
          variant="success"
          large
          style={{ flex: 1 }}
          loading={busy}
          disabled={tk.status !== 'RESOLVED'}
          onPress={() => void act({ kind: 'action', ticketId: tk.id, action: 'verify', payload: { decision: 'confirm' } }, () => setStep('rate'))}
        />
      </View>

      <ReasonModal
        visible={rejecting}
        title={t('verify.rejectTitle')}
        confirmLabel={t('verify.reject')}
        loading={busy}
        onCancel={() => setRejecting(false)}
        onSubmit={(reason) =>
          void act({ kind: 'action', ticketId: tk.id, action: 'verify', payload: { decision: 'reject', reason } }, () => {
            setRejecting(false);
            router.back();
          })
        }
      />
    </View>
  );
}
