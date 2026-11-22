'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, Globe, LogOut, Monitor, Moon, Search, Sun, UserRound } from 'lucide-react';
import { SUPPORTED_LANGUAGES, type Lang } from '@campus/i18n';
import { api, tenantOverride } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { setLocaleCookie } from '@/lib/locale';
import { useRealtime } from '@/lib/realtime';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';
import { Input } from '../ui/form';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../ui/menu';
import { Bdi, EmptyState, ErrorState, LoadingState } from '../common';

export function Topbar() {
  const t = useTranslations('common');
  const router = useRouter();
  const [q, setQ] = useState('');
  const acting = tenantOverride.get();
  const tt = useTranslations('tenants');

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    router.push(`/tickets?view=table&search=${encodeURIComponent(q.trim())}`);
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/95 px-6 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <form onSubmit={onSearch} role="search" className="relative w-full max-w-md">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('search')}
          className="ps-9"
        />
      </form>
      {acting ? (
        <button
          type="button"
          onClick={() => {
            tenantOverride.set(null);
            window.location.reload();
          }}
          className="rounded-full bg-status-progress/15 px-3 py-1 text-xs font-medium text-status-progress-fg ring-1 ring-status-progress/30"
          title={tt('stopActing')}
        >
          {tt('actingAs', { name: acting.name })}
        </button>
      ) : null}
      <div className="ms-auto flex items-center gap-1">
        <LiveIndicator />
        <LanguageSwitcher />
        <ThemeSwitcher />
        <NotificationsBell />
        <UserMenu />
      </div>
    </header>
  );
}

function LiveIndicator() {
  const t = useTranslations('topbar');
  const { connected } = useRealtime();
  return (
    <span className="me-2 hidden items-center gap-1.5 text-xs text-muted-foreground lg:inline-flex" aria-live="polite">
      <span className={cn('h-2 w-2 rounded-full', connected ? 'bg-status-closed' : 'bg-status-new')} aria-hidden />
      {connected ? t('live') : t('offline')}
    </span>
  );
}

export function LanguageSwitcher() {
  const t = useTranslations('lang');
  const tc = useTranslations('common');
  const locale = useLocale() as Lang;
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={tc('language')}>
          <Globe aria-hidden />
          <span className="hidden sm:inline">{t(locale)}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {SUPPORTED_LANGUAGES.map((l) => (
          <DropdownMenuItem
            key={l}
            lang={l}
            dir={l === 'ar' ? 'rtl' : 'ltr'}
            onSelect={() => {
              setLocaleCookie(l);
              router.refresh();
            }}
          >
            <Check className={cn(l === locale ? 'opacity-100' : 'opacity-0')} aria-hidden />
            {t(l)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ThemeSwitcher() {
  const t = useTranslations('common');
  const { theme, setTheme } = useTheme();
  const opts = [
    { v: 'light', icon: Sun, label: t('lightMode') },
    { v: 'dark', icon: Moon, label: t('darkMode') },
    { v: 'system', icon: Monitor, label: t('systemMode') },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('theme')}>
          <Sun className="dark:hidden" aria-hidden />
          <Moon className="hidden dark:block" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {opts.map((o) => (
          <DropdownMenuItem key={o.v} onSelect={() => setTheme(o.v)}>
            <o.icon aria-hidden />
            {o.label}
            {theme === o.v ? <Check className="ms-auto" aria-hidden /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NotificationsBell() {
  const t = useTranslations('topbar');
  const f = useFormat();
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const count = useQuery({ queryKey: ['notifications', 'count'], queryFn: () => api.notifications.unreadCount(), refetchInterval: 60_000 });
  const list = useQuery({ queryKey: ['notifications', 'list'], queryFn: () => api.notifications.list({ pageSize: 15 }), enabled: open });
  const readAll = useMutation({ mutationFn: () => api.notifications.readAll(), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const read = useMutation({ mutationFn: (id: string) => api.notifications.read(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const unread = count.data?.count ?? 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`${t('notifications')} (${unread})`} className="relative">
          <Bell aria-hidden />
          {unread > 0 ? (
            <span className="absolute -top-0.5 end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-overdue-fg px-1 text-[10px] font-bold text-white dark:text-black">
              {f.num(Math.min(unread, 99))}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">{t('notifications')}</p>
          <Button variant="link" size="sm" onClick={() => readAll.mutate()} disabled={!unread}>
            {t('markAllRead')}
          </Button>
        </div>
        <div className="max-h-96 overflow-y-auto p-2">
          {list.isLoading ? (
            <LoadingState rows={3} />
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={() => list.refetch()} />
          ) : !list.data?.items.length ? (
            <EmptyState title={t('noNotifications')} hint=" " className="border-0 p-6" />
          ) : (
            <ul className="grid gap-1">
              {list.data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.readAt) read.mutate(n.id);
                      setOpen(false);
                      if (n.ticketId) router.push(`/tickets?ticket=${n.ticketId}`);
                    }}
                    className={cn('w-full rounded-md p-2 text-start hover:bg-accent', !n.readAt && 'bg-primary/5')}
                  >
                    <p className="text-sm font-medium">
                      <Bdi>{n.title}</Bdi>
                    </p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      <Bdi>{n.body}</Bdi>
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{f.dateTime(n.createdAt)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function UserMenu() {
  const t = useTranslations('common');
  const tr = useTranslations('domain.role');
  const ts = useTranslations('settings');
  const tt = useTranslations('topbar');
  const { user, logout } = useAuth();
  const router = useRouter();
  if (!user) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={tt('userMenu')} className="gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-hidden>
            {user.fullName.trim().charAt(0).toUpperCase()}
          </span>
          <span className="hidden max-w-[10rem] truncate text-start lg:block">
            <Bdi>{user.fullName}</Bdi>
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <Bdi>{user.email}</Bdi>
          <span className="block font-normal">{tr(user.role)}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push('/settings#profile')}>
          <UserRound aria-hidden />
          {ts('myProfile')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void logout()}>
          <LogOut className="flip-rtl" aria-hidden />
          {t('logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
