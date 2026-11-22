'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileSpreadsheet, FileText, MailPlus, Send, Trash2 } from 'lucide-react';
import type { Language, ReportScheduleDto, WeekHourCell } from '@campus/api-client';
import { WeekHourHeatmap } from '@/components/charts';
import { Bdi, PageHeader, QueryState, Spinner } from '@/components/common';
import { SeverityBadge } from '@/components/tickets/badges';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { Checkbox } from '@/components/ui/menu';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { cn, isoDate, openBlob } from '@/lib/utils';

const PRESETS = [7, 30, 90] as const;

export default function ReportsPage() {
  const t = useTranslations('reports');
  const tov = useTranslations('overview');
  const tteam = useTranslations('team');
  const tc = useTranslations('common');
  const tlang = useTranslations('lang');
  const f = useFormat();
  const locale = useLocale() as Language;
  const [preset, setPreset] = useState<number | null>(30);
  const [from, setFrom] = useState(isoDate(new Date(Date.now() - 30 * 86400_000)));
  const [to, setTo] = useState(isoDate(new Date()));
  const [language, setLanguage] = useState<Language>(locale);

  const range = useMemo(() => {
    if (preset) return { from: new Date(Date.now() - preset * 86400_000).toISOString(), to: new Date().toISOString() };
    return { from: new Date(`${from}T00:00:00`).toISOString(), to: new Date(`${to}T23:59:59`).toISOString() };
  }, [preset, from, to]);

  const sla = useQuery({ queryKey: ['analytics', 'sla', range], queryFn: () => api.analytics.sla(range) });
  const techs = useQuery({ queryKey: ['analytics', 'technicians', range], queryFn: () => api.analytics.technicians(range) });
  const recurring = useQuery({ queryKey: ['analytics', 'recurring', range], queryFn: () => api.analytics.recurring(range) });
  const weekHour = useQuery({ queryKey: ['analytics', 'heatmap', 'weekday_hour', range], queryFn: () => api.analytics.heatmap('weekday_hour', range) });

  const pdf = useMutation({ mutationFn: async () => openBlob(await api.exports.reportPdf({ ...range, language }), `report-${isoDate(new Date())}.pdf`) });
  const xlsx = useMutation({ mutationFn: async () => openBlob(await api.exports.ticketsXlsx({ from: range.from, to: range.to, language }), `tickets-${isoDate(new Date())}.xlsx`) });

  return (
    <>
      <PageHeader title={t('title')} />

      <Card className="mb-6">
        <CardContent className="flex flex-wrap items-end gap-4 p-5">
          <fieldset className="flex gap-1" aria-label={t('range')}>
            {PRESETS.map((p) => (
              <Button key={p} size="sm" variant={preset === p ? 'default' : 'outline'} onClick={() => setPreset(p)}>
                {t(`last${p}` as 'last7')}
              </Button>
            ))}
          </fieldset>
          <Field label={tc('from')} htmlFor="r-from">
            <Input id="r-from" type="date" value={from} onChange={(e) => (setFrom(e.target.value), setPreset(null))} />
          </Field>
          <Field label={tc('to')} htmlFor="r-to">
            <Input id="r-to" type="date" value={to} onChange={(e) => (setTo(e.target.value), setPreset(null))} />
          </Field>
          <Field label={t('outputLanguage')} htmlFor="r-lang">
            <Select id="r-lang" className="w-40" value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              {(['ar', 'fr', 'en'] as const).map((l) => (
                <option key={l} value={l}>
                  {tlang(l)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="ms-auto flex gap-2">
            <Button onClick={() => pdf.mutate()} disabled={pdf.isPending}>
              {pdf.isPending ? <Spinner /> : <FileText aria-hidden />}
              {t('exportPdf')}
            </Button>
            <Button variant="outline" onClick={() => xlsx.mutate()} disabled={xlsx.isPending}>
              {xlsx.isPending ? <Spinner /> : <FileSpreadsheet aria-hidden />}
              {t('exportExcel')}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('sla')}</CardTitle>
          </CardHeader>
          <CardContent>
            <QueryState query={sla} isEmpty={(d) => !d.rows.length}>
              {(d) => (
                <Table>
                  <THead>
                    <TR>
                      <TH>{tc('category')}</TH>
                      <TH>{tc('severity')}</TH>
                      <TH>{t('count')}</TH>
                      <TH>{t('onTime')}</TH>
                      <TH>{t('compliance')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {d.rows.map((r) => (
                      <TR key={`${r.categoryId}-${r.severity}`}>
                        <TD>
                          <Bdi>{f.tr(r.name)}</Bdi>
                        </TD>
                        <TD>
                          <SeverityBadge severity={r.severity} />
                        </TD>
                        <TD className="tabular">{f.num(r.resolved)}</TD>
                        <TD className="tabular">{f.num(r.onTime)}</TD>
                        <TD className={cn('tabular font-medium', (r.compliancePct ?? 100) < 80 ? 'text-status-overdue-fg' : 'text-status-closed-fg')}>{f.pct(r.compliancePct)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </QueryState>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('technicians')}</CardTitle>
          </CardHeader>
          <CardContent>
            <QueryState query={techs} isEmpty={(d) => !d.technicians.length}>
              {(d) => (
                <Table>
                  <THead>
                    <TR>
                      <TH>{tc('name')}</TH>
                      <TH>{t('count')}</TH>
                      <TH>{tov('avgResolution')}</TH>
                      <TH>{tteam('avgRating')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {d.technicians.map((x) => (
                      <TR key={x.id}>
                        <TD>
                          <Bdi>{x.fullName}</Bdi>
                        </TD>
                        <TD className="tabular">
                          {f.num(x.resolved)} / {f.num(x.assigned)}
                        </TD>
                        <TD className="tabular">{f.minutes(x.avgResolutionMinutes)}</TD>
                        <TD className="tabular">{x.avgRating != null ? `${f.num(x.avgRating, { maximumFractionDigits: 1 })} / ${f.num(5)}` : '—'}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </QueryState>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('recurring')}</CardTitle>
          </CardHeader>
          <CardContent>
            <QueryState query={recurring} isEmpty={(d) => !d.items.length}>
              {(d) => (
                <Table>
                  <THead>
                    <TR>
                      <TH>{tc('room')}</TH>
                      <TH>{tc('building')}</TH>
                      <TH>{tc('category')}</TH>
                      <TH>{t('count')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {d.items.map((r) => (
                      <TR key={`${r.roomId}-${r.categoryId}`}>
                        <TD>
                          {/* "القاعة B204"-style mixed text */}
                          <Bdi>{r.roomCode}</Bdi> · <Bdi>{f.tr(r.roomName)}</Bdi>
                        </TD>
                        <TD>
                          <Bdi>{f.tr(r.buildingName)}</Bdi>
                        </TD>
                        <TD>
                          <Bdi>{f.tr(r.categoryName)}</Bdi>
                        </TD>
                        <TD className="tabular font-semibold">{f.num(r.count)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </QueryState>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('weekdayHeat')}</CardTitle>
          </CardHeader>
          <CardContent>
            <QueryState query={weekHour} loading={<Skeleton className="h-48" />}>
              {(d) => <WeekHourHeatmap cells={d.cells as WeekHourCell[]} />}
            </QueryState>
          </CardContent>
        </Card>
      </div>

      <Schedules />
    </>
  );
}

function Schedules() {
  const t = useTranslations('reports');
  const tc = useTranslations('common');
  const tw = useTranslations('weekdays');
  const tlang = useTranslations('lang');
  const f = useFormat();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['report-schedules'], queryFn: () => api.reportSchedules.list() });
  const [edit, setEdit] = useState<Partial<ReportScheduleDto> & { recipientsText?: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['report-schedules'] });
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: edit!.name!,
        recipients: (edit!.recipientsText ?? '').split(/[,;\s]+/).filter(Boolean),
        language: edit!.language!,
        dayOfWeek: Number(edit!.dayOfWeek),
        hour: Number(edit!.hour),
        periodDays: Number(edit!.periodDays ?? 7),
        filters: {},
        enabled: edit!.enabled ?? true,
      };
      return edit!.id ? api.reportSchedules.update(edit!.id, body) : api.reportSchedules.create(body);
    },
    onSuccess: () => {
      setEdit(null);
      toast.success(tc('saved'));
      void refresh();
    },
  });
  const del = useMutation({ mutationFn: (id: string) => api.reportSchedules.remove(id), onSuccess: () => void refresh() });
  const run = useMutation({ mutationFn: (id: string) => api.reportSchedules.runNow(id), onSuccess: () => toast.success(t('queued')) });

  return (
    <Card className="mt-6">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>{t('schedules')}</CardTitle>
        <Button size="sm" onClick={() => setEdit({ language: 'fr', dayOfWeek: 0, hour: 8, periodDays: 7, enabled: true, recipientsText: '' })}>
          <MailPlus aria-hidden />
          {t('newSchedule')}
        </Button>
      </CardHeader>
      <CardContent>
        <QueryState query={list} isEmpty={(d) => !d.length}>
          {(rows) => (
            <Table>
              <THead>
                <TR>
                  <TH>{tc('name')}</TH>
                  <TH>{t('recipients')}</TH>
                  <TH>{t('dayOfWeek')}</TH>
                  <TH>{tc('language')}</TH>
                  <TH>{t('lastRun')}</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {rows.map((s) => (
                  <TR key={s.id} className={cn(!s.enabled && 'opacity-60')}>
                    <TD className="font-medium">
                      <Bdi>{s.name}</Bdi>
                    </TD>
                    <TD className="max-w-xs truncate text-sm" dir="ltr">
                      {s.recipients.join(', ')}
                    </TD>
                    <TD>
                      {tw(`d${s.dayOfWeek}`)} · <span className="tabular">{f.num(s.hour)}:{f.num(0, { minimumIntegerDigits: 2 })}</span>
                    </TD>
                    <TD>{tlang(s.language)}</TD>
                    <TD>{s.lastRunAt ? f.dateTime(s.lastRunAt) : t('never')}</TD>
                    <TD className="whitespace-nowrap text-end">
                      <Button size="sm" variant="outline" onClick={() => run.mutate(s.id)} disabled={run.isPending}>
                        <Send className="flip-rtl" aria-hidden />
                        {t('runNow')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEdit({ ...s, recipientsText: s.recipients.join(', ') })}>
                        {tc('edit')}
                      </Button>
                      <Button size="icon" variant="ghost" aria-label={tc('delete')} onClick={() => del.mutate(s.id)}>
                        <Trash2 aria-hidden />
                      </Button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </QueryState>
      </CardContent>

      <Dialog open={!!edit} onOpenChange={(v) => !v && setEdit(null)}>
        <DialogContent>
          {edit ? (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
              }}
            >
              <DialogHeader>
                <DialogTitle>{edit.id ? tc('edit') : t('newSchedule')}</DialogTitle>
              </DialogHeader>
              <Field label={tc('name')} htmlFor="sc-name">
                <Input id="sc-name" required value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              </Field>
              <Field label={t('recipients')} htmlFor="sc-to" hint={t('recipientsHint')}>
                <Input id="sc-to" dir="ltr" required value={edit.recipientsText ?? ''} onChange={(e) => setEdit({ ...edit, recipientsText: e.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('dayOfWeek')} htmlFor="sc-dow">
                  <Select id="sc-dow" value={edit.dayOfWeek} onChange={(e) => setEdit({ ...edit, dayOfWeek: Number(e.target.value) })}>
                    {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                      <option key={d} value={d}>
                        {tw(`d${d}`)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('hour')} htmlFor="sc-h">
                  <Select id="sc-h" value={edit.hour} onChange={(e) => setEdit({ ...edit, hour: Number(e.target.value) })}>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {f.num(h)}:{f.num(0, { minimumIntegerDigits: 2 })}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={tc('language')} htmlFor="sc-lang">
                  <Select id="sc-lang" value={edit.language} onChange={(e) => setEdit({ ...edit, language: e.target.value as Language })}>
                    {(['ar', 'fr', 'en'] as const).map((l) => (
                      <option key={l} value={l}>
                        {tlang(l)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('period')} htmlFor="sc-p">
                  <Input id="sc-p" type="number" min={1} max={92} value={edit.periodDays ?? 7} onChange={(e) => setEdit({ ...edit, periodDays: Number(e.target.value) })} />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={edit.enabled ?? true} onCheckedChange={(v) => setEdit({ ...edit, enabled: v === true })} />
                {tc('enabled')}
              </label>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEdit(null)}>
                  {tc('cancel')}
                </Button>
                <Button type="submit" disabled={save.isPending}>
                  {tc('save')}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
