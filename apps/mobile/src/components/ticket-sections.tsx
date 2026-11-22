import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { TicketDetail } from '@campus/api-client';
import { useFormat } from '@/lib/format';
import { useOutbox } from '@/lib/outbox/provider';
import { useTheme } from '@/lib/theme';
import { fromRemote, MediaStrip } from './media';
import { SeverityBadge, SlaBadge, StatusBadge } from './tickets';
import { Card, IconButton, Input, Row, Section, Text, isolate } from './ui';

export function TicketHeader({ ticket }: { ticket: TicketDetail }) {
  const f = useFormat();
  return (
    <View style={{ gap: 8 }}>
      <Row style={{ flexWrap: 'wrap' }}>
        <Text muted>#{f.ref(ticket.number)}</Text>
        <StatusBadge status={ticket.status} />
        <SeverityBadge severity={ticket.severity} />
        <SlaBadge status={ticket.status} dueAt={ticket.resolutionDueAt} breachedAt={ticket.slaBreachedAt} createdAt={ticket.createdAt} />
      </Row>
      <Text size={22} weight="bold" auto>
        {ticket.title}
      </Text>
    </View>
  );
}

/** Room · floor · building · campus, each part bidi-isolated. */
export function TicketLocation({ ticket }: { ticket: TicketDetail }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const parts = [
    ticket.room ? `${ticket.room.code} · ${f.tr(ticket.room.name)}` : null,
    ticket.floor ? f.tr(ticket.floor.name) : null,
    ticket.building ? f.tr(ticket.building.name) : null,
    f.tr(ticket.campus.name),
  ].filter(Boolean) as string[];
  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <Ionicons name="location-outline" size={20} color={colors.primary} accessibilityLabel={t('tickets.location')} />
      <Text style={{ flex: 1 }}>{parts.map(isolate).join(' — ')}</Text>
    </Row>
  );
}

export function TicketMediaSections({ ticket }: { ticket: TicketDetail }) {
  const { t } = useTranslation();
  const before = ticket.media.filter((m) => m.kind === 'BEFORE').map(fromRemote);
  const after = ticket.media.filter((m) => m.kind === 'AFTER').map(fromRemote);
  return (
    <View style={{ gap: 16 }}>
      {before.length ? (
        <Section title={t('tickets.before')}>
          <MediaStrip items={before} size={104} />
        </Section>
      ) : null}
      {after.length ? (
        <Section title={t('tickets.after')}>
          <MediaStrip items={after} size={104} />
        </Section>
      ) : null}
    </View>
  );
}

/** Comments list + composer (queued when offline). Internal notes are hidden from reporters by the API. */
export function CommentsSection({ ticket, internalByDefault }: { ticket: TicketDetail; internalByDefault?: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors } = useTheme();
  const { runOrQueue } = useOutbox();
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      const r = await runOrQueue({ kind: 'comment', ticketId: ticket.id, body: body.trim(), isInternal: internalByDefault });
      setBody('');
      if (r === 'queued') Alert.alert(t('common.noConnectionAction'));
    } catch (e) {
      Alert.alert(t('common.error'), (e as Error).message);
    } finally {
      setSending(false);
    }
  };
  return (
    <Section title={t('tickets.comments')}>
      {ticket.comments.map((c) => (
        <Card key={c.id} style={{ padding: 12, gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text weight="bold" size={14}>
              {isolate(c.author.fullName)}
            </Text>
            <Text size={12} muted>
              {f.dateTime(c.createdAt)}
            </Text>
          </Row>
          <Text auto>{c.body}</Text>
        </Card>
      ))}
      <Row style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Input value={body} onChangeText={setBody} placeholder={t('tickets.addComment')} multiline auto maxLength={5000} />
        </View>
        <View style={{ opacity: body.trim() && !sending ? 1 : 0.4 }}>
          <IconButton icon="send" label={t('tickets.send')} color={colors.primary} mirror onPress={() => body.trim() && !sending && void send()} />
        </View>
      </Row>
    </Section>
  );
}
