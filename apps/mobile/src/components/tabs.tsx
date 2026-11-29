import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { SyncIndicator } from './sync-indicator';

export interface TabDef {
  name: string;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  badge?: 'notifications';
  /** Keep the route but hide it from the tab bar (e.g. Report for technicians). */
  hidden?: boolean;
}

/**
 * Native bottom tab bar. React Navigation lays tabs out with flexDirection 'row', which
 * React Native mirrors when I18nManager.isRTL — so the order reverses in Arabic automatically.
 */
export function RoleTabs({ tabs }: { tabs: TabDef[] }) {
  const { colors } = useTheme();
  const { i18n } = useTranslation();
  const unread = useQuery({ queryKey: ['notifications', 'count'], queryFn: () => api.notifications.unreadCount(), refetchInterval: 60_000 });
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border, minHeight: 60 },
        tabBarLabelStyle: { fontSize: 12, fontFamily: i18n.language === 'ar' ? 'IBMPlexSansArabic_500Medium' : undefined },
        headerStyle: { backgroundColor: colors.card },
        headerTitleStyle: { color: colors.text, fontFamily: i18n.language === 'ar' ? 'IBMPlexSansArabic_700Bold' : undefined },
        headerRight: () => <SyncIndicator />,
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            href: tab.hidden ? null : undefined,
            tabBarIcon: ({ color, size }) => <Ionicons name={tab.icon} size={size} color={color} />,
            tabBarBadge: tab.badge === 'notifications' && unread.data?.count ? Math.min(unread.data.count, 99) : undefined,
          }}
        />
      ))}
    </Tabs>
  );
}
