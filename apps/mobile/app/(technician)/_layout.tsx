import { useTranslation } from 'react-i18next';
import { RoleTabs } from '@/components/tabs';
import { useAuth } from '@/lib/auth';

/** Technician tabs: My Tasks · Map/Locations · Notifications · Profile. Managers also get a Report tab. */
export default function TechnicianLayout() {
  const { t } = useTranslation();
  const { role } = useAuth();
  return (
    <RoleTabs
      tabs={[
        { name: 'tasks', title: t('tabs.tasks'), icon: 'construct-outline' },
        { name: 'report', title: t('tabs.report'), icon: 'add-circle-outline', hidden: role !== 'MANAGER' },
        { name: 'map', title: t('tabs.map'), icon: 'map-outline' },
        { name: 'notifications', title: t('tabs.notifications'), icon: 'notifications-outline', badge: 'notifications' },
        { name: 'profile', title: t('tabs.profile'), icon: 'person-circle-outline' },
      ]}
    />
  );
}
