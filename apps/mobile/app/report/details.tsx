import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { Severity } from '@campus/api-client';
import { fromLocal, MediaStrip } from '@/components/media';
import { Button, Card, Input, Row, Section, Text, isolate } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useDrafts } from '@/lib/drafts';
import { useFormat } from '@/lib/format';
import { currentLang } from '@/lib/i18n';
import { categoryIcon, useCategories } from '@/lib/locations';
import { useOutbox } from '@/lib/outbox/provider';
import { TOUCH, useTheme } from '@/lib/theme';

const SEVERITIES: Severity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

/** Steps 4–5: category grid, severity chips, short description → submit (queued, uploads in background). */
export default function ReportDetails() {
  const { t } = useTranslation();
  const f = useFormat();
  const { colors, severity: sevColor } = useTheme();
  const { role } = useAuth();
  const { report, setReport, resetReport } = useDrafts();
  const { enqueue, online } = useOutbox();
  const categories = useCategories();
  const [submitting, setSubmitting] = useState(false);
  const category = categories.data?.find((c) => c.id === report.categoryId);

  const submit = async () => {
    if (!report.categoryId || !report.room) return;
    setSubmitting(true);
    try {
      const title = report.title.trim() || report.description.trim().slice(0, 80) || (category ? f.tr(category.name) : '');
      await enqueue({
        kind: 'createTicket',
        body: {
          title,
          description: report.description.trim() || undefined,
          categoryId: report.categoryId,
          severity: report.severity,
          roomId: report.room.id,
          originalLanguage: currentLang(),
        },
        media: report.media,
      });
      resetReport(); // files now belong to the outbox item
      Alert.alert(online ? t('report.sent') : t('report.queued'));
      router.dismissAll();
      // Managers report from their own Report tab; reporters land on My reports.
      // (cast: the generated typed-routes list only refreshes when the dev server runs)
      router.replace(role === 'MANAGER' ? ('/report' as Href) : '/reports');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
        {report.room ? (
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text size={13} muted>
                  {t('report.location')}
                </Text>
                <Text weight="bold">
                  {isolate(report.room.code)} · {isolate(f.tr(report.room.name))}
                </Text>
                <Text size={13} muted>
                  {isolate(f.tr(report.room.building.name))} — {isolate(f.tr(report.room.floor.name))}
                </Text>
              </View>
              <Button title={t('report.changeLocation')} variant="ghost" onPress={() => router.push('/report/location')} />
            </Row>
          </Card>
        ) : null}

        <MediaStrip items={report.media.map(fromLocal)} onRemove={(i) => setReport({ media: report.media.filter((_, j) => j !== i) })} />

        <Section title={t('report.category')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {categories.data?.map((c) => {
              const selected = c.id === report.categoryId;
              return (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setReport({ categoryId: c.id, severity: report.severity ?? c.defaultSeverity })}
                  style={{
                    width: '30.5%',
                    minHeight: 96,
                    borderRadius: 14,
                    borderWidth: 2,
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.primarySoft : colors.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 8,
                    gap: 6,
                  }}
                >
                  <Ionicons name={categoryIcon(c) as keyof typeof Ionicons.glyphMap} size={30} color={selected ? colors.primary : colors.text} />
                  <Text size={13} weight={selected ? 'bold' : 'medium'} style={{ textAlign: 'center' }} numberOfLines={2}>
                    {f.tr(c.name)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Section>

        <Section title={t('report.severity')}>
          <Row style={{ flexWrap: 'wrap' }}>
            {SEVERITIES.map((s) => {
              const c = sevColor(s);
              const selected = report.severity === s;
              return (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setReport({ severity: s })}
                  style={{ minHeight: TOUCH, paddingHorizontal: 16, borderRadius: 24, borderWidth: 2, borderColor: c, backgroundColor: selected ? c : 'transparent', justifyContent: 'center' }}
                >
                  <Text weight="bold" color={selected ? '#fff' : c}>
                    {t(`domain.severity.${s}`)}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
        </Section>

        <Input label={t('report.titleField')} value={report.title} onChangeText={(title) => setReport({ title })} placeholder={t('report.titlePlaceholder')} maxLength={200} auto />
        <Input
          label={t('report.description')}
          value={report.description}
          onChangeText={(description) => setReport({ description })}
          placeholder={t('report.descriptionPlaceholder')}
          multiline
          auto
          maxLength={5000}
          style={{ minHeight: 110, textAlignVertical: 'top' }}
        />
      </ScrollView>
      <View style={{ position: 'absolute', bottom: 0, start: 0, end: 0, padding: 16, paddingBottom: 28, backgroundColor: colors.background, borderTopWidth: 1, borderColor: colors.border }}>
        <Button
          title={t('report.submit')}
          icon="send"
          large
          loading={submitting}
          disabled={!report.categoryId || !report.room || !report.media.some((m) => m.type !== 'AUDIO')}
          onPress={() => void submit()}
        />
      </View>
    </KeyboardAvoidingView>
  );
}
