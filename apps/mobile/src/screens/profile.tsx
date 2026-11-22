import { Alert, I18nManager, ScrollView, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type Lang } from '@campus/i18n';
import type { CalendarPreference, DigitStyle } from '@campus/api-client';
import { Button, Card, Chip, Row, Section, Text, isolate } from '@/components/ui';
import { api, getApiUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { changeLanguage, isRtlLang } from '@/lib/i18n';
import { useOutbox } from '@/lib/outbox/provider';
import { useTheme, type ThemePref } from '@/lib/theme';

export function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const { colors, pref, setPref } = useTheme();
  const { user, logout, refresh } = useAuth();
  const { pending, failed } = useOutbox();

  const save = useMutation({
    mutationFn: (body: { preferredLanguage?: Lang; digitStyle?: DigitStyle; calendarPreference?: CalendarPreference }) => api.users.updateMe(body),
    onSuccess: () => void refresh(),
  });

  const setLanguage = (l: Lang) => {
    const apply = async () => {
      save.mutate({ preferredLanguage: l });
      await changeLanguage(l); // forces RTL/LTR and reloads when the direction changes
    };
    if (isRtlLang(l) !== I18nManager.isRTL) Alert.alert(t('profile.restartTitle'), t('profile.restartBody'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('common.ok'), onPress: () => void apply() }]);
    else void apply();
  };

  if (!user) return null;
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 24 }}>
      <Card>
        <Text weight="bold" size={20}>
          {isolate(user.fullName)}
        </Text>
        <Text muted>{isolate(user.email)}</Text>
        <Text muted>{t(`domain.role.${user.role}`)}</Text>
      </Card>

      <Section title={t('profile.language')}>
        <Row style={{ flexWrap: 'wrap' }}>
          {SUPPORTED_LANGUAGES.map((l) => (
            <Chip key={l} label={t(`lang.${l}`)} selected={i18n.language === l} onPress={() => setLanguage(l)} />
          ))}
        </Row>
      </Section>

      <Section title={t('profile.digits')}>
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip label={t('profile.digitsLatn')} selected={user.digitStyle === 'LATN'} onPress={() => save.mutate({ digitStyle: 'LATN' })} />
          <Chip label={t('profile.digitsArab')} selected={user.digitStyle === 'ARAB'} onPress={() => save.mutate({ digitStyle: 'ARAB' })} />
        </Row>
      </Section>

      <Section title={t('profile.calendar')}>
        <Row style={{ flexWrap: 'wrap' }}>
          <Chip label={t('profile.gregorian')} selected={user.calendarPreference === 'GREGORIAN'} onPress={() => save.mutate({ calendarPreference: 'GREGORIAN' })} />
          <Chip label={t('profile.hijri')} selected={user.calendarPreference === 'HIJRI'} onPress={() => save.mutate({ calendarPreference: 'HIJRI' })} />
        </Row>
        <Text size={13} muted>
          {f.dateTime(new Date())} · {f.num(1234567)}
        </Text>
      </Section>

      <Section title={t('profile.theme')}>
        <Row style={{ flexWrap: 'wrap' }}>
          {(['system', 'light', 'dark'] as ThemePref[]).map((p) => (
            <Chip key={p} label={t(`profile.theme${p.charAt(0).toUpperCase()}${p.slice(1)}`)} selected={pref === p} onPress={() => setPref(p)} />
          ))}
        </Row>
      </Section>

      <Section title={t('profile.outbox')}>
        <Card onPress={() => router.push('/outbox')}>
          <Text>
            {t('sync.pending', { count: f.num(pending) as unknown as number })}
            {failed ? ` · ${t('sync.failed', { count: f.num(failed) as unknown as number })}` : ''}
          </Text>
        </Card>
      </Section>

      <View style={{ gap: 8 }}>
        <Text size={13} muted>
          {t('profile.server')}: {isolate(getApiUrl())}
        </Text>
        <Text size={13} muted>
          {t('profile.version', { version: Constants.expoConfig?.version ?? '' })}
        </Text>
      </View>

      <Button title={t('profile.logout')} variant="danger" icon="log-out-outline" onPress={() => void logout()} />
    </ScrollView>
  );
}
