'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { HeatmapCell, TrendPoint, WeekHourCell } from '@campus/api-client';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Bdi } from './common';

/** RTL charts: time/value axes are reversed and the Y axis moves to the right edge. */
export function useChartDir() {
  const rtl = useLocale() === 'ar';
  return { rtl, yOrientation: (rtl ? 'right' : 'left') as 'left' | 'right' };
}

const axisTick = { fontSize: 12, fill: 'hsl(var(--muted-foreground))' };

export function CategoryBarChart({ cells }: { cells: HeatmapCell[] }) {
  const f = useFormat();
  const { rtl, yOrientation } = useChartDir();
  const t = useTranslations('overview');
  const data = cells.map((c) => ({ name: f.tr(c.name), total: c.total, open: c.open }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(220, data.length * 36)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, bottom: 4, left: 8, right: 8 }}>
        <CartesianGrid horizontal={false} stroke="hsl(var(--border))" />
        <XAxis type="number" reversed={rtl} tick={axisTick} tickFormatter={(v: number) => f.num(v)} allowDecimals={false} />
        <YAxis type="category" dataKey="name" orientation={yOrientation} width={150} tick={axisTick} />
        <Tooltip formatter={(v: number) => f.num(v)} cursor={{ fill: 'hsl(var(--muted))' }} />
        <Legend formatter={(v: string) => (v === 'total' ? t('total') : t('open'))} />
        <Bar dataKey="total" fill="hsl(var(--primary))" radius={rtl ? [4, 0, 0, 4] : [0, 4, 4, 0]} />
        <Bar dataKey="open" fill="hsl(var(--status-progress))" radius={rtl ? [4, 0, 0, 4] : [0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const f = useFormat();
  const t = useTranslations('overview');
  const { rtl, yOrientation } = useChartDir();
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={points} margin={{ top: 8, bottom: 4, left: 8, right: 8 }}>
        <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
        <XAxis dataKey="day" reversed={rtl} tick={axisTick} tickFormatter={(d: string) => f.dayMonth(d)} minTickGap={24} />
        <YAxis orientation={yOrientation} tick={axisTick} tickFormatter={(v: number) => f.num(v)} allowDecimals={false} width={40} />
        <Tooltip labelFormatter={(d: string) => f.date(d)} formatter={(v: number, name: string) => [f.num(v), name === 'created' ? t('created') : t('resolved')]} />
        <Legend formatter={(v: string) => (v === 'created' ? t('created') : t('resolved'))} />
        <Line type="monotone" dataKey="created" stroke="hsl(var(--status-assigned))" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="resolved" stroke="hsl(var(--status-resolved))" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Building heatmap: tile intensity = total tickets; red ring when SLA breaches exist. */
export function BuildingHeatmap({ cells, onSelect }: { cells: HeatmapCell[]; onSelect?: (id: string) => void }) {
  const f = useFormat();
  const t = useTranslations('overview');
  const max = Math.max(1, ...cells.map((c) => c.total));
  return (
    <ul className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-4">
      {cells.map((c) => {
        const intensity = c.total / max;
        return (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onSelect?.(c.id)}
              className={cn(
                'w-full rounded-md p-3 text-start ring-1 ring-inset transition hover:ring-2 hover:ring-primary',
                c.breached ? 'ring-status-overdue' : 'ring-border',
              )}
              style={{ backgroundColor: `hsl(var(--primary) / ${0.06 + intensity * 0.5})` }}
            >
              <p className={cn('truncate text-sm font-medium', intensity > 0.6 && 'text-primary-foreground')}>
                <Bdi>{f.tr(c.name)}</Bdi>
              </p>
              <p className={cn('tabular mt-1 text-2xl font-semibold', intensity > 0.6 && 'text-primary-foreground')}>{f.num(c.total)}</p>
              <p className={cn('mt-1 flex flex-wrap gap-x-2 text-xs', intensity > 0.6 ? 'text-primary-foreground/90' : 'text-muted-foreground')}>
                <span>
                  {t('open')}: {f.num(c.open)}
                </span>
                <span>
                  {t('critical')}: {f.num(c.critical)}
                </span>
                {c.breached ? (
                  <span className="font-semibold">
                    {t('breached')}: {f.num(c.breached)}
                  </span>
                ) : null}
              </p>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** 7 × 24 grid of ticket counts (weekday × hour). Columns follow reading direction. */
export function WeekHourHeatmap({ cells }: { cells: WeekHourCell[] }) {
  const f = useFormat();
  const tw = useTranslations('weekdays');
  const max = Math.max(1, ...cells.map((c) => c.count));
  const get = (d: number, h: number) => cells.find((c) => c.weekday === d && c.hour === h)?.count ?? 0;
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-0.5 text-xs">
        <thead>
          <tr>
            <th />
            {Array.from({ length: 24 }, (_, h) => (
              <th key={h} className="w-6 text-center font-normal text-muted-foreground">
                {h % 3 === 0 ? f.num(h) : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 7 }, (_, d) => (
            <tr key={d}>
              <th className="pe-2 text-start font-normal text-muted-foreground">{tw(`d${d}`)}</th>
              {Array.from({ length: 24 }, (_, h) => {
                const n = get(d, h);
                return (
                  <td
                    key={h}
                    title={`${tw(`d${d}`)} ${f.num(h)}:00 — ${f.num(n)}`}
                    className="h-6 w-6 rounded-sm"
                    style={{ backgroundColor: n ? `hsl(var(--status-progress) / ${0.15 + (n / max) * 0.85})` : 'hsl(var(--muted))' }}
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
