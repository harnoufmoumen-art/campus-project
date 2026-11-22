'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { toast } from 'sonner';
import { MapPin, UserRound } from 'lucide-react';
import type { TicketListItem, TicketStatus } from '@campus/api-client';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { BOARD_COLUMNS, STATUS_DOT } from '@/lib/status';
import { cn } from '@/lib/utils';
import { Bdi, ErrorState, LoadingState } from '../common';
import { AssignDialog, ReasonDialog } from './action-dialogs';
import { SeverityBadge, SlaBadge } from './badges';
import { useTicketFilters } from './use-ticket-filters';

type Pending = { ticket: TicketListItem; to: TicketStatus } | null;

/**
 * Kanban by status. Dropping a card calls the matching lifecycle endpoint; the API's
 * state machine is the single source of truth — an invalid move comes back as a
 * localized error toast and the card snaps back.
 */
export function KanbanBoard({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useTranslations('tickets');
  const tt = useTranslations('ticket');
  const ts = useTranslations('domain.status');
  const f = useFormat();
  const qc = useQueryClient();
  const { query } = useTicketFilters();
  const [override, setOverride] = useState<Record<string, TicketStatus>>({});
  const [assignFor, setAssignFor] = useState<Pending>(null);
  const [reasonFor, setReasonFor] = useState<Pending>(null);

  const { status: _ignored, page: _p, ...rest } = query;
  const open = useQuery({
    queryKey: ['tickets', 'board', rest],
    queryFn: () => api.tickets.list({ ...rest, status: BOARD_COLUMNS.filter((s) => s !== 'CLOSED'), pageSize: 200, sort: '-updatedAt' }),
  });
  const closed = useQuery({
    queryKey: ['tickets', 'board-closed', rest],
    queryFn: () => api.tickets.list({ ...rest, status: ['CLOSED'], pageSize: 25, sort: '-updatedAt' }),
  });

  const columns = useMemo(() => {
    const all = [...(open.data?.items ?? []), ...(closed.data?.items ?? [])];
    const by: Record<string, TicketListItem[]> = Object.fromEntries(BOARD_COLUMNS.map((s) => [s, []]));
    for (const tk of all) {
      const s = override[tk.id] ?? tk.status;
      by[s]?.push(tk);
    }
    return by;
  }, [open.data, closed.data, override]);

  const settle = (id: string) => {
    setOverride(({ [id]: _, ...o }) => o);
    void qc.invalidateQueries({ queryKey: ['tickets'] });
  };

  const move = useMutation({
    mutationFn: async ({ ticket, to, reason, technicianId }: { ticket: TicketListItem; to: TicketStatus; reason?: string; technicianId?: string }) => {
      switch (to) {
        case 'ASSIGNED':
          return api.tickets.assign(ticket.id, technicianId!, reason);
        case 'ACCEPTED':
          return api.tickets.accept(ticket.id);
        case 'IN_PROGRESS':
          return api.tickets.start(ticket.id);
        case 'ON_HOLD':
          return api.tickets.hold(ticket.id, reason!);
        case 'CLOSED':
          return api.tickets.verify(ticket.id, 'confirm');
        case 'REOPENED':
          return api.tickets.verify(ticket.id, 'reject', reason);
        default:
          throw new Error(t('dropNotAllowed'));
      }
    },
    onMutate: ({ ticket, to }) => setOverride((o) => ({ ...o, [ticket.id]: to })),
    onSuccess: (_d, { ticket }) => toast.success(t('moved', { number: f.num(ticket.number, { useGrouping: false }) })),
    onSettled: (_d, _e, { ticket }) => settle(ticket.id),
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));

  const onDragEnd = (e: DragEndEvent) => {
    const ticket = e.active.data.current?.ticket as TicketListItem | undefined;
    const to = e.over?.id as TicketStatus | undefined;
    if (!ticket || !to || to === (override[ticket.id] ?? ticket.status)) return;
    if (to === 'RESOLVED') {
      toast.info(t('resolveInDetail'));
      onOpen(ticket.id);
      return;
    }
    if (to === 'NEW') {
      toast.error(t('dropNotAllowed'));
      return;
    }
    if (to === 'ASSIGNED') return setAssignFor({ ticket, to });
    if (to === 'ON_HOLD' || to === 'REOPENED') return setReasonFor({ ticket, to });
    move.mutate({ ticket, to });
  };

  if (open.isLoading) return <LoadingState rows={6} />;
  if (open.isError) return <ErrorState error={open.error} onRetry={() => open.refetch()} />;

  return (
    <>
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        {/* Flex row follows the document direction: first column at the inline start (right in Arabic). */}
        <div className="flex gap-3 overflow-x-auto pb-4">
          {BOARD_COLUMNS.map((status) => (
            <Column key={status} status={status} title={ts(status)} count={columns[status].length}>
              {columns[status].map((tk) => (
                <Card key={tk.id} ticket={tk} onOpen={onOpen} />
              ))}
            </Column>
          ))}
        </div>
      </DndContext>

      <AssignDialog
        open={!!assignFor}
        onOpenChange={(v) => !v && setAssignFor(null)}
        pending={move.isPending}
        onSubmit={(technicianId, note) => {
          if (assignFor) move.mutate({ ...assignFor, technicianId, reason: note }, { onSettled: () => setAssignFor(null) });
        }}
      />
      <ReasonDialog
        open={!!reasonFor}
        onOpenChange={(v) => !v && setReasonFor(null)}
        title={reasonFor?.to === 'ON_HOLD' ? tt('hold') : tt('reopen')}
        pending={move.isPending}
        onSubmit={(reason) => {
          if (reasonFor) move.mutate({ ...reasonFor, reason }, { onSettled: () => setReasonFor(null) });
        }}
      />
    </>
  );
}

function Column({ status, title, count, children }: { status: TicketStatus; title: string; count: number; children: ReactNode }) {
    const f = useFormat();
    const { setNodeRef, isOver } = useDroppable({ id: status });
    return (
      <section
        ref={setNodeRef}
        aria-label={title}
        className={cn('flex w-72 shrink-0 flex-col rounded-lg border bg-muted/40 transition-colors', isOver && 'border-primary bg-primary/5')}
      >
        <header className="flex items-center gap-2 border-b px-3 py-2.5">
          <span className={cn('h-2.5 w-2.5 rounded-full', STATUS_DOT[status])} aria-hidden />
          <h2 className="text-sm font-semibold">{title}</h2>
          <span className="tabular ms-auto rounded-full bg-background px-2 text-xs text-muted-foreground">{f.num(count)}</span>
        </header>
        <div className="flex max-h-[calc(100vh-17rem)] min-h-24 flex-col gap-2 overflow-y-auto p-2">{children}</div>
      </section>
    );
}

function Card({ ticket, onOpen }: { ticket: TicketListItem; onOpen: (id: string) => void }) {
  const f = useFormat();
  const t = useTranslations('tickets');
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: ticket.id, data: { ticket } });
  const overdue = !!ticket.slaBreachedAt || (!!ticket.resolutionDueAt && new Date(ticket.resolutionDueAt).getTime() < Date.now() && ticket.status !== 'RESOLVED' && ticket.status !== 'CLOSED');
  return (
    <article
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={cn(
        'cursor-grab rounded-md border bg-card p-3 text-sm shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing',
        overdue && 'border-s-4 border-s-status-overdue',
        isDragging && 'z-10 opacity-80 shadow-lg',
      )}
      onClick={() => onOpen(ticket.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen(ticket.id);
      }}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="tabular text-xs text-muted-foreground">#{f.num(ticket.number, { useGrouping: false })}</span>
        <SeverityBadge severity={ticket.severity} />
      </div>
      <p className="line-clamp-2 font-medium">
        <Bdi>{ticket.title}</Bdi>
      </p>
      {ticket.room || ticket.building ? (
        <p className="mt-1 flex items-center gap-1 truncate text-xs text-muted-foreground">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden />
          <Bdi>{ticket.room ? `${f.tr(ticket.room.name)}` : f.tr(ticket.building!.name)}</Bdi>
        </p>
      ) : null}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground">
          <UserRound className="h-3 w-3 shrink-0" aria-hidden />
          <Bdi>{ticket.assignee?.fullName ?? t('unassigned')}</Bdi>
        </span>
        <SlaBadge status={ticket.status} dueAt={ticket.resolutionDueAt} breachedAt={ticket.slaBreachedAt} createdAt={ticket.createdAt} />
      </div>
    </article>
  );
}
