import { Controller, Get, Injectable, Module, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiProduces, ApiTags } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { Language } from '@prisma/client';
import { dir, formatDate, pickTranslation, translate, type Lang } from '@campus/i18n';
import ExcelJS from 'exceljs';
import { Roles, STAFF } from '../../common/auth/decorators';
import { AnalyticsModule } from '../analytics/analytics.module';
import { TicketsModule } from '../tickets/tickets.module';
import { RequestCtx } from '../../common/context/request-context';
import { I18nService } from '../../common/i18n/i18n.service';
import { escapeHtml, PdfService } from '../../common/pdf/pdf.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AnalyticsQuery, AnalyticsService } from '../analytics/analytics.service';
import { TicketListQuery } from '../tickets/tickets.dto';
import { TicketsService } from '../tickets/tickets.service';

export class ExportTicketsQuery extends TicketListQuery {
  /** Output language; defaults to Accept-Language / profile. */
  @IsOptional() @IsEnum(Language) language?: Language;
}
export class ExportReportQuery extends AnalyticsQuery {
  @IsOptional() @IsEnum(Language) language?: Language;
}

const MAX_ROWS = 50_000;
type Tr = Record<Lang, string>;

@Injectable()
export class ExportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tickets: TicketsService,
    private readonly analytics: AnalyticsService,
    private readonly pdf: PdfService,
    private readonly i18n: I18nService,
  ) {}

  private async ctx(language?: Language) {
    const lang = (language ?? RequestCtx.lang()) as Lang;
    const ov = await this.i18n.overrides(RequestCtx.get()?.tenantId);
    const tenant = await this.prisma.raw.tenant.findUniqueOrThrow({ where: { id: RequestCtx.tenantId() } });
    const t = (k: string, p?: Record<string, unknown>) => translate(lang, k, p, ov);
    const date = (d: Date | null | undefined) => (d ? formatDate(d, { lang, timeZone: tenant.timezone }) : '');
    return { lang, t, date, tenant };
  }

  async ticketsXlsx(q: ExportTicketsQuery): Promise<Buffer> {
    const { lang, t, date } = await this.ctx(q.language);
    const rows = await this.prisma.db.ticket.findMany({
      where: this.tickets.filters(q),
      orderBy: { createdAt: 'desc' },
      take: MAX_ROWS,
      include: {
        category: { select: { name: true } },
        campus: { select: { name: true } },
        building: { select: { name: true } },
        room: { select: { code: true, name: true } },
        reporter: { select: { fullName: true } },
        assignee: { select: { fullName: true } },
      },
    });

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Campus Maintenance';
    const ws = wb.addWorksheet(t('report.title').slice(0, 31), { views: [{ rightToLeft: dir(lang) === 'rtl', state: 'frozen', ySplit: 1 }] });
    const c = (k: string) => t(`report.columns.${k}`);
    ws.columns = [
      { header: c('number'), key: 'number', width: 8 },
      { header: c('title'), key: 'title', width: 40 },
      { header: c('status'), key: 'status', width: 14 },
      { header: c('severity'), key: 'severity', width: 12 },
      { header: c('category'), key: 'category', width: 22 },
      { header: c('campus'), key: 'campus', width: 20 },
      { header: c('building'), key: 'building', width: 22 },
      { header: c('room'), key: 'room', width: 22 },
      { header: c('reporter'), key: 'reporter', width: 22 },
      { header: c('assignee'), key: 'assignee', width: 22 },
      { header: c('createdAt'), key: 'createdAt', width: 20 },
      { header: c('dueAt'), key: 'dueAt', width: 20 },
      { header: c('resolvedAt'), key: 'resolvedAt', width: 20 },
      { header: c('breached'), key: 'breached', width: 12 },
    ];
    for (const r of rows) {
      ws.addRow({
        number: r.number,
        title: r.title,
        status: t(`status.${r.status}`),
        severity: t(`severity.${r.severity}`),
        category: pickTranslation(r.category.name as Tr, lang),
        campus: pickTranslation(r.campus.name as Tr, lang),
        building: r.building ? pickTranslation(r.building.name as Tr, lang) : '',
        room: r.room ? `${r.room.code} — ${pickTranslation(r.room.name as Tr, lang)}` : '',
        reporter: r.reporter.fullName,
        assignee: r.assignee?.fullName ?? '',
        createdAt: date(r.createdAt),
        dueAt: date(r.resolutionDueAt),
        resolvedAt: date(r.resolvedAt),
        breached: r.slaBreachedAt ? t('report.yes') : t('report.no'),
      });
    }
    const header = ws.getRow(1);
    header.font = { bold: true };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F3F6' } };
    ws.autoFilter = { from: 'A1', to: { row: 1, column: ws.columns.length } };
    ws.eachRow((row) => (row.alignment = { horizontal: dir(lang) === 'rtl' ? 'right' : 'left', vertical: 'top', wrapText: true, readingOrder: dir(lang) === 'rtl' ? 'rtl' : 'ltr' }));
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  async reportPdf(q: ExportReportQuery): Promise<Buffer> {
    const { lang, t, date, tenant } = await this.ctx(q.language);
    const [overview, sla, techs, recurring] = await Promise.all([
      this.analytics.overview(q),
      this.analytics.sla(q),
      this.analytics.technicians(q),
      this.analytics.recurringIssues({ ...q, limit: 15 }),
    ]);
    const n = (v: number | null | undefined, suffix = '') => (v === null || v === undefined ? '—' : `${v}${suffix}`);
    const kpi = (label: string, value: string) => `<div class="kpi"><div class="v">${escapeHtml(value)}</div><div class="l">${escapeHtml(label)}</div></div>`;
    const table = (head: string[], rows: (string | number)[][]) =>
      `<table><thead><tr>${head.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td class="${typeof c === 'number' ? 'num' : ''}">${escapeHtml(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>`;
    const c = (k: string) => t(`report.columns.${k}`);

    const body = `
<header>
  <h1>${escapeHtml(t('report.title'))} — ${escapeHtml(tenant.name)}</h1>
  <div class="muted">${escapeHtml(t('report.period'))}: ${escapeHtml(date(overview.range.from))} → ${escapeHtml(date(overview.range.to))}
   · ${escapeHtml(t('report.generatedAt'))}: ${escapeHtml(date(new Date()))}</div>
</header>
<section class="kpis">
  ${kpi(t('report.total'), String(overview.total))}
  ${kpi(t('report.open'), String(overview.open))}
  ${kpi(t('report.resolved'), String(overview.resolvedInRange))}
  ${kpi(t('report.slaCompliance'), n(overview.slaCompliancePct, ' %'))}
  ${kpi(t('report.avgResolution'), n(overview.avgResolutionMinutes, ` ${t('report.minutes')}`))}
  ${kpi(t('report.avgRating'), n(overview.avgRating, ' / 5'))}
</section>
<div class="grid">
  <div><h3>${escapeHtml(t('report.byStatus'))}</h3>
  ${table([c('status'), c('count')], Object.entries(overview.byStatus).map(([s, v]) => [t(`status.${s}`), v]))}</div>
  <div><h3>${escapeHtml(t('report.bySeverity'))}</h3>
  ${table([c('severity'), c('count')], Object.entries(overview.bySeverity).map(([s, v]) => [t(`severity.${s}`), v]))}</div>
</div>
<h3>${escapeHtml(t('report.slaCompliance'))}</h3>
${table(
  [c('category'), c('severity'), c('resolvedCount'), c('breached'), '%'],
  sla.rows.map((r) => [pickTranslation(r.name as Tr, lang), t(`severity.${r.severity}`), r.resolved, r.breached, n(r.compliancePct)]),
)}
<h3>${escapeHtml(t('report.topTechnicians'))}</h3>
${table(
  [c('name'), c('assigned'), c('resolvedCount'), t('report.avgResolution'), c('breached'), c('rating')],
  techs.technicians.map((x) => [x.fullName, x.assigned, x.resolved, n(x.avgResolutionMinutes), x.slaBreaches, n(x.avgRating)]),
)}
<h3>${escapeHtml(t('report.recurring'))}</h3>
${table(
  [c('room'), c('building'), c('category'), c('count')],
  recurring.items.map((r) => [`${r.roomCode} — ${pickTranslation(r.roomName as Tr, lang)}`, pickTranslation(r.buildingName as Tr, lang), pickTranslation(r.categoryName as Tr, lang), r.count]),
)}`;

    const css = `
header{border-bottom:2px solid #1f5eff;padding-bottom:8px;margin-bottom:12px}
h1{font-size:18pt}h3{font-size:12pt;margin-top:14px}
.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}
.kpi{border:1px solid #d0d4da;border-radius:6px;padding:8px}
.kpi .v{font-size:16pt;font-weight:700}.kpi .l{font-size:9pt;color:#5b6573}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
table{font-size:9.5pt;page-break-inside:auto}tr{page-break-inside:avoid}`;
    const html = this.pdf.document(lang, t('report.title'), body, css);
    return this.pdf.render(html, { format: 'A4' });
  }
}

@ApiTags('Exports')
@ApiBearerAuth()
@Roles(...STAFF)
@Controller('exports')
export class ExportsController {
  constructor(private readonly svc: ExportsService) {}

  /** All ticket filters from GET /tickets are supported, plus `language` (ar|fr|en) for headers/labels. */
  @Get('tickets.xlsx')
  @ApiProduces('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  async tickets(@Query() q: ExportTicketsQuery) {
    const buf = await this.svc.ticketsXlsx(q);
    return new StreamableFile(buf, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="tickets-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    });
  }

  /** KPI report rendered HTML → PDF (Playwright) with IBM Plex Sans Arabic; RTL when language=ar. */
  @Get('report.pdf')
  @ApiProduces('application/pdf')
  async report(@Query() q: ExportReportQuery) {
    const buf = await this.svc.reportPdf(q);
    return new StreamableFile(buf, {
      type: 'application/pdf',
      disposition: `attachment; filename="report-${new Date().toISOString().slice(0, 10)}.pdf"`,
    });
  }
}

@Module({
  imports: [AnalyticsModule, TicketsModule],
  controllers: [ExportsController],
  providers: [ExportsService],
  exports: [ExportsService],
})
export class ExportsModule {}
