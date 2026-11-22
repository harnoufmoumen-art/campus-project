import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SUPPORTED_LANGUAGES, type Lang } from '@campus/i18n';
import { Button, Chip, Input, Row, Text } from '@/components/ui';
import { getApiUrl, setApiUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { changeLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

export default function Login() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [server, setServer] = useState(getApiUrl());
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async () => {
    setPending(true);
    setError(null);
    try {
      if (server !== getApiUrl()) setApiUrl(server);
      await login({ email: email.trim(), password, tenantSlug: tenantSlug.trim() || undefined });
      router.replace('/');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: insets.top + 24, gap: 16 }} keyboardShouldPersistTaps="handled">
        {/* Language picker is available before sign-in (switching to/from Arabic restarts the app). */}
        <Row style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          {SUPPORTED_LANGUAGES.map((l) => (
            <Chip key={l} label={t(`lang.${l}`)} selected={i18n.language === l} onPress={() => void changeLanguage(l as Lang)} />
          ))}
        </Row>
        <View style={{ alignItems: 'center', gap: 8, marginVertical: 24 }}>
          <View style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="construct" size={36} color={colors.onPrimary} />
          </View>
          <Text weight="bold" size={26}>
            {t('auth.title')}
          </Text>
          <Text muted style={{ textAlign: 'center' }}>
            {t('auth.subtitle')}
          </Text>
        </View>
        {error ? (
          <View accessibilityRole="alert" style={{ backgroundColor: `${colors.danger}18`, borderRadius: 10, padding: 12 }}>
            <Text color={colors.danger}>{error}</Text>
          </View>
        ) : null}
        <Input label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="username" />
        <Input label={t('auth.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" onSubmitEditing={() => void submit()} />
        <Pressable onPress={() => setAdvanced(!advanced)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text color={colors.primary} weight="medium">
            {t('auth.advanced')}
          </Text>
        </Pressable>
        {advanced ? (
          <View style={{ gap: 12 }}>
            <Input label={t('auth.tenant')} value={tenantSlug} onChangeText={setTenantSlug} autoCapitalize="none" />
            <Input label={t('auth.server')} value={server} onChangeText={setServer} autoCapitalize="none" keyboardType="url" />
            <Text size={13} muted>
              {t('auth.serverHint')}
            </Text>
          </View>
        ) : null}
        <Button title={pending ? t('auth.signingIn') : t('auth.signIn')} large loading={pending} disabled={!email || !password} onPress={() => void submit()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
