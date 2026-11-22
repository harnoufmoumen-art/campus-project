import type { NotificationEvent, TicketStatus } from '@prisma/client';

/** Domain events emitted (after commit) by TicketsService / SlaProcessor. */
export const TicketEvents = {
  created: 'ticket.created',
  assigned: 'ticket.assigned',
  statusChanged: 'ticket.status_changed',
  slaWarning: 'ticket.sla_warning',
  slaBreached: 'ticket.sla_breached',
  resolved: 'ticket.resolved',
  reopened: 'ticket.reopened',
  closed: 'ticket.closed',
  assignmentNeeded: 'ticket.assignment_needed',
  commented: 'ticket.commented',
} as const;
export type TicketEventName = (typeof TicketEvents)[keyof typeof TicketEvents];

export const EVENT_TO_NOTIFICATION: Record<TicketEventName, NotificationEvent> = {
  'ticket.created': 'TICKET_CREATED',
  'ticket.assigned': 'TICKET_ASSIGNED',
  'ticket.status_changed': 'TICKET_STATUS_CHANGED',
  'ticket.sla_warning': 'SLA_WARNING',
  'ticket.sla_breached': 'SLA_BREACHED',
  'ticket.resolved': 'TICKET_RESOLVED',
  'ticket.reopened': 'TICKET_REOPENED',
  'ticket.closed': 'TICKET_CLOSED',
  'ticket.assignment_needed': 'ASSIGNMENT_NEEDED',
  'ticket.commented': 'TICKET_COMMENTED',
};

export interface TicketEventPayload {
  event: TicketEventName;
  tenantId: string;
  ticketId: string;
  /** null = system */
  actorId: string | null;
  from?: TicketStatus | null;
  to?: TicketStatus;
  reason?: string | null;
  technicianId?: string | null;
  commentId?: string;
  isInternalComment?: boolean;
}
