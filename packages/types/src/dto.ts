import type {
  AssignmentMethod,
  AssignmentStatus,
  CalendarPreference,
  DevicePlatform,
  DigitStyle,
  Language,
  MediaKind,
  MediaType,
  NotificationChannel,
  NotificationEvent,
  PushProvider,
  RecipientRole,
  Role,
  Severity,
  TicketStatus,
} from './enums';

/** A field stored as JSONB with one value per supported language. */
export interface TranslatableText {
  ar: string;
  fr: string;
  en: string;
}

export type ISODateString = string;

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

// ---------- Auth ----------
export interface LoginRequest {
  email: string;
  password: string;
  tenantSlug?: string;
}
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
}
export interface LoginResponse extends TokenPair {
  user: UserDto;
}
export interface RefreshRequest {
  refreshToken: string;
}
export interface RegisterDeviceRequest {
  token: string;
  platform: DevicePlatform;
  provider: PushProvider;
}

// ---------- Users ----------
export interface UserDto {
  id: string;
  tenantId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: Role;
  preferredLanguage: Language;
  digitStyle: DigitStyle;
  calendarPreference: CalendarPreference;
  teamId?: string | null;
  campusId?: string | null;
  primaryBuildingId?: string | null;
  isActive: boolean;
  createdAt: ISODateString;
}
export interface CreateUserRequest {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role: Role;
  preferredLanguage?: Language;
  digitStyle?: DigitStyle;
  calendarPreference?: CalendarPreference;
  teamId?: string;
  campusId?: string;
  primaryBuildingId?: string;
}
export type UpdateUserRequest = Partial<Omit<CreateUserRequest, 'password'>> & {
  password?: string;
  isActive?: boolean;
};

export interface TeamDto {
  id: string;
  name: string;
  campusId?: string | null;
  supervisorId?: string | null;
}
export interface ShiftDto {
  id: string;
  userId: string;
  startsAt: ISODateString;
  endsAt: ISODateString;
}
export interface TechnicianSkillDto {
  id: string;
  userId: string;
  categoryId: string;
  level: number;
}

// ---------- Locations ----------
export interface CampusDto {
  id: string;
  code: string;
  name: TranslatableText;
  nameLocalized?: string;
  address?: string | null;
  timezone: string;
}
export interface BuildingDto {
  id: string;
  campusId: string;
  code: string;
  name: TranslatableText;
  nameLocalized?: string;
  lat?: number | null;
  lng?: number | null;
}
export interface FloorDto {
  id: string;
  buildingId: string;
  level: number;
  name: TranslatableText;
  nameLocalized?: string;
}
export interface RoomDto {
  id: string;
  floorId: string;
  buildingId: string;
  campusId: string;
  code: string;
  name: TranslatableText;
  nameLocalized?: string;
  qrCode: string;
}
export interface AssetDto {
  id: string;
  roomId: string;
  code: string;
  name: TranslatableText;
  nameLocalized?: string;
  type?: string | null;
  serialNumber?: string | null;
}
export interface RoomByQrResponse extends RoomDto {
  floor: FloorDto;
  building: BuildingDto;
  campus: CampusDto;
  assets: AssetDto[];
}

// ---------- Config ----------
export interface CategoryDto {
  id: string;
  code: string;
  name: TranslatableText;
  nameLocalized?: string;
  icon?: string | null;
  defaultSeverity: Severity;
  parentId?: string | null;
  isActive: boolean;
}
export interface SlaPolicyDto {
  id: string;
  name: string;
  severity: Severity;
  categoryId?: string | null;
  responseMinutes: number;
  resolutionMinutes: number;
  isActive: boolean;
}
export interface NotificationRuleDto {
  id: string;
  event: NotificationEvent;
  channels: NotificationChannel[];
  recipients: RecipientRole[];
  enabled: boolean;
}
export interface NotificationTemplateDto {
  id: string;
  event: NotificationEvent;
  language: Language;
  channel: NotificationChannel;
  subject: string;
  body: string;
}
export interface TranslationOverrideDto {
  id: string;
  language: Language;
  key: string;
  value: string;
}

