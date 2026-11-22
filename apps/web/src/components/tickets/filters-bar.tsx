'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Filter, Search, Share2, Trash2, X } from 'lucide-react';
import type { Severity, TicketStatus } from '@campus/api-client';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { ALL_STATUSES, SEVERITIES } from '@/lib/status';
import { Bdi, Spinner } from '../common';
import { Button } from '../ui/button';
import { Badge } from '../ui/card';
import { Field, Input, Select } from '../ui/form';
import { Checkbox, Popover, PopoverContent, PopoverTrigger } from '../ui/menu';
import { useBuildings, useCategories, useTechnicians } from './lookups';
import { useTicketFilters } from './use-ticket-filters';

/** Multi-select as a checkbox list inside a popover. */
function MultiSelect<T extends string>({
  label,
  options,
  value,
  onChange,
  render,
}: {
  label: string;
  options: T[];
  value: T[] | undefined;
  onChange: (v: T[]) => void;
  render: (v: T) => string;
}) {
  const selected = new Set(value ?? []);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9">
          {label}
          {selected.size ? <Badge className="bg-primary text-primary-foreground ring-0">{selected.size}</Badge> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56">
        <ul className="grid gap-1">
          {options.map((o) => (
            <li key={o}>
              <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-accent">
                <Checkbox
                  checked={selected.has(o)}
                  onCheckedChange={(c) => {
                    const next = new Set(selected);
                    if (c) next.add(o);
                    else next.delete(o);
                    onChange([...next]);
                  }}
                />
                {render(o)}
              </label>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export function FiltersBar({ hideStatus }: { hideStatus?: boolean }) {
  const t = useTranslations('tickets');
  const tc = useTranslations('common');
  const ts = useTranslations('domain.status');
  const tsev = useTranslations('domain.severity');
  const f = useFormat();
  const { query, update, clear, active } = useTicketFilters();
  const categories = useCategories();
  const buildings = useBuildings();
  const techs = useTechnicians();
  const [search, setSearch] = useState(query.search ?? '');

  // Debounced search → URL
  useEffect(() => {
    const id = setTimeout(() => {
      if ((query.search ?? '') !== search) update({ search });
    }, 350);
    return () => clearTimeout(id);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setSearch(query.search ?? ''), [query.search]);

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('filters')}>
      <div className="relative w-64">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tc('search')} aria-label={tc('search')} className="ps-8" />
      </div>
      {!hideStatus ? (
        <MultiSelect<TicketStatus>
          label={tc('status')}
          options={ALL_STATUSES}
          value={query.status as TicketStatus[] | undefined}
          onChange={(v) => update({ status: v })}
          render={(s) => ts(s)}
        />
      ) : null}
      <MultiSelect<Severity> label={tc('severity')} options={SEVERITIES} value={query.severity as Severity[] | undefined} onChange={(v) => update({ severity: v })} render={(s) => tsev(s)} />
      <Select aria-label={tc('category')} className="w-44" value={query.categoryId ?? ''} onChange={(e) => update({ categoryId: e.target.value })}>
        <option value="">{tc('category')}: {tc('all')}</option>
        {categories.data?.map((c) => (
          <option key={c.id} value={c.id}>
            {f.tr(c.name)}
          </option>
        ))}
      </Select>
      <Select aria-label={tc('building')} className="w-44" value={query.buildingId ?? ''} onChange={(e) => update({ buildingId: e.target.value })}>
        <option value="">{tc('building')}: {tc('all')}</option>
        {buildings.data?.map((b) => (
          <option key={b.id} value={b.id}>
            {f.tr(b.name)}
          </option>
        ))}
      </Select>
      <Select aria-label={t('assignee')} className="w-44" value={query.technicianId ?? ''} onChange={(e) => update({ technicianId: e.target.value })}>
        <option value="">{t('assignee')}: {tc('all')}</option>
        {techs.data?.map((u) => (
          <option key={u.id} value={u.id}>
            {u.fullName}
          </option>
        ))}
      </Select>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-9">
            <Filter aria-hidden />
            {t('dateRange')}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="grid w-72 gap-3">
          <Field label={tc('from')} htmlFor="f-from">
            <Input id="f-from" type="date" value={query.from?.slice(0, 10) ?? ''} onChange={(e) => update({ from: e.target.value })} />
          </Field>
          <Field label={tc('to')} htmlFor="f-to">
            <Input id="f-to" type="date" value={query.to?.slice(0, 10) ?? ''} onChange={(e) => update({ to: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={!!query.breached} onCheckedChange={(c) => update({ breached: c === true })} />
            {t('onlyBreached')}
          </label>
        </PopoverContent>
      </Popover>
      {active ? (
        <Button variant="ghost" size="sm" onClick={clear}>
          <X aria-hidden />
          {t('clearFilters')}
        </Button>
      ) : null}
      <div className="ms-auto">
        <SavedFilters />
      </div>
    </div>
  );
}

function SavedFilters() {
  const t = useTranslations('tickets');
  const tc = useTranslations('common');
  const { user } = useAuth();
  const qc = useQueryClient();
  const { query, apply } = useTicketFilters();
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const list = useQuery({ queryKey: ['saved-filters'], queryFn: () => api.savedFilters.list() });
  const create = useMutation({
    mutationFn: () => {
      const { page: _p, ...filters } = query;
      return api.savedFilters.create(name.trim(), filters, shared);
    },
    onSuccess: () => {
      setName('');
      void qc.invalidateQueries({ queryKey: ['saved-filters'] });
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.savedFilters.remove(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['saved-filters'] }) });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9">
          <Bookmark aria-hidden />
          {t('savedFilters')}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="grid w-80 gap-3">
        {list.isLoading ? (
          <Spinner />
        ) : !list.data?.length ? (
          <p className="text-sm text-muted-foreground">{t('noSavedFilters')}</p>
        ) : (
          <ul className="grid gap-1">
            {list.data.map((sf) => (
              <li key={sf.id} className="flex items-center gap-1">
                <button type="button" className="flex-1 truncate rounded px-2 py-1 text-start text-sm hover:bg-accent" onClick={() => apply(sf.filters)}>
                  <Bdi>{sf.name}</Bdi>
                  {sf.isShared ? <Share2 className="ms-1 inline h-3 w-3 text-muted-foreground" aria-label={t('shareFilter')} /> : null}
                </button>
                {sf.userId === user?.id ? (
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={tc('delete')} onClick={() => remove.mutate(sf.id)}>
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <form
          className="grid gap-2 border-t pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <Field label={t('saveFilter')} htmlFor="sf-name">
            <Input id="sf-name" placeholder={t('filterName')} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={shared} onCheckedChange={(c) => setShared(c === true)} />
            {t('shareFilter')}
          </label>
          <Button type="submit" size="sm" disabled={!name.trim() || create.isPending}>
            {tc('save')}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
