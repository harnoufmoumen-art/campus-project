import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Body, Controller, Delete, Get, HttpCode, Injectable, Logger, OnModuleInit, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PartialType } from '@nestjs/swagger';
import { Language, Prisma, ReportSchedule } from '@prisma/client';
import { formatDate, translate, type Lang } from '@campus/i18n';
import { Job, Queue } from 'bullmq';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AuthUser, CurrentUser, Roles, STAFF } from '../../common/auth/decorators';
import { RequestCtx } from '../../common/context/request-context';
import { Errors } from '../../common/errors/app.exception';
import { I18nService } from '../../common/i18n/i18n.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ExportsService } from '../exports/exports.module';
import { EmailChannel } from '../notifications/channels/email.channel';

export const REPORTS_QUEUE = 'reports';

export class CreateReportScheduleDto {
  @IsString() @MinLength(2) @MaxLength(120) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsEmail({}, { each: true }) recipients: string[];
  @IsEnum(Language) language: Language;
  /** 0 = Sunday … 6 = Saturday */
  @IsInt() @Min(0) @Max(6) dayOfWeek: number;
  /** 0..23 in the institution's timezone */
  @IsInt() @Min(0) @Max(23) hour: number;
  @IsOptional() @IsInt() @Min(1) @Max(92) periodDays?: number;
  @IsOptional() @IsObject() filters?: { campusId?: string; buildingId?: string; categoryId?: string };
  @IsOptional() @IsBoolean() enabled?: boolean;
}
export class UpdateReportScheduleDto extends PartialType(CreateReportScheduleDto) {}

@Injectable()
export class ReportSchedulesService implements OnModuleInit {
  private readonly logger = new Logger(ReportSchedulesService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(REPORTS_QUEUE) private readonly queue: Queue,
  ) {}

  /** Re-register every enabled schedule on boot (idempotent: job scheduler ids = schedule ids). */
  async onModuleInit() {
    try {
      const all = await this.prisma.raw.reportSchedule.findMany({ where: { enabled: true }, include: { tenant: { select: { timezone: true } } } });
      for (const s of all) await this.register(s, s.tenant.timezone);
    } catch (e) {
      this.logger.warn(`Could not register report schedules: ${(e as Error).message}`);
    }
  }

  async register(s: ReportSchedule, timezone: string) {
    if (!s.enabled) return this.unregister(s.id);
    await this.queue.upsertJobScheduler(
      s.id,
      { pattern: `0 ${s.hour} * * ${s.dayOfWeek}`, tz: timezone },
      { name: 'send-report', data: { tenantId: s.tenantId, scheduleId: s.id }, opts: { attempts: 3, removeOnComplete: true, removeOnFail: 100 } },
    );
  }

  async unregister(id: string) {
    await this.queue.removeJobScheduler(id).catch(() => undefined);
  }

  private async tz() {
    return (await this.prisma.raw.tenant.findUniqueOrThrow({ where: { id: RequestCtx.tenantId() } })).timezone;
  }

  list() {
    return this.prisma.db.reportSchedule.findMany({ orderBy: { name: 'asc' } });
  }

  async create(u: AuthUser, dto: CreateReportScheduleDto) {
    const s = await this.prisma.db.reportSchedule.create({
      data: { ...dto, filters: (dto.filters ?? {}) as Prisma.InputJsonValue, tenantId: u.tenantId, createdById: u.id },
    });
    await this.register(s, await this.tz());
    return s;
  }

  async update(id: string, dto: UpdateReportScheduleDto) {
    const s = await this.prisma.db.reportSchedule.update({
      where: { id },
      data: { ...dto, filters: dto.filters as Prisma.InputJsonValue | undefined },
    });
    await this.register(s, await this.tz());
    return s;
  }

  async remove(id: string) {
    await this.prisma.db.reportSchedule.delete({ where: { id } });
    await this.unregister(id);
  }

  async runNow(id: string) {
    const s = await this.prisma.db.reportSchedule.findUnique({ where: { id } });
    if (!s) throw Errors.notFound('record');
    await this.queue.add('send-report', { tenantId: s.tenantId, scheduleId: s.id }, { removeOnComplete: true, attempts: 2 });
    return { queued: true };
  }
}

/** Generates the KPI report PDF in the schedule's language and emails it. */
@Processor(REPORTS_QUEUE)
export class ReportSchedulesProcessor extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exportsSvc: ExportsService,
    private readonly email: EmailChannel,
    private readonly i18n: I18nService,
  ) {
    super();
  }

  async process(job: Job<{ tenantId: string; scheduleId: string }>) {
    const { tenantId, scheduleId } = job.data;
    return RequestCtx.asTenant(tenantId, async () => {
      const s = await this.prisma.db.reportSchedule.findUnique({ where: { id: scheduleId } });
      if (!s || !s.enabled) return 'skipped';
      const lang = s.language as Lang;
      RequestCtx.get()!.lang = lang;
      const tenant = await this.prisma.raw.tenant.findUniqueOrThrow({ where: { id: tenantId } });
      const to = new Date();
      const from = new Date(to.getTime() - s.periodDays * 86400_000);
      const filters = (s.filters ?? {}) as { campusId?: string; buildingId?: string; categoryId?: string };
      const pdf = await this.exportsSvc.reportPdf({ ...filters, from: from.toISOString(), to: to.toISOString(), language: s.language });
      const ov = await this.i18n.overrides(tenantId);
      const d = (x: Date) => formatDate(x, { lang, timeZone: tenant.timezone });
      for (const to_ of s.recipients) {
        await this.email.send({
          to: to_,
          lang,
          subject: translate(lang, 'email.reportSubject', { name: tenant.name }, ov),
          greeting: '',
          body: translate(lang, 'email.reportBody', { from: d(from), to: d(to) }, ov),
          footer: translate(lang, 'email.footer', {}, ov),
          attachments: [{ filename: `report-${to.toISOString().slice(0, 10)}.pdf`, content: pdf, contentType: 'application/pdf' }],
        });
      }
      await this.prisma.db.reportSchedule.update({ where: { id: s.id }, data: { lastRunAt: new Date() } });
      return 'sent';
    });
  }
}

@ApiTags('Reports')
@ApiBearerAuth()
@Roles(...STAFF)
@Controller('report-schedules')
export class ReportSchedulesController {
  constructor(private readonly svc: ReportSchedulesService) {}

  @Get() list() { return this.svc.list(); }
  @Post() create(@CurrentUser() u: AuthUser, @Body() dto: CreateReportScheduleDto) { return this.svc.create(u, dto); }
  @Patch(':id') update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateReportScheduleDto) { return this.svc.update(id, dto); }
  @Delete(':id') @HttpCode(204) remove(@Param('id', ParseUUIDPipe) id: string) { return this.svc.remove(id); }
  /** Send the report immediately (useful to preview the email). */
  @Post(':id/run') @HttpCode(202) run(@Param('id', ParseUUIDPipe) id: string) { return this.svc.runNow(id); }
}
