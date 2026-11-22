'use client';

import { useCallback, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Severity, TicketListQuery, TicketStatus } from '@campus/api-client';

const KEYS = ['status', 'severity', 'categoryId', 'campusId', 'buildingId', 'technicianId', 'from', 'to', 'search', 'breached', 'sort', 'page'] as const;

/**
 * Ticket filters live in the URL (shareable, back-button friendly, used by saved filters).
 * `view` (board|table) and `ticket` (open side panel) are UI params kept alongside.
 */
export function useTicketFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const query: TicketListQuery = useMemo(() => {
    const list = (k: string) => params.get(k)?.split(',').filter(Boolean);
    return {
      status: list('status') as TicketStatus[] | undefined,
      severity: list('severity') as Severity[] | undefined,
      categoryId: params.get('categoryId') ?? undefined,
      campusId: params.get('campusId') ?? undefined,
      buildingId: params.get('buildingId') ?? undefined,
      technicianId: params.get('technicianId') ?? undefined,
      from: params.get('from') ?? undefined,
      to: params.get('to') ?? undefined,
      search: params.get('search') ?? undefined,
      sort: (params.get('sort') as TicketListQuery['sort']) ?? undefined,
      page: params.get('page') ? Number(params.get('page')) : undefined,
      ...(params.get('breached') === 'true' ? { breached: true } : {}),
    } as TicketListQuery;
  }, [params]);

  const update = useCallback(
    (patch: Record<string, string | string[] | boolean | number | null | undefined>, opts: { resetPage?: boolean } = { resetPage: true }) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        const s = Array.isArray(v) ? v.join(',') : v === undefined || v === null || v === false ? '' : String(v);
        if (s) next.set(k, s);
        else next.delete(k);
      }
      if (opts.resetPage && !('page' in patch)) next.delete('page');
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const clear = useCallback(() => {
    const next = new URLSearchParams(params.toString());
    for (const k of KEYS) next.delete(k);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }, [params, pathname, router]);

  /** Apply a saved filter (replaces all filter keys). */
  const apply = useCallback(
    (q: TicketListQuery) => {
      const next = new URLSearchParams(params.toString());
      for (const k of KEYS) next.delete(k);
      for (const [k, v] of Object.entries(q)) {
        if (v === undefined || v === null || v === '') continue;
        next.set(k, Array.isArray(v) ? v.join(',') : String(v));
      }
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const active = KEYS.filter((k) => k !== 'page' && k !== 'sort' && params.get(k)).length;
  return {
    query,
    update,
    clear,
    apply,
    active,
    view: (params.get('view') ?? 'board') as 'board' | 'table',
    openTicketId: params.get('ticket'),
  };
}
