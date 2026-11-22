import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Language, NotificationEvent, Prisma } from '@prisma/client';
import { messages, SUPPORTED_LANGUAGES, type Lang } from '@campus/i18n';
import { AuditService } from '../../common/audit/audit.service';
import { ADMINS, Public, Roles } from '../../common/auth/decorators';
import { RequestCtx } from '../../common/context/request-context';
import { Errors } from '../../common/errors/app.exception';
import { I18nService } from '../../common/i18n/i18n.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DEFAULT_NOTIFICATION_RULES } from '../notifications/default-rules';
import {
  CreateCategoryDto,
  CreateSlaPolicyDto,
  TenantSettingsDto,
  TranslationListQuery,
  UpdateCategoryDto,
  UpdateSlaPolicyDto,
  UpsertNotificationRuleDto,
  UpsertNotificationTemplateDto,
  UpsertTranslationDto,
} from './config.dto';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('Config')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Active categories (all of them for admins with ?all=true). Names come back as {ar,fr,en} + nameLocalized. */
  @Get()
  list(@Query('all') all?: string) {
    return this.prisma.db.category.findMany({ where: all === 'true' ? {} : { isActive: true }, orderBy: { code: 'asc' } });
  }

  @Get(':id')
  async get(@Id() id: string) {
    return (await this.prisma.db.category.findUnique({ where: { id } })) ?? Promise.reject(Errors.notFound('category'));
  }

  @Roles(...ADMINS)
  @Post()
  async create(@Body() dto: CreateCategoryDto) {
    const c = await this.prisma.db.category.create({ data: { ...dto, name: { ...dto.name }, tenantId: RequestCtx.tenantId() } });
    await this.audit.log({ action: 'category.create', entity: 'Category', entityId: c.id, after: c });
    return c;
  }

  @Roles(...ADMINS)
  @Patch(':id')
  async update(@Id() id: string, @Body() dto: UpdateCategoryDto) {
    const c = await this.prisma.db.category.update({ where: { id }, data: { ...dto, name: dto.name ? { ...dto.name } : undefined } });
    await this.audit.log({ action: 'category.update', entity: 'Category', entityId: id, after: c });
    return c;
  }

  /** Soft delete (tickets reference categories). */
  @Roles(...ADMINS)
  @Delete(':id')
  async remove(@Id() id: string) {
    const c = await this.prisma.db.category.update({ where: { id }, data: { isActive: false } });
    await this.audit.log({ action: 'category.deactivate', entity: 'Category', entityId: id });
    return c;
  }
}

@ApiTags('Config')
@ApiBearerAuth()
@Controller('sla-policies')
export class SlaPoliciesController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Roles('SUPERVISOR', ...ADMINS)
  @Get()
  list() {
    return this.prisma.db.sLAPolicy.findMany({ orderBy: [{ severity: 'asc' }, { categoryId: 'asc' }], include: { category: { select: { code: true, name: true } } } });
  }

  @Roles(...ADMINS)
  @Post()
  async create(@Body() dto: CreateSlaPolicyDto) {
    const p = await this.prisma.db.sLAPolicy.create({ data: { ...dto, tenantId: RequestCtx.tenantId() } });
    await this.audit.log({ action: 'sla.create', entity: 'SLAPolicy', entityId: p.id, after: p });
    return p;
  }

  /** Changes apply to tickets created afterwards. */
  @Roles(...ADMINS)
  @Patch(':id')
  async update(@Id() id: string, @Body() dto: UpdateSlaPolicyDto) {
    const p = await this.prisma.db.sLAPolicy.update({ where: { id }, data: dto });
    await this.audit.log({ action: 'sla.update', entity: 'SLAPolicy', entityId: id, after: p });
    return p;
  }

  @Roles(...ADMINS)
  @Delete(':id')
  @HttpCode(204)
  async remove(@Id() id: string) {
    await this.prisma.db.sLAPolicy.delete({ where: { id } });
    await this.audit.log({ action: 'sla.delete', entity: 'SLAPolicy', entityId: id });
  }
}

