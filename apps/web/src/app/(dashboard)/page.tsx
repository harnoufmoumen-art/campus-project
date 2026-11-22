'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { AlarmClock, CheckCircle2, FolderOpen, Gauge, Timer } from 'lucide-react';
import type { HeatmapCell } from '@campus/api-client';
import { BuildingHeatmap, CategoryBarChart, TrendChart } from '@/components/charts';
import { Bdi, ChevronForward, EmptyState, ErrorState, PageHeader, QueryState } from '@/components/common';
import { SeverityBadge, SlaBadge, StatusBadge } from '@/components/tickets/badges';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from '@/components/ui/card';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { cn } from '@/lib/utils';

export default function OverviewPage() {
  const t = useTranslations('overview');
  const tn = useTranslations('nav');
  const f = useFormat();
  const router = useRouter();

  const overview = useQuery({ queryKey: ['analytics', 'overview'], queryFn: () => api.analytics.overview() });
  const trend = useQuery({ queryKey: ['analytics', 'trend'], queryFn: () => api.analytics.trend() });
  const byCategory = useQuery({ queryKey: ['analytics', 'heatmap', 'category'], queryFn: () => api.analytics.heatmap('category') });
  const byBuilding = useQuery({ queryKey: ['analytics', 'heatmap', 'building'], queryFn: () => api.analytics.heatmap('building') });

  const kpis = [
    { key: 'open', icon: FolderOpen, value: overview.data && f.num(overview.data.open), tone: 'text-status-assigned-fg' },
    { key: 'overdue', icon: AlarmClock, value: overview.data && f.num(overview.data.overdue), tone: 'text-status-overdue-fg', alert: (overview.data?.overdue ?? 0) > 0 },
    { key: 'resolvedToday', icon: CheckCircle2, value: overview.data && f.num(overview.data.resolvedToday), tone: 'text-status-resolved-fg' },
    { key: 'avgResolution', icon: Timer, value: overview.data && f.minutes(overview.data.avgResolutionMinutes), tone: 'text-foreground' },
    { key: 'slaCompliance', icon: Gauge, value: overview.data && f.pct(overview.data.slaCompliancePct), tone: 'text-status-closed-fg' },
  ];

  return (
    <>
      <PageHeader title={tn('overview')} description={t('last30Days')} />

      {overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => overview.refetch()} className="mb-6" />
      ) : (
        <section className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label={tn('overview')}>
          {kpis.map((k) => (
            <Card key={k.key} className={cn(k.alert && 'border-status-overdue/60')}>
              <CardContent className="flex items-start justify-between gap-3 p-5">
                <div>
                  <p className="text-sm text-muted-foreground">{t(k.key)}</p>
                  {overview.isLoading ? (
                    <Skeleton className="mt-2 h-8 w-20" />
                  ) : (
                    <p className={cn('tabular mt-1 text-3xl font-semibold', k.tone)}>{k.value}</p>
                  )}
                </div>
                <k.icon className={cn('h-5 w-5', k.tone)} aria-hidden />
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t('trend')}</CardTitle>
            <CardDescription>{t('last30Days')}</CardDescription>
          </CardHeader>
          <CardContent>
            <QueryState query={trend} isEmpty={(d) => !d.points.length} loading={<Skeleton className="h-64 w-full" />}>
              {(d) => <TrendChart points={d.points} />}
            </QueryState>
          </CardContent>
        </Card>

        <LiveFeed />

        <Card className="xl:col-span-1">
          <CardHeader>
            <CardTitle>{t('byCategory')}</CardTitle>
          </CardHeader>
          <CardContent>
            <QueryState query={byCategory} isEmpty={(d) => !d.cells.length} loading={<Skeleton className="h-64 w-full" />}>
              {(d) => <CategoryBarChart cells={d.cells as HeatmapCell[]} />}
            </QueryState>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t('heatmap')}</CardTitle>
          </CardHeader>
          <CardContent>
            <QueryState query={byBuilding} isEmpty={(d) => !d.cells.length} loading={<Skeleton className="h-48 w-full" />}>
              {(d) => <BuildingHeatmap cells={d.cells as HeatmapCell[]} onSelect={(id) => router.push(`/tickets?view=table&buildingId=${id}`)} />}
            </QueryState>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

/** Latest tickets; refreshed live through the Socket.IO provider (it invalidates ['tickets']). */
function LiveFeed() {
  const t = useTranslations('overview');
  const tt = useTranslations('topbar');
  const f = useFormat();
  const { connected } = useRealtime();
  const latest = useQuery({
    queryKey: ['tickets', 'latest'],
    queryFn: () => api.tickets.list({ sort: '-createdAt', pageSize: 8 }),
  });
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>{t('liveFeed')}</CardTitle>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn('h-2 w-2 rounded-full', connected ? 'animate-pulse bg-status-closed' : 'bg-status-new')} aria-hidden />
          {connected ? tt('live') : tt('offline')}
        </span>
      </CardHeader>
      <CardContent>
        {latest.isLoading ? (
          <div className="grid gap-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : latest.isError ? (
          <ErrorState error={latest.error} onRetry={() => latest.refetch()} />
        ) : !latest.data?.items.length ? (
          <EmptyState title={t('liveFeedEmpty')} hint=" " />
        ) : (
          <ul className="divide-y" aria-live="polite">
            {latest.data.items.map((tk) => (
              <li key={tk.id}>
                <Link href={`/tickets?ticket=${tk.id}`} className="flex items-center gap-3 py-2.5 hover:bg-muted/40">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      <span className="tabular text-muted-foreground">#{f.num(tk.number, { useGrouping: false })}</span> <Bdi>{tk.title}</Bdi>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={tk.status} />
                      <SeverityBadge severity={tk.severity} />
                      <SlaBadge status={tk.status} dueAt={tk.resolutionDueAt} breachedAt={tk.slaBreachedAt} createdAt={tk.createdAt} />
                    </div>
                  </div>
                  <ChevronForward className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
