'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { Role } from '@campus/api-client';
import { useAuth } from '@/lib/auth';
import { EmptyState } from './common';

/** UI-level gate (the API enforces the same roles server-side). */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { hasRole } = useAuth();
  const t = useTranslations('common');
  if (!hasRole(...roles)) return <EmptyState title={t('errorTitle')} hint="403" />;
  return <>{children}</>;
}
