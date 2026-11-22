'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Plus, Repeat, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ShiftWithUser, UserWithSkills } from '@campus/api-client';
import { Bdi, ChevronBack, ChevronForward, EmptyState, PageHeader, QueryState, Spinner } from '@/components/common';
import { useCategories, useTeams, useTechnicians } from '@/components/tickets/lookups';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { Checkbox, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/menu';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { cn, isoDate } from '@/lib/utils';

export default function TechniciansPage() {
  const t = useTranslations('team');
  return (
    <>
      <PageHeader title={t('title')} />
      <Tabs defaultValue="technicians">
        <TabsList>
          <TabsTrigger value="technicians">{t('technicians')}</TabsTrigger>
          <TabsTrigger value="shifts">{t('shifts')}</TabsTrigger>
          <TabsTrigger value="teams">{t('teams')}</TabsTrigger>
        </TabsList>
        <TabsContent value="technicians">
          <TechniciansTab />
        </TabsContent>
        <TabsContent value="shifts">
          <ShiftsCalendar />
        </TabsContent>
        <TabsContent value="teams">
          <TeamsTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

// ───────────────────────── Technicians: skills + workload ─────────────────────────

function TechniciansTab() {
  const t = useTranslations('team');
  const tc = useTranslations('common');
  const f = useFormat();
  const techs = useTechnicians();
  const stats = useQuery({ queryKey: ['analytics', 'technicians'], queryFn: () => api.analytics.technicians() });
  const categories = useCategories();
  const [skillFor, setSkillFor] = useState<UserWithSkills | null>(null);
  const byId = new Map(stats.data?.technicians.map((s) => [s.id, s]));
  const maxLoad = Math.max(5, ...(stats.data?.technicians.map((s) => s.openWorkload) ?? [0]));
  const catName = (id: string) => {
    const c = categories.data?.find((x) => x.id === id);
    return c ? f.tr(c.name) : '…';
  };

  return (
    <QueryState query={techs} isEmpty={(d) => !d.length}>
      {(list) => (
        <>
          <Table>
            <THead>
              <TR>
                <TH>{tc('name')}</TH>
                <TH>{t('skills')}</TH>
                <TH>{t('workload')}</TH>
                <TH>{t('resolved30')}</TH>
                <TH>{t('avgRating')}</TH>
                <TH>
                  <span className="sr-only">{tc('actions')}</span>
                </TH>
              </TR>
            </THead>
            <TBody>
              {list.map((u) => {
                const s = byId.get(u.id);
                const load = s?.openWorkload ?? 0;
                return (
                  <TR key={u.id}>
                    <TD>
                      <p className="font-medium">
                        <Bdi>{u.fullName}</Bdi>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <Bdi>{u.email}</Bdi>
                      </p>
                    </TD>
                    <TD>
                      <div className="flex max-w-md flex-wrap gap-1">
                        {u.skills?.length ? (
                          u.skills.map((sk) => (
                            <Badge key={sk.id} className="bg-accent text-accent-foreground">
                              <Bdi>{catName(sk.categoryId)}</Bdi>
                              <span className="tabular text-muted-foreground">· {f.num(sk.level)}</span>
                            </Badge>
                          ))
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </div>
                    </TD>
                    <TD className="w-48">
                      {/* Workload bar grows from the inline start (right edge in Arabic). */}
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={maxLoad} aria-valuenow={load}>
                          <div
                            className={cn('h-full rounded-full', load >= maxLoad * 0.8 ? 'bg-status-overdue' : load >= maxLoad * 0.5 ? 'bg-status-progress' : 'bg-status-closed')}
                            style={{ width: `${(load / maxLoad) * 100}%` }}
                          />
                        </div>
                        <span className="tabular w-16 text-xs">{t('openTickets', { count: f.num(load) })}</span>
                      </div>
                    </TD>
                    <TD className="tabular">{f.num(s?.resolved ?? 0)}</TD>
                    <TD className="tabular">{s?.avgRating != null ? f.num(s.avgRating, { maximumFractionDigits: 1 }) : '—'}</TD>
                    <TD className="text-end">
                      <Button variant="outline" size="sm" onClick={() => setSkillFor(u)}>
                        <Plus aria-hidden />
                        {t('addSkill')}
                      </Button>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <SkillsDialog user={skillFor} onClose={() => setSkillFor(null)} />
        </>
      )}
    </QueryState>
  );
}

function SkillsDialog({ user, onClose }: { user: UserWithSkills | null; onClose: () => void }) {
  const t = useTranslations('team');
  const tc = useTranslations('common');
  const f = useFormat();
  const qc = useQueryClient();
  const categories = useCategories();
  const [categoryId, setCategoryId] = useState('');
  const [level, setLevel] = useState(3);
  const refresh = () => qc.invalidateQueries({ queryKey: ['users'] });
  const add = useMutation({ mutationFn: () => api.skills.create({ userId: user!.id, categoryId, level }), onSuccess: () => void refresh() });
  const upd = useMutation({ mutationFn: (v: { id: string; level: number }) => api.skills.update(v.id, v.level), onSuccess: () => void refresh() });
  const del = useMutation({ mutationFn: (id: string) => api.skills.remove(id), onSuccess: () => void refresh() });
  const current = useTechnicians().data?.find((u) => u.id === user?.id) ?? user;

  return (
    <Dialog open={!!user} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t('skills')} — <Bdi>{user?.fullName}</Bdi>
          </DialogTitle>
        </DialogHeader>
        <ul className="grid gap-2">
          {current?.skills?.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <span className="flex-1">
                <Bdi>{f.tr(categories.data?.find((c) => c.id === s.categoryId)?.name)}</Bdi>
              </span>
              <Select aria-label={tc('level')} className="w-20" value={s.level} onChange={(e) => upd.mutate({ id: s.id, level: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((l) => (
                  <option key={l} value={l}>
                    {f.num(l)}
                  </option>
                ))}
              </Select>
              <Button variant="ghost" size="icon" aria-label={tc('delete')} onClick={() => del.mutate(s.id)}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="flex items-end gap-2 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (categoryId) add.mutate();
          }}
        >
          <Field label={tc('category')} htmlFor="sk-cat" className="flex-1">
            <Select id="sk-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
              <option value="" />
              {categories.data
                ?.filter((c) => !current?.skills?.some((s) => s.categoryId === c.id))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {f.tr(c.name)}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={tc('level')} htmlFor="sk-level">
            <Select id="sk-level" className="w-20" value={level} onChange={(e) => setLevel(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((l) => (
                <option key={l} value={l}>
                  {f.num(l)}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" disabled={!categoryId || add.isPending}>
            {tc('add')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── Shifts: weekly calendar ─────────────────────────

const startOfWeek = (d: Date) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - x.getUTCDay()); // Sunday-first (common in Arabic-speaking countries)
  return x;
};

function ShiftsCalendar() {
  const t = useTranslations('team');
  const tw = useTranslations('weekdays');
  const tc = useTranslations('common');
  const f = useFormat();
  const qc = useQueryClient();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [addOpen, setAddOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(weekStart.getTime() + i * 86400_000)), [weekStart]);
  const weekEnd = new Date(weekStart.getTime() + 7 * 86400_000);
  const techs = useTechnicians();
  const shifts = useQuery({
    queryKey: ['shifts', isoDate(weekStart)],
    queryFn: () => api.shifts.list({ from: weekStart.toISOString(), to: weekEnd.toISOString(), pageSize: 200 }),
  });
  const del = useMutation({ mutationFn: (id: string) => api.shifts.remove(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['shifts'] }) });

  const cell = (userId: string, day: Date) =>
    (shifts.data?.items ?? []).filter(
      (s: ShiftWithUser) => s.userId === userId && new Date(s.startsAt) < new Date(day.getTime() + 86400_000) && new Date(s.endsAt) > day,
    );
  const today = isoDate(new Date());

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label={tc('previous')} onClick={() => setWeekStart(new Date(weekStart.getTime() - 7 * 86400_000))}>
            <ChevronBack />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setWeekStart(startOfWeek(new Date()))}>
            {t('today')}
          </Button>
          <Button variant="outline" size="icon" aria-label={tc('next')} onClick={() => setWeekStart(new Date(weekStart.getTime() + 7 * 86400_000))}>
            <ChevronForward />
          </Button>
          <CardTitle className="ms-2">{t('week', { date: f.date(weekStart) })}</CardTitle>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setBulkOpen(true)}>
            <Repeat aria-hidden />
            {t('bulkShifts')}
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <CalendarPlus aria-hidden />
            {t('addShift')}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <QueryState query={techs} isEmpty={(d) => !d.length}>
          {(list) => (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] table-fixed border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="w-48 border-b p-2 text-start font-medium text-muted-foreground">{t('technicians')}</th>
                    {days.map((d) => (
                      <th key={d.toISOString()} className={cn('border-b p-2 text-start font-medium', isoDate(d) === today && 'text-primary')}>
                        <span className="block text-xs text-muted-foreground">{tw(`d${d.getUTCDay()}`)}</span>
                        {f.dayMonth(d)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((u) => (
                    <tr key={u.id} className="border-b last:border-0">
                      <td className="p-2 font-medium">
                        <Bdi>{u.fullName}</Bdi>
                      </td>
                      {days.map((d) => (
                        <td key={d.toISOString()} className={cn('p-1 align-top', isoDate(d) === today && 'bg-primary/5')}>
                          {cell(u.id, d).map((s) => (
                            <div key={s.id} className="group mb-1 flex items-center justify-between rounded bg-status-assigned/15 px-1.5 py-1 text-xs text-status-assigned-fg">
                              <span className="tabular">
                                {f.time(s.startsAt)}–{f.time(s.endsAt)}
                              </span>
                              <button type="button" className="opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={tc('delete')} onClick={() => del.mutate(s.id)}>
                                <Trash2 className="h-3 w-3" aria-hidden />
                              </button>
                            </div>
                          ))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {shifts.isSuccess && !shifts.data.items.length ? <p className="p-4 text-center text-sm text-muted-foreground">{t('noShifts')}</p> : null}
              {shifts.isLoading ? <Spinner className="m-4" /> : null}
            </div>
          )}
        </QueryState>
      </CardContent>
      <AddShiftDialog open={addOpen} onOpenChange={setAddOpen} />
      <BulkShiftDialog open={bulkOpen} onOpenChange={setBulkOpen} />
    </Card>
  );
}

function AddShiftDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const t = useTranslations('team');
  const tc = useTranslations('common');
  const qc = useQueryClient();
  const techs = useTechnicians();
  const [userId, setUserId] = useState('');
  const [date, setDate] = useState(isoDate(new Date()));
  const [start, setStart] = useState('07:00');
  const [end, setEnd] = useState('15:00');
  const create = useMutation({
    mutationFn: () => {
      const s = new Date(`${date}T${start}`);
      let e = new Date(`${date}T${end}`);
      if (e <= s) e = new Date(e.getTime() + 86400_000);
      return api.shifts.create({ userId, startsAt: s.toISOString(), endsAt: e.toISOString() });
    },
    onSuccess: () => {
      onOpenChange(false);
      void qc.invalidateQueries({ queryKey: ['shifts'] });
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('addShift')}</DialogTitle>
          </DialogHeader>
          <Field label={t('technicians')} htmlFor="sh-u">
            <Select id="sh-u" required value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="" />
              {techs.data?.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t('date')} htmlFor="sh-d">
              <Input id="sh-d" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={t('startTime')} htmlFor="sh-s">
              <Input id="sh-s" type="time" required value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label={t('endTime')} htmlFor="sh-e">
              <Input id="sh-e" type="time" required value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tc('cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending || !userId}>
              {tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BulkShiftDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const t = useTranslations('team');
  const tw = useTranslations('weekdays');
  const tc = useTranslations('common');
  const f = useFormat();
  const qc = useQueryClient();
  const techs = useTechnicians();
  const [users, setUsers] = useState<string[]>([]);
  const [from, setFrom] = useState(isoDate(new Date()));
  const [to, setTo] = useState(isoDate(new Date(Date.now() + 27 * 86400_000)));
  const [start, setStart] = useState('07:00');
  const [end, setEnd] = useState('15:00');
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const bulk = useMutation({
    mutationFn: () => api.shifts.bulk({ userIds: users, fromDate: from, toDate: to, startTime: start, endTime: end, weekdays }),
    onSuccess: (r) => {
      onOpenChange(false);
      void qc.invalidateQueries({ queryKey: ['shifts'] });
      toast.success(t('shiftsCreated', { count: f.num(r.created) }));
    },
  });
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            bulk.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('bulkShifts')}</DialogTitle>
          </DialogHeader>
          <fieldset className="grid max-h-40 gap-1 overflow-y-auto rounded-md border p-2">
            <legend className="px-1 text-sm font-medium">{t('technicians')}</legend>
            {techs.data?.map((u) => (
              <label key={u.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={users.includes(u.id)} onCheckedChange={() => setUsers(toggle(users, u.id))} />
                <Bdi>{u.fullName}</Bdi>
              </label>
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <Field label={tc('from')} htmlFor="b-from">
              <Input id="b-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label={tc('to')} htmlFor="b-to">
              <Input id="b-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Field label={t('startTime')} htmlFor="b-s">
              <Input id="b-s" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label={t('endTime')} htmlFor="b-e">
              <Input id="b-e" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{t('weekdays')}</legend>
            <div className="flex flex-wrap gap-3">
              {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                <label key={d} className="flex items-center gap-1.5 text-sm">
                  <Checkbox checked={weekdays.includes(d)} onCheckedChange={() => setWeekdays(toggle(weekdays, d))} />
                  {tw(`d${d}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tc('cancel')}
            </Button>
            <Button type="submit" disabled={bulk.isPending || !users.length}>
              {bulk.isPending ? <Spinner /> : null}
              {tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ───────────────────────── Teams ─────────────────────────

function TeamsTab() {
  const t = useTranslations('team');
  const tc = useTranslations('common');
  const f = useFormat();
  const qc = useQueryClient();
  const teams = useTeams();
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () => api.teams.create({ name: name.trim() }),
    onSuccess: () => {
      setName('');
      void qc.invalidateQueries({ queryKey: ['teams'] });
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.teams.remove(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['teams'] }) });
  return (
    <div className="grid gap-4">
      <form
        className="flex max-w-md items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate();
        }}
      >
        <Field label={t('newTeam')} htmlFor="team-name" className="flex-1">
          <Input id="team-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Button type="submit" disabled={!name.trim() || create.isPending}>
          <Plus aria-hidden />
          {tc('create')}
        </Button>
      </form>
      <QueryState query={teams} isEmpty={(d) => !d.length} empty={<EmptyState />}>
        {(list) => (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((team) => (
              <Card key={team.id}>
                <CardHeader className="flex-row items-center justify-between space-y-0">
                  <CardTitle>
                    <Bdi>{team.name}</Bdi>
                  </CardTitle>
                  <Button variant="ghost" size="icon" aria-label={tc('delete')} onClick={() => remove.mutate(team.id)}>
                    <Trash2 aria-hidden />
                  </Button>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  {t('members')}: <span className="tabular">{f.num(team._count?.members ?? 0)}</span>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </QueryState>
    </div>
  );
}
