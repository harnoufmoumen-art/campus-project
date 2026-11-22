'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Spinner } from '@/components/common';
import { MobileNotice } from '@/components/shell/mobile-notice';
import { Sidebar } from '@/components/shell/sidebar';
import { Topbar } from '@/components/shell/topbar';
import { useAuth } from '@/lib/auth';

/**
 * Authenticated shell. Desktop-first: sidebar + topbar from 640 px up
 * (sidebar collapses below 768 px); phones get the mobile notice + quick report form.
 */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, isStaff } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('common');
  const ta = useTranslations('auth');

  useEffect(() => {
    if (user === null) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [user, router, pathname]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status">
        <Spinner className="h-6 w-6 text-primary" />
        <span className="sr-only">{t('loading')}</span>
      </div>
    );
  }

  if (!isStaff) return <MobileNotice reason={ta('staffOnly')} />;

  return (
    <>
      <div className="sm:hidden">
        <MobileNotice />
      </div>
      <div className="hidden min-h-screen sm:flex">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:p-2">
          {t('skipToContent')}
        </a>
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main id="main" className="flex-1 px-6 py-6 2xl:px-10">
            {children}
          </main>
        </div>
      </div>
    </>
  );
}
