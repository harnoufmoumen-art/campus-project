import type { Severity, TicketListItem, TicketStatus } from '@campus/api-client';

/** Pure helpers (unit-tested in tickets.test.ts). */

const SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

/** Technician task order: severity first, then the most urgent SLA deadline; no-SLA tasks last. */
export function sortTasks<T extends Pick<TicketListItem, 'severity' | 'resolutionDueAt' | 'createdAt'>>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const s = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (s) return s;
    const da = a.resolutionDueAt ? new Date(a.resolutionDueAt).getTime() : Number.POSITIVE_INFINITY;
    const dbt = b.resolutionDueAt ? new Date(b.resolutionDueAt).getTime() : Number.POSITIVE_INFINITY;
    if (da !== dbt) return da - dbt;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

export type TaskFilter = 'all' | 'toAccept' | 'active' | 'onHold';
export const TASK_FILTER_STATUSES: Record<TaskFilter, TicketStatus[] | null> = {
  all: null,
  toAccept: ['ASSIGNED'],
  active: ['ACCEPTED', 'IN_PROGRESS', 'REOPENED'],
  onHold: ['ON_HOLD'],
};

export type ReportFilter = 'open' | 'toVerify' | 'done';
export const REPORT_FILTER_STATUSES: Record<ReportFilter, TicketStatus[]> = {
  open: ['NEW', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'ON_HOLD', 'REOPENED'],
  toVerify: ['RESOLVED'],
  done: ['CLOSED', 'CANCELLED', 'DUPLICATE'],
};

/**
 * Extract a room QR code from a scan. Labels encode `https://<web>/r/<CODE>`;
 * a bare code (e.g. typed or printed) is also accepted.
 */
export function parseRoomQr(data: string): string | null {
  const s = data.trim();
  const m = /\/r\/([A-Za-z0-9]{6,32})\/?(?:[?#].*)?$/.exec(s);
  if (m) return m[1].toUpperCase();
  if (/^R[A-Za-z0-9]{6,31}$/.test(s)) return s.toUpperCase();
  return null;
}

/** Elapsed work time: from startedAt, frozen while on hold. */
export function workElapsedMs(t: { startedAt?: string | null; slaPausedAt?: string | null; status: TicketStatus }, now = Date.now()): number | null {
  if (!t.startedAt) return null;
  const end = t.status === 'ON_HOLD' && t.slaPausedAt ? new Date(t.slaPausedAt).getTime() : now;
  return Math.max(0, end - new Date(t.startedAt).getTime());
}
