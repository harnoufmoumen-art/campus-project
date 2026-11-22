'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Building2,
  ClipboardList,
  Cog,
  CreditCard,
  FileBarChart,
  LayoutDashboard,
  Settings2,
  UserCog,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@campus/api-client';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';

interface NavItem {
  href: string;
  key: string;
  icon: LucideIcon;
  roles?: Role[];
}

const OPERATIONS: NavItem[] = [
  { href: '/', key: 'overview', icon: LayoutDashboard },
  { href: '/tickets', key: 'tickets', icon: ClipboardList },
  { href: '/technicians', key: 'technicians', icon: Wrench },
  { href: '/locations', key: 'locations', icon: Building2 },
  { href: '/reports', key: 'reports', icon: FileBarChart },
];
const ADMIN: NavItem[] = [
  { href: '/configuration', key: 'configuration', icon: Cog, roles: ['ADMIN'] },
  { href: '/users', key: 'users', icon: Users, roles: ['ADMIN'] },
  { href: '/settings', key: 'settings', icon: Settings2, roles: ['ADMIN'] },
  { href: '/tenants', key: 'tenants', icon: CreditCard, roles: ['SUPER_ADMIN'] },
];

/**
 * Primary navigation. It sits on the inline-start edge, so it is on the LEFT in
 * LTR and automatically on the RIGHT in Arabic (flex row + logical borders).
 */
export function Sidebar() {
  const t = useTranslations('nav');
  const tAuth = useTranslations('auth');
  const pathname = usePathname();
  const { hasRole } = useAuth();

  const renderItem = (item: NavItem) => {
    if (item.roles && !hasRole(...item.roles)) return null;
    const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-sidebar-muted transition-colors hover:bg-white/10 hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
            active && 'bg-white/15 text-sidebar-foreground',
          )}
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{t(item.key)}</span>
        </Link>
      </li>
    );
  };

  const adminItems = ADMIN.filter((i) => !i.roles || hasRole(...i.roles));

  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-e border-white/10 bg-sidebar text-sidebar-foreground md:flex">
      <div className="flex h-16 items-center gap-2 px-5">
        {/* Logo is never mirrored */}
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-white/15" aria-hidden>
          <UserCog className="h-4 w-4" />
        </div>
        <span className="text-sm font-semibold leading-tight">{tAuth('title')}</span>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-6" aria-label={t('sectionOperations')}>
        <p className="px-3 pb-2 pt-4 text-xs font-semibold uppercase tracking-wider text-sidebar-muted">{t('sectionOperations')}</p>
        <ul className="grid gap-1">{OPERATIONS.map(renderItem)}</ul>
        {adminItems.length ? (
          <>
            <p className="px-3 pb-2 pt-6 text-xs font-semibold uppercase tracking-wider text-sidebar-muted">{t('sectionAdmin')}</p>
            <ul className="grid gap-1">{ADMIN.map(renderItem)}</ul>
          </>
        ) : null}
      </nav>
    </aside>
  );
}
