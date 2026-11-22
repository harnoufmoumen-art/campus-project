'use client';

import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useMutation } from '@tanstack/react-query';
import { Columns3, FileSpreadsheet, Table2 } from 'lucide-react';
import type { Lang } from '@campus/i18n';
import { LoadingState, PageHeader, Spinner } from '@/components/common';
import { FiltersBar } from '@/components/tickets/filters-bar';
import { KanbanBoard } from '@/components/tickets/kanban-board';
import { TicketDetailView } from '@/components/tickets/ticket-detail';
import { TicketsTable } from '@/components/tickets/tickets-table';
import { useTicketFilters } from '@/components/tickets/use-ticket-filters';
import { Button } from '@/components/ui/button';
import { Dialog, DialogTitle, SheetContent } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/menu';
import { api } from '@/lib/api';
import { openBlob } from '@/lib/utils';

function TicketsScreen() {
  const t = useTranslations('tickets');
  const tn = useTranslations('nav');
  const lang = useLocale() as Lang;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { view, openTicketId, query } = useTicketFilters();

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const exportXlsx = useMutation({
    mutationFn: async () => {
      const { page: _p, ...q } = query;
      openBlob(await api.exports.ticketsXlsx({ ...q, language: lang }), `tickets-${new Date().toISOString().slice(0, 10)}.xlsx`);
    },
  });

  return (
    <>
      <PageHeader
        title={tn('tickets')}
        actions={
          <>
            <Tabs value={view} onValueChange={(v) => setParam('view', v)}>
              <TabsList>
                <TabsTrigger value="board">
                  <Columns3 aria-hidden />
                  {t('board')}
                </TabsTrigger>
                <TabsTrigger value="table">
                  <Table2 aria-hidden />
                  {t('table')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <Button variant="outline" size="sm" onClick={() => exportXlsx.mutate()} disabled={exportXlsx.isPending}>
              {exportXlsx.isPending ? <Spinner /> : <FileSpreadsheet aria-hidden />}
              {t('exportXlsx')}
            </Button>
          </>
        }
      />
      <div className="mb-4">
        <FiltersBar hideStatus={view === 'board'} />
      </div>
      {view === 'board' ? <KanbanBoard onOpen={(id) => setParam('ticket', id)} /> : <TicketsTable onOpen={(id) => setParam('ticket', id)} />}

      {/* Detail side panel (inline-end edge) */}
      <Dialog open={!!openTicketId} onOpenChange={(v) => !v && setParam('ticket', null)}>
        <SheetContent aria-describedby={undefined}>
          <DialogTitle className="sr-only">{tn('tickets')}</DialogTitle>
          {openTicketId ? <TicketDetailView id={openTicketId} inPanel /> : null}
        </SheetContent>
      </Dialog>
    </>
  );
}

export default function TicketsPage() {
  return (
    <Suspense fallback={<LoadingState rows={8} />}>
      <TicketsScreen />
    </Suspense>
  );
}