// ---------- Media ----------
export interface UploadUrlRequest {
  contentType: string;
  kind: MediaKind;
  sizeBytes: number;
  fileName?: string;
}
export interface UploadUrlResponse {
  key: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresIn: number;
}
/** Reference to an already-uploaded object, attached to a ticket. */
export interface MediaInput {
  key: string;
  type: MediaType;
  thumbnailKey?: string;
  takenAt?: ISODateString;
  lat?: number;
  lng?: number;
}
export interface TicketMediaDto {
  id: string;
  kind: MediaKind;
  type: MediaType;
  url: string;
  thumbnailUrl?: string | null;
  takenAt?: ISODateString | null;
  lat?: number | null;
  lng?: number | null;
  createdAt: ISODateString;
}

// ---------- Tickets ----------
export interface CreateTicketRequest {
  title: string;
  description?: string;
  categoryId: string;
  severity?: Severity;
  roomId?: string;
  assetId?: string;
  campusId?: string;
  buildingId?: string;
  originalLanguage?: Language;
  media: MediaInput[];
}
export interface TicketListQuery {
  status?: TicketStatus | TicketStatus[];
  severity?: Severity | Severity[];
  categoryId?: string;
  campusId?: string;
  buildingId?: string;
  technicianId?: string;
  roomId?: string;
  reporterId?: string;
  from?: ISODateString;
  to?: ISODateString;
  search?: string;
  breached?: boolean;
  page?: number;
  pageSize?: number;
  sort?: 'createdAt' | '-createdAt' | 'updatedAt' | '-updatedAt' | 'resolutionDueAt' | '-resolutionDueAt' | 'severity' | '-severity';
}
export interface TicketSummaryDto {
  id: string;
  number: number;
  title: string;
  status: TicketStatus;
  statusLabel?: string;
  severity: Severity;
  severityLabel?: string;
  categoryId: string;
  campusId: string;
  buildingId?: string | null;
  roomId?: string | null;
  reporterId: string;
  assigneeId?: string | null;
  responseDueAt?: ISODateString | null;
  resolutionDueAt?: ISODateString | null;
  slaBreachedAt?: ISODateString | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}
export interface TicketCommentDto {
  id: string;
  authorId: string;
  author: { id: string; fullName: string };
  body: string;
  isInternal: boolean;
  createdAt: ISODateString;
}
export interface TicketStatusHistoryDto {
  id: string;
  fromStatus?: TicketStatus | null;
  toStatus: TicketStatus;
  actorId?: string | null;
  reason?: string | null;
  createdAt: ISODateString;
}
export interface AssignmentDto {
  id: string;
  technicianId: string;
  method: AssignmentMethod;
  status: AssignmentStatus;
  declineReason?: string | null;
  createdAt: ISODateString;
}
export interface RatingDto {
  score: number;
  comment?: string | null;
  createdAt: ISODateString;
}
export interface TicketDetailDto extends TicketSummaryDto {
  description?: string | null;
  originalLanguage: Language;
  floorId?: string | null;
  assetId?: string | null;
  resolutionNote?: string | null;
  duplicateOfId?: string | null;
  acceptedAt?: ISODateString | null;
  startedAt?: ISODateString | null;
  resolvedAt?: ISODateString | null;
  closedAt?: ISODateString | null;
  slaPausedAt?: ISODateString | null;
  holdReason?: string | null;
  media: TicketMediaDto[];
  comments: TicketCommentDto[];
  history: TicketStatusHistoryDto[];
  assignments: AssignmentDto[];
  rating?: RatingDto | null;
}

export interface AssignTicketRequest {
  technicianId: string;
  note?: string;
}
export interface ReasonRequest {
  reason: string;
}
export interface ResolveTicketRequest {
  note: string;
  media: MediaInput[];
}
export interface VerifyTicketRequest {
  decision: 'confirm' | 'reject';
  reason?: string;
}
export interface MarkDuplicateRequest {
  duplicateOfId: string;
}
export interface CreateCommentRequest {
  body: string;
  isInternal?: boolean;
}
export interface CreateRatingRequest {
  score: number;
  comment?: string;
}

// ---------- Notifications ----------
export interface NotificationDto {
  id: string;
  event: NotificationEvent;
  channel: NotificationChannel;
  title: string;
  body: string;
  ticketId?: string | null;
  data?: Record<string, unknown> | null;
  readAt?: ISODateString | null;
  createdAt: ISODateString;
}

