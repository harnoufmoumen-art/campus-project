import { useTranslation } from 'react-i18next';
import { RoleTabs } from '@/components/tabs';

/** Technician tabs: My Tasks · Map/Locations · Notifications · Profile */
export default function TechnicianLayout() {
  const { t } = useTranslation();
  return (
    <RoleTabs
      tabs={[
        { name: 'tasks', title: t('tabs.tasks'), icon: 'construct-outline' },
        { name: 'map', title: t('tabs.map'), icon: 'map-outline' },
        { name: 'notifications', title: t('tabs.notifications'), icon: 'notifications-outline', badge: 'notifications' },
        { name: 'profile', title: t('tabs.profile'), icon: 'person-circle-outline' },
      ]}
    />
  );
}
