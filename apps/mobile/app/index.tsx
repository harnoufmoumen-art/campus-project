import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Loading, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';

/** Entry: route by session and role — reporters and technicians get different tab bars. */
export default function Index() {
  const { user, role, logout } = useAuth();
  const { colors } = useTheme();
  const { t } = useTranslation();
  if (user === undefined) return <Loading />;
  if (!user) return <Redirect href="/login" />;
  if (role === 'REPORTER') return <Redirect href="/home" />;
  if (role === 'TECHNICIAN' || role === 'MANAGER') return <Redirect href="/tasks" />;
  // Supervisors/admins use the web dashboard.
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center', padding: 24, gap: 16 }}>
      <Text size={18} weight="bold" style={{ textAlign: 'center' }}>
        {t('auth.title')}
      </Text>
      <Text muted style={{ textAlign: 'center' }}>
        {t('auth.staffNotSupported')}
      </Text>
      <Button title={t('profile.logout')} variant="secondary" onPress={() => void logout()} />
    </View>
  );
}
