/**
 * Typed resource functions over the REST API, shared by the web dashboard and the mobile app.
 * Thin wrappers only — all business rules live in apps/api.
 */
import type {
  AnalyticsOverviewFull,
  AnalyticsQuery,
  AssetDto,
  AuditLogEntry,
  BuildingDto,
  CampusDto,
  CategoryDto,
  CreateTicketRequest,
  CreateUserRequest,
  FloorDto,
  HeatmapResponse,
  Language,
  LoginRequest,
  LoginResponse,
  MediaInput,
  NotificationDto,
  NotificationRuleDto,
  NotificationTemplateDto,
  Paginated,
  RecurringIssue,
  RegisterDeviceRequest,
  ReportScheduleDto,
  Role,
  RoomByQrResponse,
  RoomDto,
  SavedFilterDto,
  Severity,
  ShiftDto,
  SlaPolicyDto,
  SlaResponse,
  TeamDto,
  TechnicianSkillDto,
  TechnicianStats,
  TenantDto,
  TicketDetailDto,
  TicketListQuery,
  TicketSummaryDto,
  TokenPair,
  TranslatableText,
  TranslationOverrideDto,
  TrendResponse,
  UpdateUserRequest,
  UploadUrlRequest,
  UploadUrlResponse,
  UserDto,
} from '@campus/types';
import type { Query } from './index';

type Req = <T>(method: string, path: string, body?: unknown, query?: Query) => Promise<T>;
type Dl = (path: string, query?: Query) => Promise<Blob>;

type Named = { id: string; name: TranslatableText; nameLocalized?: string; code?: string };
export type TicketListItem = TicketSummaryDto & {
  category?: Named;
  building?: Named | null;
  room?: Named | null;
  assignee?: { id: string; fullName: string } | null;
  media?: { url: string; thumbnailUrl?: string | null }[];
};
export type TicketDetail = TicketDetailDto & {
  category: CategoryDto;
  campus: CampusDto;
  building?: BuildingDto | null;
  floor?: FloorDto | null;
  room?: RoomDto | null;
  asset?: AssetDto | null;
  reporter: { id: string; fullName: string; preferredLanguage: Language };
  assignee?: { id: string; fullName: string; phone?: string | null } | null;
  comments: (TicketDetailDto['comments'][number] & { author: { id: string; fullName: string } })[];
};
export type UserWithSkills = UserDto & { skills?: TechnicianSkillDto[]; team?: TeamDto | null };
export type ShiftWithUser = ShiftDto & { user?: { id: string; fullName: string } };
export type SkillWithRefs = TechnicianSkillDto & { user?: { id: string; fullName: string }; category?: Named };
export type NotificationRuleView = NotificationRuleDto & { isDefault?: boolean };
export type TenantSettingsView = Pick<TenantDto, 'id' | 'slug' | 'name' | 'defaultLanguage' | 'timezone' | 'settings'>;

const q = (o: object | undefined) => o as Query | undefined;