@ApiTags('Config')
@ApiBearerAuth()
@Roles(...ADMINS)
@Controller('notification-rules')
export class NotificationRulesController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Effective rule per event (tenant override, else default). */
  @Get()
  async list() {
    const rows = await this.prisma.db.notificationRule.findMany();
    return (Object.keys(DEFAULT_NOTIFICATION_RULES) as NotificationEvent[]).map((event) => {
      const row = rows.find((r) => r.event === event);
      return row ? { ...row, isDefault: false } : { event, ...DEFAULT_NOTIFICATION_RULES[event], enabled: true, isDefault: true };
    });
  }

  // Declared before PUT :event so "templates" isn't parsed as an event name.
  @Put('templates')
  async upsertTemplate(@Body() dto: UpsertNotificationTemplateDto) {
    const tenantId = RequestCtx.tenantId();
    const { event, language, channel, subject, body } = dto;
    return this.prisma.db.notificationTemplate.upsert({
      where: { tenantId_event_language_channel: { tenantId, event, language, channel } },
      create: { tenantId, ...dto },
      update: { subject, body },
    });
  }

  @Put(':event')
  async upsert(@Param('event', new ParseEnumPipe(NotificationEvent)) event: NotificationEvent, @Body() dto: UpsertNotificationRuleDto) {
    const tenantId = RequestCtx.tenantId();
    const r = await this.prisma.db.notificationRule.upsert({
      where: { tenantId_event: { tenantId, event } },
      create: { tenantId, event, ...dto },
      update: dto,
    });
    await this.audit.log({ action: 'notification_rule.upsert', entity: 'NotificationRule', entityId: r.id, after: r });
    return r;
  }

  /** Revert an event to the default rule. */
  @Delete(':event')
  @HttpCode(204)
  async reset(@Param('event', new ParseEnumPipe(NotificationEvent)) event: NotificationEvent) {
    await this.prisma.db.notificationRule.deleteMany({ where: { event } });
  }

  // Per-language message templates (override packages/i18n).
  @Get('templates')
  templates() {
    return this.prisma.db.notificationTemplate.findMany({ orderBy: [{ event: 'asc' }, { language: 'asc' }, { channel: 'asc' }] });
  }

  @Delete('templates/:id')
  @HttpCode(204)
  async deleteTemplate(@Id() id: string) {
    await this.prisma.db.notificationTemplate.delete({ where: { id } });
  }
}

@ApiTags('Config')
@ApiBearerAuth()
@Controller('translations')
export class TranslationsController {
  constructor(private readonly prisma: PrismaService, private readonly i18n: I18nService, private readonly audit: AuditService) {}

  /** Tenant overrides of packages/i18n keys. */
  @Roles(...ADMINS)
  @Get()
  list(@Query() q: TranslationListQuery) {
    return this.prisma.db.translation.findMany({ where: { language: q.language }, orderBy: [{ language: 'asc' }, { key: 'asc' }] });
  }

  /**
   * Full message bundle for a language = packages/i18n defaults merged with tenant overrides.
   * Web/mobile can load this at startup so admins' wording changes apply without an app release.
   */
  @Get('bundle/:lang')
  async bundle(@Param('lang', new ParseEnumPipe(Language)) lang: Lang) {
    const base = JSON.parse(JSON.stringify(messages[lang])) as Record<string, unknown>;
    const ov = (await this.i18n.overrides(RequestCtx.get()?.tenantId))?.[lang] ?? {};
    for (const [key, value] of Object.entries(ov)) {
      const parts = key.split('.');
      let node = base as Record<string, unknown>;
      for (const p of parts.slice(0, -1)) node = (node[p] ??= {}) as Record<string, unknown>;
      node[parts[parts.length - 1]] = value;
    }
    return { language: lang, languages: SUPPORTED_LANGUAGES, messages: base };
  }

  @Roles(...ADMINS)
  @Put()
  async upsert(@Body() dto: UpsertTranslationDto) {
    const tenantId = RequestCtx.tenantId();
    const t = await this.prisma.db.translation.upsert({
      where: { tenantId_language_key: { tenantId, language: dto.language, key: dto.key } },
      create: { tenantId, ...dto },
      update: { value: dto.value },
    });
    this.i18n.invalidate(tenantId);
    await this.audit.log({ action: 'translation.upsert', entity: 'Translation', entityId: t.id, after: t });
    return t;
  }

  @Roles(...ADMINS)
  @Delete(':id')
  @HttpCode(204)
  async remove(@Id() id: string) {
    await this.prisma.db.translation.delete({ where: { id } });
    this.i18n.invalidate(RequestCtx.tenantId());
  }
}

@ApiTags('Config')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Public-ish tenant info clients need (name, default language, timezone). */
  @Get()
  async get() {
    return this.prisma.raw.tenant.findUniqueOrThrow({
      where: { id: RequestCtx.tenantId() },
      select: { id: true, slug: true, name: true, defaultLanguage: true, timezone: true, settings: true },
    });
  }

  @Roles(...ADMINS)
  @Patch()
  async update(@Body() dto: TenantSettingsDto) {
    const id = RequestCtx.tenantId();
    const current = await this.prisma.raw.tenant.findUniqueOrThrow({ where: { id } });
    const { defaultLanguage, timezone, ...settings } = dto;
    const t = await this.prisma.raw.tenant.update({
      where: { id },
      data: {
        defaultLanguage,
        timezone,
        settings: { ...(current.settings as object), ...Object.fromEntries(Object.entries(settings).filter(([, v]) => v !== undefined)) },
      },
    });
    await this.audit.log({ action: 'tenant.settings', entity: 'Tenant', entityId: id, before: current.settings, after: t.settings });
    return t;
  }
}

/** Public health check. */
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  health() {
    return { status: 'ok', time: new Date().toISOString() };
  }
}

@Module({
  controllers: [
    CategoriesController,
    SlaPoliciesController,
    NotificationRulesController,
    TranslationsController,
    SettingsController,
    HealthController,
  ],
})
export class ConfigModule {}
