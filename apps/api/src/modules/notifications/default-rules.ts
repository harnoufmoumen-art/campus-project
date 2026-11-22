import type { NotificationChannel, NotificationEvent, RecipientRole } from '@prisma/client';

export interface RuleSpec {
  channels: NotificationChannel[];
  recipients: RecipientRole[];
}

/**
 * Used when a tenant has no NotificationRule row for an event (and by the seed).
 * Tenants override them via /config/notification-rules.
 */
export const DEFAULT_NOTIFICATION_RULES: Record<NotificationEvent, RuleSpec> = {
  TICKET_CREATED: { channels: ['IN_APP'], recipients: ['SUPERVISORS'] },
  TICKET_ASSIGNED: { channels: ['PUSH', 'IN_APP'], recipients: ['ASSIGNEE'] },
  TICKET_STATUS_CHANGED: { channels: ['IN_APP'], recipients: ['REPORTER'] },
  SLA_WARNING: { channels: ['PUSH', 'IN_APP'], recipients: ['ASSIGNEE', 'SUPERVISORS'] },
  SLA_BREACHED: { channels: ['PUSH', 'EMAIL', 'IN_APP'], recipients: ['ASSIGNEE', 'SUPERVISORS', 'ADMINS'] },
  TICKET_RESOLVED: { channels: ['PUSH', 'EMAIL', 'IN_APP'], recipients: ['REPORTER'] },
  TICKET_REOPENED: { channels: ['PUSH', 'IN_APP'], recipients: ['ASSIGNEE', 'SUPERVISORS'] },
  TICKET_CLOSED: { channels: ['IN_APP'], recipients: ['REPORTER', 'ASSIGNEE'] },
  ASSIGNMENT_NEEDED: { channels: ['PUSH', 'EMAIL', 'IN_APP'], recipients: ['SUPERVISORS'] },
  TICKET_COMMENTED: { channels: ['PUSH', 'IN_APP'], recipients: ['REPORTER', 'ASSIGNEE'] },
};
