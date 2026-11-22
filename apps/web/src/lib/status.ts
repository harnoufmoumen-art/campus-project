import type { Severity, TicketStatus } from '@campus/api-client';

/**
 * Status → colour token (see tailwind.config.ts `status.*`):
 * grey new, blue assigned, sky accepted, orange in progress, purple on hold,
 * teal resolved, green closed, red overdue/critical.
 */
export const STATUS_TONE: Record<TicketStatus, string> = {
  NEW: 'bg-status-new/15 text-status-new-fg ring-status-new/30',
  ASSIGNED: 'bg-status-assigned/15 text-status-assigned-fg ring-status-assigned/30',
  ACCEPTED: 'bg-status-accepted/15 text-status-accepted-fg ring-status-accepted/30',
  IN_PROGRESS: 'bg-status-progress/15 text-status-progress-fg ring-status-progress/30',
  ON_HOLD: 'bg-status-hold/15 text-status-hold-fg ring-status-hold/30',
  RESOLVED: 'bg-status-resolved/15 text-status-resolved-fg ring-status-resolved/30',
  CLOSED: 'bg-status-closed/15 text-status-closed-fg ring-status-closed/30',
  REOPENED: 'bg-status-progress/15 text-status-progress-fg ring-status-progress/30',
  CANCELLED: 'bg-status-new/10 text-status-new-fg ring-status-new/20',
  DUPLICATE: 'bg-status-new/10 text-status-new-fg ring-status-new/20',
};

export const STATUS_DOT: Record<TicketStatus, string> = {
  NEW: 'bg-status-new',
  ASSIGNED: 'bg-status-assigned',
  ACCEPTED: 'bg-status-accepted',
  IN_PROGRESS: 'bg-status-progress',
  ON_HOLD: 'bg-status-hold',
  RESOLVED: 'bg-status-resolved',
  CLOSED: 'bg-status-closed',
  REOPENED: 'bg-status-progress',
  CANCELLED: 'bg-status-new',
  DUPLICATE: 'bg-status-new',
};

/** CSS colour (for charts) per status. */
export const STATUS_HSL: Record<TicketStatus, string> = {
  NEW: 'hsl(var(--status-new))',
  ASSIGNED: 'hsl(var(--status-assigned))',
  ACCEPTED: 'hsl(var(--status-accepted))',
  IN_PROGRESS: 'hsl(var(--status-progress))',
  ON_HOLD: 'hsl(var(--status-hold))',
  RESOLVED: 'hsl(var(--status-resolved))',
  CLOSED: 'hsl(var(--status-closed))',
  REOPENED: 'hsl(var(--status-progress))',
  CANCELLED: 'hsl(var(--status-new))',
  DUPLICATE: 'hsl(var(--status-new))',
};

export const SEVERITY_TONE: Record<Severity, string> = {
  LOW: 'bg-muted text-muted-foreground ring-border',
  MEDIUM: 'bg-status-assigned/15 text-status-assigned-fg ring-status-assigned/30',
  HIGH: 'bg-status-progress/15 text-status-progress-fg ring-status-progress/30',
  CRITICAL: 'bg-status-overdue/15 text-status-overdue-fg ring-status-overdue/40',
};

export const SEVERITIES: Severity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const ALL_STATUSES: TicketStatus[] = ['NEW', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'REOPENED', 'CLOSED', 'CANCELLED', 'DUPLICATE'];
/** Kanban columns (left→right in LTR, mirrored in RTL). */
export const BOARD_COLUMNS: TicketStatus[] = ['NEW', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'REOPENED', 'CLOSED'];
