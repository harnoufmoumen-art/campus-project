import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { fromLocal, MediaStrip } from '@/components/media';
import { Button, Card, Input, Row, Text } from '@/components/ui';
import { useDrafts } from '@/lib/drafts';
import { useOutbox } from '@/lib/outbox/provider';
import { useTheme } from '@/lib/theme';

/**
 * Resolve: AFTER photo/video is REQUIRED — the button stays disabled until one exists
 * (the API enforces the same rule). Upload + resolve run from the outbox in the background.
 */
export default function Resolve() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { resolve, setResolve, resetResolve } = useDrafts();
  const { enqueue } = useOutbox();
  const [note, setNote] = useState('');
  const [parts, setParts] = useState('');
  const [saving, setSaving] = useState(false);
  const hasAfter = resolve.media.some((m) => m.type !== 'AUDIO');
  const canSubmit = hasAfter && note.trim().length > 0;

  const submit = async () => {
    setSaving(true);
    try {
      const fullNote = parts.trim() ? `${note.trim()}\n\n${t('tasks.partsUsedPrefix')} ${parts.trim()}` : note.trim();
      await enqueue({ kind: 'resolve', ticketId: id, note: fullNote, media: resolve.media });
      resetResolve(); // files now owned by the outbox item
      Alert.alert(t('tasks.resolvedQueued'));
      router.dismissAll();
      router.replace('/tasks');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 140 }} keyboardShouldPersistTaps="handled">
        {resolve.media.length ? (
          <MediaStrip items={resolve.media.map(fromLocal)} size={96} onRemove={(i) => setResolve({ media: resolve.media.filter((_, j) => j !== i) })} />
        ) : null}
        <Button title={t('tasks.addAfter')} icon="camera" variant={hasAfter ? 'secondary' : 'primary'} large onPress={() => router.push({ pathname: '/task/capture', params: { id } })} />
        {!hasAfter ? (
          <Card style={{ borderColor: colors.warning, backgroundColor: `${colors.warning}14` }}>
            <Row>
              <Ionicons name="information-circle" size={22} color={colors.warning} />
              <Text color={colors.warning} style={{ flex: 1 }}>
                {t('tasks.afterRequired')}
              </Text>
            </Row>
          </Card>
        ) : null}
        <Input label={t('tasks.resolutionNote')} value={note} onChangeText={setNote} multiline auto maxLength={4000} style={{ minHeight: 110, textAlignVertical: 'top' }} />
        <Input label={t('tasks.partsUsed')} value={parts} onChangeText={setParts} auto maxLength={800} />
      </ScrollView>
      <View style={{ position: 'absolute', bottom: 0, start: 0, end: 0, padding: 16, paddingBottom: 28, backgroundColor: colors.background, borderTopWidth: 1, borderColor: colors.border }}>
        <Button title={t('tasks.markResolved')} icon="checkmark-done-circle" variant="success" large disabled={!canSubmit} loading={saving} onPress={() => void submit()} />
      </View>
    </KeyboardAvoidingView>
  );
}
