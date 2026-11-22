'use client';

import type { ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { UseQueryResult } from '@tanstack/react-query';
import { ApiRequestError } from '@campus/api-client';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';
import { Skeleton } from './ui/card';

/**
 * Isolates mixed-direction text, e.g. "القاعة B204" or a French room name inside an
 * Arabic sentence, so the bidi algorithm doesn't reorder neighbours.
 */
export const Bdi = ({ children, className }: { children: ReactNode; className?: string }) => <bdi className={className}>{children}</bdi>;

/** Directional chevrons mirror in RTL ("forward" always points toward the reading end). */
export const ChevronForward = ({ className }: { className?: string }) => <ChevronRight className={cn('flip-rtl', className)} aria-hidden />;
export const ChevronBack = ({ className }: { className?: string }) => <ChevronLeft className={cn('flip-rtl', className)} aria-hidden />;

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function LoadingState({ rows = 4, className }: { rows?: number; className?: string }) {
  const t = useTranslations('common');
  return (
    <div className={cn('grid gap-2', className)} role="status" aria-live="polite">
      <span className="sr-only">{t('loading')}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-4 w-4 animate-spin', className)} aria-hidden />;
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const t = useTranslations('common');
  const message = error instanceof ApiRequestError ? error.message : error instanceof Error ? error.message : String(error);
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-8 text-center', className)}>
      <AlertTriangle className="h-6 w-6 text-destructive" aria-hidden />
      <div>
        <p className="font-medium">{t('errorTitle')}</p>
        <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t('retry')}
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, hint, action, className }: { title?: ReactNode; hint?: ReactNode; action?: ReactNode; className?: string }) {
  const t = useTranslations('common');
  return (
    <div className={cn('flex flex-col items-center gap-2 rounded-lg border border-dashed p-10 text-center', className)}>
      <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden />
      <p className="font-medium">{title ?? t('emptyTitle')}</p>
      <p className="text-sm text-muted-foreground">{hint ?? t('emptyHint')}</p>
      {action}
    </div>
  );
}

/** Renders loading / error / empty states for a query, otherwise the children. */
export function QueryState<T>({
  query,
  isEmpty,
  empty,
  loading,
  children,
}: {
  query: UseQueryResult<T>;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isLoading) return <>{loading ?? <LoadingState />}</>;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) return null;
  if (isEmpty?.(query.data)) return <>{empty ?? <EmptyState />}</>;
  return <>{children(query.data)}</>;
}