export function createResources(request: Req, download: Dl) {
  const crud = <T, C = Partial<T>, U = Partial<C>>(base: string) => ({
    list: (query?: object) => request<Paginated<T>>('GET', base, undefined, q({ pageSize: 200, ...query })),
    get: (id: string) => request<T>('GET', `${base}/${id}`),
    create: (body: C) => request<T>('POST', base, body),
    update: (id: string, body: U) => request<T>('PATCH', `${base}/${id}`, body),
    remove: (id: string) => request<void>('DELETE', `${base}/${id}`),
  });

  return {
    auth: {
      login: (body: LoginRequest) => request<LoginResponse>('POST', '/auth/login', body),
      logout: (refreshToken?: string, deviceToken?: string) => request<void>('POST', '/auth/logout', { refreshToken, deviceToken }),
      me: () => request<UserDto>('GET', '/auth/me'),
      refresh: (refreshToken: string) => request<TokenPair>('POST', '/auth/refresh', { refreshToken }),
    },

    /** Push-token registration (mobile). */
    devices: {
      register: (body: RegisterDeviceRequest) => request<unknown>('POST', '/devices', body),
      remove: (token: string) => request<void>('DELETE', `/devices/${encodeURIComponent(token)}`),
    },

    campuses: crud<CampusDto>('/campuses'),
    buildings: {
      ...crud<BuildingDto>('/buildings'),
      labelsPdf: (id: string, secondary: 'fr' | 'en' = 'fr') => download(`/buildings/${id}/qr-labels.pdf`, { secondary }),
    },
    floors: crud<FloorDto>('/floors'),
    rooms: {
      ...crud<RoomDto>('/rooms'),
      byQr: (code: string) => request<RoomByQrResponse>('GET', `/rooms/by-qr/${encodeURIComponent(code)}`),
      labelPdf: (id: string, secondary: 'fr' | 'en' = 'fr') => download(`/rooms/${id}/qr-label.pdf`, { secondary }),
      labelsPdf: (ids: string[], secondary: 'fr' | 'en' = 'fr') => download('/rooms/qr-labels.pdf', { ids: ids.join(','), secondary }),
      regenerateQr: (id: string) => request<RoomDto>('POST', `/rooms/${id}/regenerate-qr`),
    },
    assets: crud<AssetDto>('/assets'),

    media: {
      uploadUrl: (body: UploadUrlRequest) => request<UploadUrlResponse & { type: MediaInput['type'] }>('POST', '/media/upload-url', body),
    },

    tickets: {
      list: (query?: TicketListQuery) => request<Paginated<TicketListItem>>('GET', '/tickets', undefined, q(query)),
      mine: (query?: TicketListQuery) => request<Paginated<TicketListItem>>('GET', '/tickets/mine', undefined, q(query)),
      assigned: (query?: TicketListQuery) => request<Paginated<TicketListItem>>('GET', '/tickets/assigned', undefined, q(query)),
      get: (id: string) => request<TicketDetail>('GET', `/tickets/${id}`),
      create: (body: CreateTicketRequest) => request<TicketDetail>('POST', '/tickets', body),
      assign: (id: string, technicianId: string, note?: string) => request<TicketDetail>('POST', `/tickets/${id}/assign`, { technicianId, note }),
      /** Let the system pick the best technician now. */
      autoAssign: (id: string) => request<TicketDetail>('POST', `/tickets/${id}/auto-assign`),
      accept: (id: string) => request<TicketDetail>('POST', `/tickets/${id}/accept`),
      decline: (id: string, reason: string) => request<{ ok: true }>('POST', `/tickets/${id}/decline`, { reason }),
      start: (id: string) => request<TicketDetail>('POST', `/tickets/${id}/start`),
      hold: (id: string, reason: string) => request<TicketDetail>('POST', `/tickets/${id}/hold`, { reason }),
      resolve: (id: string, note: string, media: MediaInput[]) => request<TicketDetail>('POST', `/tickets/${id}/resolve`, { note, media }),
      verify: (id: string, decision: 'confirm' | 'reject', reason?: string) => request<TicketDetail>('POST', `/tickets/${id}/verify`, { decision, reason }),
      cancel: (id: string, reason: string) => request<TicketDetail>('POST', `/tickets/${id}/cancel`, { reason }),
      markDuplicate: (id: string, duplicateOfId: string) => request<TicketDetail>('POST', `/tickets/${id}/mark-duplicate`, { duplicateOfId }),
      changeSeverity: (id: string, severity: Severity, reason?: string) => request<TicketDetail>('PATCH', `/tickets/${id}/severity`, { severity, reason }),
      comment: (id: string, body: string, isInternal = false) => request<TicketDetail['comments'][number]>('POST', `/tickets/${id}/comments`, { body, isInternal }),
      rate: (id: string, score: number, comment?: string) => request<unknown>('POST', `/tickets/${id}/rating`, { score, comment }),
      audit: (id: string) => request<AuditLogEntry[]>('GET', `/tickets/${id}/audit`),
    },

    savedFilters: {
      list: () => request<SavedFilterDto[]>('GET', '/saved-filters'),
      create: (name: string, filters: TicketListQuery, isShared = false) => request<SavedFilterDto>('POST', '/saved-filters', { name, filters, isShared }),
      remove: (id: string) => request<void>('DELETE', `/saved-filters/${id}`),
    },

    users: {
      ...crud<UserWithSkills, CreateUserRequest, UpdateUserRequest>('/users'),
      list: (query?: { role?: Role; teamId?: string; campusId?: string; search?: string; active?: boolean; page?: number; pageSize?: number }) =>
        request<Paginated<UserWithSkills>>('GET', '/users', undefined, q({ pageSize: 200, ...query })),
      updateMe: (body: Partial<Pick<UserDto, 'fullName' | 'phone' | 'preferredLanguage' | 'digitStyle' | 'calendarPreference'>> & { currentPassword?: string; newPassword?: string }) =>
        request<UserDto>('PATCH', '/users/me', body),
    },
    teams: {
      list: () => request<(TeamDto & { _count?: { members: number } })[]>('GET', '/teams'),
      get: (id: string) => request<TeamDto & { members: { id: string; fullName: string; email: string; isActive: boolean }[] }>('GET', `/teams/${id}`),
      create: (body: Partial<TeamDto>) => request<TeamDto>('POST', '/teams', body),
      update: (id: string, body: Partial<TeamDto>) => request<TeamDto>('PATCH', `/teams/${id}`, body),
      remove: (id: string) => request<void>('DELETE', `/teams/${id}`),
    },
    shifts: {
      list: (query?: { userId?: string; from?: string; to?: string; pageSize?: number }) =>
        request<Paginated<ShiftWithUser>>('GET', '/shifts', undefined, q({ pageSize: 200, ...query })),
      create: (body: { userId: string; startsAt: string; endsAt: string }) => request<ShiftDto>('POST', '/shifts', body),
      bulk: (body: { userIds: string[]; fromDate: string; toDate: string; startTime: string; endTime: string; weekdays?: number[] }) =>
        request<{ created: number }>('POST', '/shifts/bulk', body),
      remove: (id: string) => request<void>('DELETE', `/shifts/${id}`),
    },
    skills: {
      list: (query?: { userId?: string; categoryId?: string }) => request<Paginated<SkillWithRefs>>('GET', '/skills', undefined, q({ pageSize: 200, ...query })),
      create: (body: { userId: string; categoryId: string; level?: number }) => request<TechnicianSkillDto>('POST', '/skills', body),
      update: (id: string, level: number) => request<TechnicianSkillDto>('PATCH', `/skills/${id}`, { level }),
      remove: (id: string) => request<void>('DELETE', `/skills/${id}`),
    },

    categories: {
      list: (all = false) => request<CategoryDto[]>('GET', '/categories', undefined, { all }),
      create: (body: Partial<CategoryDto>) => request<CategoryDto>('POST', '/categories', body),
      update: (id: string, body: Partial<CategoryDto>) => request<CategoryDto>('PATCH', `/categories/${id}`, body),
      deactivate: (id: string) => request<CategoryDto>('DELETE', `/categories/${id}`),
    },
    slaPolicies: {
      list: () => request<(SlaPolicyDto & { category?: Named | null })[]>('GET', '/sla-policies'),
      create: (body: Omit<SlaPolicyDto, 'id' | 'isActive'> & { isActive?: boolean }) => request<SlaPolicyDto>('POST', '/sla-policies', body),
      update: (id: string, body: Partial<SlaPolicyDto>) => request<SlaPolicyDto>('PATCH', `/sla-policies/${id}`, body),
      remove: (id: string) => request<void>('DELETE', `/sla-policies/${id}`),
    },
    notificationRules: {
      list: () => request<NotificationRuleView[]>('GET', '/notification-rules'),
      upsert: (event: string, body: Pick<NotificationRuleDto, 'channels' | 'recipients' | 'enabled'>) =>
        request<NotificationRuleDto>('PUT', `/notification-rules/${event}`, body),
      reset: (event: string) => request<void>('DELETE', `/notification-rules/${event}`),
      templates: () => request<NotificationTemplateDto[]>('GET', '/notification-rules/templates'),
      upsertTemplate: (body: Omit<NotificationTemplateDto, 'id'>) => request<NotificationTemplateDto>('PUT', '/notification-rules/templates', body),
      removeTemplate: (id: string) => request<void>('DELETE', `/notification-rules/templates/${id}`),
    },
    translations: {
      list: (language?: Language) => request<TranslationOverrideDto[]>('GET', '/translations', undefined, { language }),
      bundle: (lang: Language) => request<{ language: Language; messages: Record<string, unknown> }>('GET', `/translations/bundle/${lang}`),
      upsert: (body: Omit<TranslationOverrideDto, 'id'>) => request<TranslationOverrideDto>('PUT', '/translations', body),
      remove: (id: string) => request<void>('DELETE', `/translations/${id}`),
    },
    settings: {
      get: () => request<TenantSettingsView>('GET', '/settings'),
      update: (body: { autoCloseHours?: number; slaWarningPct?: number; defaultLanguage?: Language; timezone?: string }) =>
        request<TenantSettingsView>('PATCH', '/settings', body),
    },

    notifications: {
      list: (query?: { unread?: boolean; page?: number; pageSize?: number }) => request<Paginated<NotificationDto>>('GET', '/notifications', undefined, q(query)),
      unreadCount: () => request<{ count: number }>('GET', '/notifications/unread-count'),
      read: (id: string) => request<{ ok: true }>('POST', `/notifications/${id}/read`),
      readAll: () => request<{ updated: number }>('POST', '/notifications/read-all'),
    },

    analytics: {
      overview: (query?: AnalyticsQuery) => request<AnalyticsOverviewFull>('GET', '/analytics/overview', undefined, q(query)),
      trend: (query?: AnalyticsQuery) => request<TrendResponse>('GET', '/analytics/trend', undefined, q(query)),
      sla: (query?: AnalyticsQuery) => request<SlaResponse>('GET', '/analytics/sla', undefined, q(query)),
      heatmap: (groupBy: HeatmapResponse['groupBy'], query?: AnalyticsQuery) =>
        request<HeatmapResponse>('GET', '/analytics/heatmap', undefined, q({ ...query, groupBy })),
      technicians: (query?: AnalyticsQuery) => request<{ technicians: TechnicianStats[] }>('GET', '/analytics/technicians', undefined, q(query)),
      recurring: (query?: AnalyticsQuery & { minCount?: number }) => request<{ items: RecurringIssue[] }>('GET', '/analytics/recurring-issues', undefined, q(query)),
    },

    exports: {
      ticketsXlsx: (query: TicketListQuery & { language: Language }) => download('/exports/tickets.xlsx', q(query)),
      reportPdf: (query: AnalyticsQuery & { language: Language }) => download('/exports/report.pdf', q(query)),
    },
    reportSchedules: {
      list: () => request<ReportScheduleDto[]>('GET', '/report-schedules'),
      create: (body: Omit<ReportScheduleDto, 'id' | 'lastRunAt'>) => request<ReportScheduleDto>('POST', '/report-schedules', body),
      update: (id: string, body: Partial<ReportScheduleDto>) => request<ReportScheduleDto>('PATCH', `/report-schedules/${id}`, body),
      remove: (id: string) => request<void>('DELETE', `/report-schedules/${id}`),
      runNow: (id: string) => request<{ queued: true }>('POST', `/report-schedules/${id}/run`),
    },

    tenants: {
      list: () => request<TenantDto[]>('GET', '/tenants'),
      create: (body: Partial<TenantDto> & { admin: { email: string; fullName: string; password: string } }) => request<TenantDto>('POST', '/tenants', body),
      update: (id: string, body: Partial<TenantDto>) => request<TenantDto>('PATCH', `/tenants/${id}`, body),
    },
  };
}

export type Resources = ReturnType<typeof createResources>;