// ---------- Analytics ----------
export interface AnalyticsQuery {
  from?: ISODateString;
  to?: ISODateString;
  campusId?: string;
  buildingId?: string;
  categoryId?: string;
}
export interface AnalyticsOverview {
  total: number;
  open: number;
  byStatus: Record<string, number>;
  bySeverity: Record<string, number>;
  createdInRange: number;
  resolvedInRange: number;
  avgResolutionMinutes: number | null;
  slaCompliancePct: number | null;
  avgRating: number | null;
}

// ---------- Dashboard additions ----------
export interface AnalyticsOverviewFull extends AnalyticsOverview {
  range: { from: ISODateString; to: ISODateString };
  overdue: number;
  resolvedToday: number;
  ratingsCount: number;
}
export interface TrendPoint {
  day: string;
  created: number;
  resolved: number;
}
export interface TrendResponse {
  timezone: string;
  points: TrendPoint[];
}
export interface HeatmapCell {
  id: string;
  name: TranslatableText;
  nameLocalized?: string;
  total: number;
  open: number;
  critical: number;
  breached: number;
}
export interface WeekHourCell {
  weekday: number;
  hour: number;
  count: number;
}
export interface HeatmapResponse {
  groupBy: 'building' | 'floor' | 'room' | 'category' | 'weekday_hour';
  timezone?: string;
  cells: (HeatmapCell | WeekHourCell)[];
}
export interface SlaRow {
  categoryId: string;
  code: string;
  name: TranslatableText;
  nameLocalized?: string;
  severity: Severity;
  resolved: number;
  onTime: number;
  breached: number;
  compliancePct: number | null;
  avgResolutionMinutes: number | null;
}
export interface SlaResponse {
  openBreached: number;
  rows: SlaRow[];
}
export interface TechnicianStats {
  id: string;
  fullName: string;
  assigned: number;
  resolved: number;
  avgResolutionMinutes: number | null;
  slaBreaches: number;
  avgRating: number | null;
  openWorkload: number;
}
export interface RecurringIssue {
  roomId: string;
  roomCode: string;
  roomName: TranslatableText;
  buildingName: TranslatableText;
  categoryId: string;
  categoryName: TranslatableText;
  count: number;
  lastAt: ISODateString;
  ticket_numbers: number[];
}
export interface AuditLogEntry {
  id: string;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  actor?: { id: string; fullName: string } | null;
  createdAt: ISODateString;
}
export interface SavedFilterDto {
  id: string;
  userId: string;
  name: string;
  scope: string;
  filters: TicketListQuery;
  isShared: boolean;
  user?: { id: string; fullName: string };
}
export interface ReportScheduleDto {
  id: string;
  name: string;
  recipients: string[];
  language: Language;
  dayOfWeek: number;
  hour: number;
  periodDays: number;
  filters: { campusId?: string; buildingId?: string; categoryId?: string };
  enabled: boolean;
  lastRunAt?: ISODateString | null;
}
export interface TenantDto {
  id: string;
  slug: string;
  name: string;
  defaultLanguage: Language;
  timezone: string;
  isActive: boolean;
  plan: string;
  seats: number;
  billingEmail?: string | null;
  subscriptionStatus: string;
  currentPeriodEnd?: ISODateString | null;
  settings?: { autoCloseHours?: number; slaWarningPct?: number };
  usage?: { users: number; activeUsers: number; campuses: number; tickets: number; ticketsThisMonth: number };
}
/** Real-time payload for ticket.created / ticket.updated / ticket.commented. */
export interface RealtimeTicketEvent {
  cause: string;
  from?: TicketStatus | null;
  to?: TicketStatus;
  ticket: Pick<
    TicketSummaryDto,
    'id' | 'number' | 'title' | 'status' | 'severity' | 'categoryId' | 'campusId' | 'buildingId' | 'roomId' | 'reporterId' | 'assigneeId' | 'resolutionDueAt' | 'updatedAt'
  > & { slaWarnedAt?: ISODateString | null; slaBreachedAt?: ISODateString | null };
}
