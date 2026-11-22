'use client';

import { useEffect, useState } from 'react';
import { AlarmClock, PauseCircle, TimerOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Severity, TicketStatus } from '@campus/api-client';
import { Badge } from '@/components/ui/card';
import { useFormat } from '@/lib/format';
import { SEVERITY_TONE, STATUS_DOT, STATUS_TONE } from '@/lib/status';
import { cn } from '@/lib/utils';

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  const t = useTranslations('domain.status');
  return (
    <Badge className={cn(STATUS_TONE[status], className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_DOT[status])} aria-hidden />
      {t(status)}
    </Badge>
  );
}

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  const t = useTranslations('domain.severity');
  return <Badge className={cn(SEVERITY_TONE[severity], className)}>{t(severity)}</Badge>;
}

/** Re-render every 30 s so countdowns stay live without refetching. */
function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const CLOSED: TicketStatus[] = ['RESOLVED', 'CLOSED', 'CANCELLED', 'DUPLICATE'];

/**
 * SLA countdown: neutral → amber in the last 25% → red when breached/overdue.
 * Hidden once the ticket is resolved/closed; "paused" while ON_HOLD.
 */
export function SlaBadge({
  dueAt,
  breachedAt,
  status,
  createdAt,
  className,
}: {
  dueAt?: string | null;
  breachedAt?: string | null;
  status: TicketStatus;
  createdAt?: string;
  className?: string;
}) {
  const t = useTranslations('tickets');
  const f = useFormat();
  const now = useNow();
  if (CLOSED.includes(status)) return null;
  if (status === 'ON_HOLD')
    return (
      <Badge className={cn('bg-status-hold/10 text-status-hold-fg ring-status-hold/30', className)}>
        <PauseCircle className="h-3 w-3" aria-hidden />
        {t('paused')}
      </Badge>
    );
  if (!dueAt)
    return (
      <Badge className={cn('bg-muted text-muted-foreground', className)}>
        <TimerOff className="h-3 w-3" aria-hidden />
        {t('noSla')}
      </Badge>
    );
  const due = new Date(dueAt).getTime();
  const left = due - now;
  const overdue = left < 0 || !!breachedAt;
  const total = createdAt ? due - new Date(createdAt).getTime() : 0;
  const warning = !overdue && total > 0 && left / total < 0.25;
  return (
    <Badge
      className={cn(
        'tabular',
        overdue
          ? // dark red fill + white text (≈7:1) in light mode; pale red + black in dark mode
            'bg-status-overdue-fg text-white ring-status-overdue dark:text-black'
          : warning
            ? 'bg-status-progress/15 text-status-progress-fg ring-status-progress/40'
            : 'bg-muted text-muted-foreground',
        className,
      )}
      title={f.dateTime(dueAt)}
    >
      <AlarmClock className="h-3 w-3" aria-hidden />
      {overdue ? (left < 0 ? t('overdueBy', { time: f.duration(left) }) : t('breached')) : t('dueIn', { time: f.duration(left) })}
    </Badge>
  );
}
