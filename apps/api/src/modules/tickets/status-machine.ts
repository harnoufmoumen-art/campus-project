import type { RoleName, TicketStatus } from '@prisma/client';

/**
 * Ticket lifecycle — pure, framework-free, unit-tested (status-machine.spec.ts).
 *
 *   NEW → ASSIGNED → ACCEPTED → IN_PROGRESS ⇄ ON_HOLD → RESOLVED → CLOSED | REOPENED
 *   REOPENED → ASSIGNED | IN_PROGRESS
 *   any open state → CANCELLED | DUPLICATE
 *
 * A ticket can NEVER enter RESOLVED without at least one AFTER media item.
 */
export const TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  NEW: ['ASSIGNED', 'CANCELLED', 'DUPLICATE'],
  // ASSIGNED → NEW when the technician declines and no one else is available;
  // ASSIGNED → ASSIGNED is a reassignment.
  ASSIGNED: ['ASSIGNED', 'ACCEPTED', 'NEW', 'CANCELLED', 'DUPLICATE'],
  ACCEPTED: ['IN_PROGRESS', 'ASSIGNED', 'CANCELLED', 'DUPLICATE'],
  IN_PROGRESS: ['ON_HOLD', 'RESOLVED', 'ASSIGNED', 'CANCELLED'],
  ON_HOLD: ['IN_PROGRESS', 'ASSIGNED', 'CANCELLED'],
  RESOLVED: ['CLOSED', 'REOPENED'],
  REOPENED: ['ASSIGNED', 'IN_PROGRESS', 'CANCELLED'],
  CLOSED: [],
  CANCELLED: [],
  DUPLICATE: [],
};

/** Named actions exposed by the API and the transition each performs. */
export type TicketAction =
  | 'assign'
  | 'accept'
  | 'decline'
  | 'start'
  | 'hold'
  | 'resume'
  | 'resolve'
  | 'confirm'
  | 'reject'
  | 'cancel'
  | 'markDuplicate'
  | 'autoClose';

export const ACTION_TARGET: Record<Exclude<TicketAction, 'decline'>, TicketStatus> = {
  assign: 'ASSIGNED',
  accept: 'ACCEPTED',
  start: 'IN_PROGRESS',
  hold: 'ON_HOLD',
  resume: 'IN_PROGRESS',
  resolve: 'RESOLVED',
  confirm: 'CLOSED',
  reject: 'REOPENED',
  cancel: 'CANCELLED',
  markDuplicate: 'DUPLICATE',
  autoClose: 'CLOSED',
};

/** Which roles may trigger each action (SUPER_ADMIN is always allowed; "system" = background jobs). */
export const ACTION_ROLES: Record<TicketAction, readonly (RoleName | 'system')[]> = {
  assign: ['SUPERVISOR', 'ADMIN', 'system'],
  accept: ['TECHNICIAN'],
  decline: ['TECHNICIAN'],
  start: ['TECHNICIAN', 'SUPERVISOR'],
  hold: ['TECHNICIAN', 'SUPERVISOR'],
  resume: ['TECHNICIAN', 'SUPERVISOR'],
  resolve: ['TECHNICIAN', 'SUPERVISOR'],
  confirm: ['REPORTER', 'SUPERVISOR', 'ADMIN'],
  reject: ['REPORTER', 'SUPERVISOR', 'ADMIN'],
  cancel: ['REPORTER', 'SUPERVISOR', 'ADMIN'],
  markDuplicate: ['SUPERVISOR', 'ADMIN'],
  autoClose: ['system'],
};

export const OPEN_STATUSES: readonly TicketStatus[] = ['NEW', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'ON_HOLD', 'REOPENED'];
export const TERMINAL_STATUSES: readonly TicketStatus[] = ['CLOSED', 'CANCELLED', 'DUPLICATE'];
/** Statuses where the SLA clock is running. */
export const SLA_RUNNING_STATUSES: readonly TicketStatus[] = ['NEW', 'ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'REOPENED'];

export function canTransition(from: TicketStatus, to: TicketStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export interface TransitionContext {
  /** Number of AFTER media attached (existing + being added in this request). */
  afterMediaCount?: number;
  resolutionNote?: string | null;
  reason?: string | null;
}

export type TransitionError =
  | { code: 'INVALID_TRANSITION'; from: TicketStatus; to: TicketStatus }
  | { code: 'AFTER_MEDIA_REQUIRED' }
  | { code: 'RESOLUTION_NOTE_REQUIRED' }
  | { code: 'REASON_REQUIRED' };

/** Returns null when the transition is allowed, otherwise the first violated rule. */
export function checkTransition(from: TicketStatus, to: TicketStatus, ctx: TransitionContext = {}): TransitionError | null {
  if (!canTransition(from, to)) return { code: 'INVALID_TRANSITION', from, to };
  if (to === 'RESOLVED') {
    if (!ctx.afterMediaCount || ctx.afterMediaCount < 1) return { code: 'AFTER_MEDIA_REQUIRED' };
    if (!ctx.resolutionNote?.trim()) return { code: 'RESOLUTION_NOTE_REQUIRED' };
  }
  if ((to === 'REOPENED' || to === 'CANCELLED' || to === 'ON_HOLD') && !ctx.reason?.trim()) {
    return { code: 'REASON_REQUIRED' };
  }
  return null;
}

export function isOpen(status: TicketStatus) {
  return OPEN_STATUSES.includes(status);
}
