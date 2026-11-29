/**
 * Enums shared by the API, web dashboard and mobile app.
 * Values MUST stay identical to the Prisma enums in apps/api/prisma/schema.prisma.
 */
const strEnum = <T extends string>(values: readonly T[]) =>
  Object.freeze(Object.fromEntries(values.map((v) => [v, v]))) as { readonly [K in T]: K };

export const TicketStatus = strEnum([
  'NEW',
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'ON_HOLD',
  'RESOLVED',
  'CLOSED',
  'REOPENED',
  'CANCELLED',
  'DUPLICATE',
] as const);
export type TicketStatus = keyof typeof TicketStatus;

export const Severity = strEnum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const);
export type Severity = keyof typeof Severity;

export const Role = strEnum(['REPORTER', 'TECHNICIAN', 'SUPERVISOR', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'] as const);
export type Role = keyof typeof Role;

export const Language = strEnum(['ar', 'fr', 'en'] as const);
export type Language = keyof typeof Language;

export const DigitStyle = strEnum(['LATN', 'ARAB'] as const);
export type DigitStyle = keyof typeof DigitStyle;

export const CalendarPreference = strEnum(['GREGORIAN', 'HIJRI'] as const);
export type CalendarPreference = keyof typeof CalendarPreference;

export const MediaKind = strEnum(['BEFORE', 'AFTER'] as const);
export type MediaKind = keyof typeof MediaKind;

export const MediaType = strEnum(['IMAGE', 'VIDEO', 'AUDIO'] as const);
export type MediaType = keyof typeof MediaType;

export const AssignmentMethod = strEnum(['AUTO', 'MANUAL'] as const);
export type AssignmentMethod = keyof typeof AssignmentMethod;

export const AssignmentStatus = strEnum(['PENDING', 'ACCEPTED', 'DECLINED', 'SUPERSEDED'] as const);
export type AssignmentStatus = keyof typeof AssignmentStatus;

export const NotificationEvent = strEnum([
  'TICKET_CREATED',
  'TICKET_ASSIGNED',
  'TICKET_STATUS_CHANGED',
  'SLA_WARNING',
  'SLA_BREACHED',
  'TICKET_RESOLVED',
  'TICKET_REOPENED',
  'TICKET_CLOSED',
  'ASSIGNMENT_NEEDED',
  'TICKET_COMMENTED',
] as const);
export type NotificationEvent = keyof typeof NotificationEvent;

export const NotificationChannel = strEnum(['PUSH', 'EMAIL', 'IN_APP', 'SMS'] as const);
export type NotificationChannel = keyof typeof NotificationChannel;

export const RecipientRole = strEnum(['REPORTER', 'ASSIGNEE', 'SUPERVISORS', 'ADMINS'] as const);
export type RecipientRole = keyof typeof RecipientRole;

export const DevicePlatform = strEnum(['IOS', 'ANDROID', 'WEB'] as const);
export type DevicePlatform = keyof typeof DevicePlatform;

export const PushProvider = strEnum(['EXPO', 'FCM'] as const);
export type PushProvider = keyof typeof PushProvider;

/** Real-time events emitted over Socket.IO (namespace "/realtime"). */
export const RealtimeEvent = strEnum([
  'ticket.created',
  'ticket.updated',
  'ticket.commented',
  'notification.new',
] as const);
export type RealtimeEvent = keyof typeof RealtimeEvent;

/** Statuses that count as "open" work for a technician. */
export const OPEN_STATUSES: readonly TicketStatus[] = [
  'NEW',
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'ON_HOLD',
  'REOPENED',
];

export const TERMINAL_STATUSES: readonly TicketStatus[] = ['CLOSED', 'CANCELLED', 'DUPLICATE'];
