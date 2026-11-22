'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type RowSelectionState } from '@tanstack/react-table';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, ArrowUpDown, UserPlus } from 'lucide-react';
import type { TicketListItem, TicketListQuery } from '@campus/api-client';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Bdi, ChevronBack, ChevronForward, EmptyState, ErrorState, LoadingState } from '../common';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/menu';
import { Table, TBody, TD, TH, THead, TR } from '../ui/table';
import { AssignDialog } from './action-dialogs';
import { SeverityBadge, SlaBadge, StatusBadge } from './badges';
import { useTicketFilters } from './use-ticket-filters';

type SortKey = 'createdAt' | 'severity' | 'resolutionDueAt';

export function TicketsTable({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useTranslations('tickets');
  const tc = useTranslations('common');
  const tt = useTranslations('ticket');
  const f = useFormat();
  const qc = useQueryClient();
  const { query, update } = useTicketFilters();
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [bulkOpen, setBulkOpen] = useState(false);
  const page = query.page ?? 1;

  const list = useQuery({
    queryKey: ['tickets', 'table', query],
    queryFn: () => api.tickets.list({ ...query, pageSize: 25 }),
    placeholderData: (prev) => prev,
  });

  const bulkAssign = useMutation({
    mutationFn: async (technicianId: string) => {
      const ids = Object.keys(selection).filter((k) => selection[k]);
      const results = await Promise.allSettled(ids.map((id) => api.tickets.assign(id, technicianId)));
      const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
      // Each failure carries the API's localized reason (e.g. invalid transition for closed tickets).
      failed.forEach((r) => toast.error(String((r.reason as Error).message)));
      return ids.length - failed.length;
    },
    onSuccess: (n) => {
      if (n) toast.success(t('bulkAssigned', { count: f.num(n) }));
      setSelection({});
      setBulkOpen(false);
      void qc.invalidateQueries({ queryKey: ['tickets'] });
    },
  });

  const sortState = query.sort ?? '-createdAt';
  const toggleSort = (key: SortKey) => {
    const next = sortState === `-${key}` ? key : `-${key}`;
    update({ sort: next as TicketListQuery['sort'] });
  };
  const SortIcon = ({ k }: { k: SortKey }) =>
    sortState === k ? <ArrowUp className="h-3 w-3" aria-hidden /> : sortState === `-${k}` ? <ArrowDown className="h-3 w-3" aria-hidden /> : <ArrowUpDown className="h-3 w-3 opacity-50" aria-hidden />;
  const sortHeader = (k: SortKey, label: string) => (
    <button type="button" onClick={() => toggleSort(k)} className="inline-flex items-center gap-1 uppercase" aria-sort={sortState === k ? 'ascending' : sortState === `-${k}` ? 'descending' : 'none'}>
      {label}
      <SortIcon k={k} />
    </button>
  );

  const columns = useMemo<ColumnDef<TicketListItem>[]>(
    () => [
      {
        id: 'select',
        header: ({ table }) => (
          <Checkbox
            aria-label={tc('selectAll')}
            checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? 'indeterminate' : false}
            onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
          />
        ),
        cell: ({ row }) => <Checkbox aria-label={`#${row.original.number}`} checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(!!v)} onClick={(e) => e.stopPropagation()} />,
      },
      { id: 'number', header: t('number'), cell: ({ row }) => <span className="tabular text-muted-foreground">{f.num(row.original.number, { useGrouping: false })}</span> },
      {
        id: 'title',
        header: t('titleCol'),
        cell: ({ row }) => (
          <div className="min-w-[16rem]">
            <p className="font-medium">
              <Bdi>{row.original.title}</Bdi>
            </p>
            <p className="text-xs text-muted-foreground">
              <Bdi>{row.original.category ? f.tr(row.original.category.name) : ''}</Bdi>
            </p>
          </div>
        ),
      },
      { id: 'status', header: tc('status'), cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      { id: 'severity', header: () => sortHeader('severity', tc('severity')), cell: ({ row }) => <SeverityBadge severity={row.original.severity} /> },
      {
        id: 'location',
        header: tc('room'),
        cell: ({ row }) => (
          <Bdi className="text-sm">
            {row.original.room ? `${row.original.room.code} · ${f.tr(row.original.room.name)}` : row.original.building ? f.tr(row.original.building.name) : '—'}
          </Bdi>
        ),
      },
      { id: 'assignee', header: t('assignee'), cell: ({ row }) => <Bdi>{row.original.assignee?.fullName ?? <span className="text-muted-foreground">{t('unassigned')}</span>}</Bdi> },
      {
        id: 'sla',
        header: () => sortHeader('resolutionDueAt', tt('sla')),
        cell: ({ row }) => <SlaBadge status={row.original.status} dueAt={row.original.resolutionDueAt} breachedAt={row.original.slaBreachedAt} createdAt={row.original.createdAt} />,
      },
      { id: 'createdAt', header: () => sortHeader('createdAt', t('createdAt')), cell: ({ row }) => <span className="tabular whitespace-nowrap text-sm">{f.dateTime(row.original.createdAt)}</span> },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [f, t, tc, sortState],
  );

  const table = useReactTable({
    data: list.data?.items ?? [],
    columns,
    getRowId: (r) => r.id,
    state: { rowSelection: selection },
    onRowSelectionChange: setSelection,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
  });

  const selectedCount = Object.values(selection).filter(Boolean).length;

  if (list.isLoading) return <LoadingState rows={8} />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  const data = list.data!;

  return (
    <div className="grid gap-3">
      {selectedCount ? (
        <div className="flex items-center gap-3 rounded-md border bg-accent px-3 py-2 text-sm" role="status">
          <span>{tc('selected', { count: f.num(selectedCount) })}</span>
          <Button size="sm" onClick={() => setBulkOpen(true)}>
            <UserPlus aria-hidden />
            {t('bulkAssign')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelection({})}>
            {tc('cancel')}
          </Button>
        </div>
      ) : null}

      {!data.items.length ? (
        <EmptyState title={tc('noResults')} />
      ) : (
        <Table>
          <THead>
            {table.getHeaderGroups().map((hg) => (
              <TR key={hg.id}>
                {hg.headers.map((h) => (
                  <TH key={h.id}>{h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}</TH>
                ))}
              </TR>
            ))}
          </THead>
          <TBody>
            {table.getRowModel().rows.map((row) => {
              const breached = !!row.original.slaBreachedAt;
              return (
                <TR
                  key={row.id}
                  data-state={row.getIsSelected() ? 'selected' : undefined}
                  className={cn('cursor-pointer', breached && 'bg-status-overdue/5')}
                  onClick={() => onOpen(row.original.id)}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TD key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TD>
                  ))}
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}

      <nav className="flex items-center justify-end gap-2 text-sm" aria-label="pagination">
        <span className="text-muted-foreground">{tc('pageOf', { page: f.num(data.page), total: f.num(data.totalPages) })}</span>
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => update({ page: page - 1 }, { resetPage: false })} aria-label={tc('previous')}>
          <ChevronBack />
        </Button>
        <Button variant="outline" size="sm" disabled={page >= data.totalPages} onClick={() => update({ page: page + 1 }, { resetPage: false })} aria-label={tc('next')}>
          <ChevronForward />
        </Button>
      </nav>

      <AssignDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        title={`${t('bulkAssign')} (${f.num(selectedCount)})`}
        pending={bulkAssign.isPending}
        onSubmit={(tech) => bulkAssign.mutate(tech)}
      />
    </div>
  );
}
