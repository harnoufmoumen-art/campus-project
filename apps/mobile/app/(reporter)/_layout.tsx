import { useTranslation } from 'react-i18next';
import { RoleTabs } from '@/components/tabs';

/** Reporter tabs: Home · My Reports · Notifications · Profile */
export default function ReporterLayout() {
  const { t } = useTranslation();
  return (
    <RoleTabs
      tabs={[
        { name: 'home', title: t('tabs.home'), icon: 'home-outline' },
        { name: 'reports', title: t('tabs.myReports'), icon: 'document-text-outline' },
        { name: 'inbox', title: t('tabs.notifications'), icon: 'notifications-outline', badge: 'notifications' },
        { name: 'account', title: t('tabs.profile'), icon: 'person-circle-outline' },
      ]}
    />
  );
}
