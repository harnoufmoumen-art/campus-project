import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { Severity, TicketDetail, TicketListItem, TicketStatus, TranslatableText } from '@campus/api-client';
import { useFormat } from '@/lib/format';
import { RADIUS, TOUCH, useTheme } from '@/lib/theme';
import { Button, Card, DirIcon, Input, Row, Text, isolate } from './ui';

export function StatusBadge({ status }: { status: TicketStatus }) {
  const { t } = useTranslation();
  const { status: tone } = useTheme();
  const c = tone(status);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.tint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.solid }} />
      <Text size={13} weight="bold" color={c.text}>
        {t(`domain.status.${status}`)}
      </Text>
    </View>
  );
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { t } = useTranslation();
  const { severity: sev } = useTheme();
  const c = sev(severity);
  return (
    <View style={{ borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1.5, borderColor: c, alignSelf: 'flex-start' }}>
      <Text size={13} weight="bold" color={c}>
        {t(`domain.severity.${severity}`)}
      </Text>
    </View>
  );
}

function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const DONE: TicketStatus[] = ['RESOLVED', 'CLOSED', 'CANCELLED', 'DUPLICATE'];

/** Live SLA countdown; red when breached/overdue, amber in the last 25 %. */
export function SlaBadge({ status, dueAt, breachedAt, createdAt }: { status: TicketStatus; dueAt?: string | null; breachedAt?: string | null; createdAt?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const f = useFormat();
  const now = useNow();
  if (DONE.includes(status)) return null;
  let label: string;
  let bg = colors.primarySoft;
  let fg = colors.muted;
  if (status === 'ON_HOLD') label = t('sla.paused');
  else if (!dueAt) label = t('sla.none');
  else {
    const left = new Date(dueAt).getTime() - now;
    const total = createdAt ? new Date(dueAt).getTime() - new Date(createdAt).getTime() : 0;
    if (left < 0 || breachedAt) {
      label = left < 0 ? t('sla.overdueBy', { time: f.duration(left) }) : t('sla.breached');
      bg = colors.danger;
      fg = '#FFFFFF';
    } else {
      label = t('sla.dueIn', { time: f.duration(left) });
      if (total > 0 && left / total < 0.25) {
        bg = `${colors.warning}22`;
        fg = colors.warning;
      }
    }
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' }}>
      <Ionicons name="alarm-outline" size={14} color={fg} />
      <Text size={13} weight="bold" color={fg}>
        {label}
      </Text>
    </View>
  );
}

/** Room + building, each isolated so "القاعة B204" and Latin codes keep their order. */
export function locationLabel(t: Pick<TicketListItem, 'room' | 'building'>, tr: (v: TranslatableText) => string) {
  const parts = [t.room ? `${t.room.code} · ${tr(t.room.name)}` : null, t.building ? tr(t.building.name) : null].filter(Boolean) as string[];
  return parts.map(isolate).join(' — ');
}

export function TicketCard({ ticket, onPress, pendingSync }: { ticket: TicketListItem; onPress: () => void; pendingSync?: boolean }) {
  const f = useFormat();
  const { colors } = useTheme();
  const thumb = ticket.media?.[0];
  return (
    <Card onPress={onPress} style={{ padding: 12 }}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        {thumb ? (
          // Media is never mirrored
          <View style={{ width: 64, height: 64, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.border }}>
            <ImageThumb uri={thumb.thumbnailUrl ?? thumb.url} />
          </View>
        ) : null}
        <View style={{ flex: 1, gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text size={13} muted>
              #{f.ref(ticket.number)}
            </Text>
            <SeverityBadge severity={ticket.severity} />
          </Row>
          <Text weight="bold" numberOfLines={2} auto>
            {ticket.title}
          </Text>
          {ticket.room || ticket.building ? (
            <Text size={13} muted numberOfLines={1}>
              {locationLabel(ticket, f.tr)}
            </Text>
          ) : null}
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <StatusBadge status={ticket.status} />
            <SlaBadge status={ticket.status} dueAt={ticket.resolutionDueAt} breachedAt={ticket.slaBreachedAt} createdAt={ticket.createdAt} />
            {pendingSync ? <Ionicons name="cloud-upload-outline" size={18} color={colors.warning} /> : null}
          </Row>
        </View>
        <DirIcon name="chevron-forward" size={20} color={colors.muted} />
      </Row>
    </Card>
  );
}

function ImageThumb({ uri }: { uri: string }) {
  return <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors />;
}

/** Vertical status timeline; the rail sits on the inline-start edge (right in Arabic). */
export function Timeline({ ticket }: { ticket: TicketDetail }) {
  const { t } = useTranslation();
  const { status: tone, colors } = useTheme();
  const f = useFormat();
  return (
    <View style={{ borderStartWidth: 2, borderColor: colors.border, marginStart: 8, paddingStart: 18, gap: 16 }}>
      {ticket.history.map((h) => (
        <View key={h.id}>
          <View style={{ position: 'absolute', start: -26, top: 4, width: 14, height: 14, borderRadius: 7, backgroundColor: tone(h.toStatus).solid, borderWidth: 3, borderColor: colors.background }} />
          <Text weight="bold">{t(`domain.status.${h.toStatus}`)}</Text>
          {h.reason ? (
            <Text muted auto>
              {h.reason}
            </Text>
          ) : null}
          <Text size={13} muted>
            {f.dateTime(h.createdAt)} · {h.actorId ? (h.actorId === ticket.assigneeId ? isolate(ticket.assignee?.fullName) : h.actorId === ticket.reporterId ? isolate(ticket.reporter.fullName) : '') : t('tickets.system')}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Bottom-sheet style modal asking for a reason (decline, hold, reject, parts…). */
export function ReasonModal({
  visible,
  title,
  placeholder,
  confirmLabel,
  onCancel,
  onSubmit,
  loading,
}: {
  visible: boolean;
  title: string;
  placeholder?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onSubmit: (text: string) => void;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [text, setText] = useState('');
  useEffect(() => {
    if (visible) setText('');
  }, [visible]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable style={{ flex: 1, backgroundColor: colors.overlay }} onPress={onCancel} accessibilityLabel={t('common.cancel')} />
      <View style={{ backgroundColor: colors.card, padding: 20, gap: 14, borderTopStartRadius: RADIUS * 2, borderTopEndRadius: RADIUS * 2 }}>
        <Text weight="bold" size={18}>
          {title}
        </Text>
        <Input value={text} onChangeText={setText} placeholder={placeholder ?? t('common.reasonPlaceholder')} multiline auto autoFocus style={{ minHeight: 96, textAlignVertical: 'top' }} />
        <Row>
          <Button title={t('common.cancel')} variant="ghost" onPress={onCancel} style={{ flex: 1 }} />
          <Button title={confirmLabel ?? t('common.submit')} onPress={() => text.trim() && onSubmit(text.trim())} disabled={!text.trim()} loading={loading} style={{ flex: 1 }} />
        </Row>
      </View>
    </Modal>
  );
}

export function StarRating({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { colors } = useTheme();
  return (
    <Row gap={4} style={{ justifyContent: 'center' }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange(n)} accessibilityRole="button" accessibilityLabel={`${n}/5`} style={{ width: TOUCH + 8, height: TOUCH + 8, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={n <= value ? 'star' : 'star-outline'} size={40} color={n <= value ? '#F59E0B' : colors.muted} />
        </Pressable>
      ))}
    </Row>
  );
}
