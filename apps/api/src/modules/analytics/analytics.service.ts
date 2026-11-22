import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { RequestCtx } from '../../common/context/request-context';
import { PrismaService } from '../../common/prisma/prisma.service';
import { OPEN_STATUSES } from '../tickets/status-machine';

export class AnalyticsQuery {
  /** Default: 30 days ago */
  @IsOptional() @IsDateString() from?: string;
  /** Default: now */
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsUUID() campusId?: string;
  @IsOptional() @IsUUID() buildingId?: string;
  @IsOptional() @IsUUID() categoryId?: string;
}

export class HeatmapQuery extends AnalyticsQuery {
  @IsOptional() @IsIn(['building', 'floor', 'room', 'category', 'weekday_hour']) groupBy?: 'building' | 'floor' | 'room' | 'category' | 'weekday_hour';
}

export class RecurringQuery extends AnalyticsQuery {
  /** Minimum tickets for the same room + category in the period. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(2) @Max(100) minCount?: number;
  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(1) @Max(200) limit?: number;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/**
 * Reporting queries. Raw SQL bypasses the tenant Prisma extension, so EVERY query
 * here starts from `this.base()` which hard-codes `t."tenantId" = <current tenant>`.
 */
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  range(q: AnalyticsQuery) {
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from ? new Date(q.from) : new Date(to.getTime() - 30 * 86400_000);
    return { from, to };
  }

  /** WHERE clause fragment for alias `t` (Ticket), always tenant-scoped. */
  private base(q: AnalyticsQuery, dateColumn: Prisma.Sql = Prisma.sql`t."createdAt"`) {
    const { from, to } = this.range(q);
    const parts: Prisma.Sql[] = [
      Prisma.sql`t."tenantId" = ${RequestCtx.tenantId()}::uuid`,
      Prisma.sql`${dateColumn} >= ${from}`,
      Prisma.sql`${dateColumn} < ${to}`,
    ];
    if (q.campusId) parts.push(Prisma.sql`t."campusId" = ${q.campusId}::uuid`);
    if (q.buildingId) parts.push(Prisma.sql`t."buildingId" = ${q.buildingId}::uuid`);
    if (q.categoryId) parts.push(Prisma.sql`t."categoryId" = ${q.categoryId}::uuid`);
    return Prisma.join(parts, ' AND ');
  }

  private where(q: AnalyticsQuery): Prisma.TicketWhereInput {
    const { from, to } = this.range(q);
    return { createdAt: { gte: from, lt: to }, campusId: q.campusId, buildingId: q.buildingId, categoryId: q.categoryId };
  }

  async overview(q: AnalyticsQuery) {
    const db = this.prisma.db;
    const where = this.where(q);
    const loc = { campusId: q.campusId, buildingId: q.buildingId, categoryId: q.categoryId };
    const [byStatus, bySeverity, open, rating, [res]] = await Promise.all([
      db.ticket.groupBy({ by: ['status'], where, _count: { _all: true } }),
      db.ticket.groupBy({ by: ['severity'], where, _count: { _all: true } }),
      db.ticket.count({ where: { ...loc, status: { in: [...OPEN_STATUSES] } } }),
      db.rating.aggregate({ where: { ticket: where }, _avg: { score: true }, _count: { _all: true } }),
      this.prisma.raw.$queryRaw<{ resolved: bigint; avg_min: number | null; with_sla: bigint; on_time: bigint }[]>`
        SELECT COUNT(*)                                                                   AS resolved,
               AVG(EXTRACT(EPOCH FROM (t."resolvedAt" - t."createdAt")) / 60)             AS avg_min,
               COUNT(*) FILTER (WHERE t."resolutionDueAt" IS NOT NULL)                    AS with_sla,
               COUNT(*) FILTER (WHERE t."resolutionDueAt" IS NOT NULL AND t."resolvedAt" <= t."resolutionDueAt") AS on_time
        FROM "Ticket" t
        WHERE ${this.base(q, Prisma.sql`t."resolvedAt"`)} AND t."resolvedAt" IS NOT NULL`,
    ]);
    const withSla = Number(res.with_sla);
    const tz = await this.timezone();
    const [overdue, [today]] = await Promise.all([
      db.ticket.count({
        where: {
          ...loc,
          status: { in: [...OPEN_STATUSES] },
          OR: [{ slaBreachedAt: { not: null } }, { resolutionDueAt: { lt: new Date() } }],
        },
      }),
      this.prisma.raw.$queryRaw<{ n: bigint }[]>`
        SELECT COUNT(*) AS n FROM "Ticket" t
        WHERE t."tenantId" = ${RequestCtx.tenantId()}::uuid
          AND t."resolvedAt" IS NOT NULL
          AND (t."resolvedAt" AT TIME ZONE ${tz})::date = (now() AT TIME ZONE ${tz})::date
          ${q.campusId ? Prisma.sql`AND t."campusId" = ${q.campusId}::uuid` : Prisma.empty}
          ${q.buildingId ? Prisma.sql`AND t."buildingId" = ${q.buildingId}::uuid` : Prisma.empty}`,
    ]);
    return {
      range: this.range(q),
      total: byStatus.reduce((s, r) => s + r._count._all, 0),
      open,
      overdue,
      resolvedToday: Number(today.n),
      byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
      bySeverity: Object.fromEntries(bySeverity.map((r) => [r.severity, r._count._all])),
      resolvedInRange: Number(res.resolved),
      avgResolutionMinutes: res.avg_min === null ? null : Math.round(Number(res.avg_min)),
      slaCompliancePct: withSla ? Math.round((Number(res.on_time) / withSla) * 1000) / 10 : null,
      avgRating: rating._avg.score === null ? null : Math.round(rating._avg.score * 100) / 100,
      ratingsCount: rating._count._all,
    };
  }

  private async timezone() {
    return (
      (await this.prisma.raw.tenant.findUnique({ where: { id: RequestCtx.tenantId() }, select: { timezone: true } }))?.timezone ?? 'UTC'
    );
  }

  /** Daily created / resolved counts over the range, in the tenant timezone (zero-filled). */
  async trend(q: AnalyticsQuery) {
    const { from, to } = this.range(q);
    const tz = await this.timezone();
    const extra = Prisma.join(
      [
        Prisma.sql`t."tenantId" = ${RequestCtx.tenantId()}::uuid`,
        q.campusId ? Prisma.sql`t."campusId" = ${q.campusId}::uuid` : Prisma.sql`TRUE`,
        q.buildingId ? Prisma.sql`t."buildingId" = ${q.buildingId}::uuid` : Prisma.sql`TRUE`,
        q.categoryId ? Prisma.sql`t."categoryId" = ${q.categoryId}::uuid` : Prisma.sql`TRUE`,
      ],
      ' AND ',
    );
    const rows = await this.prisma.raw.$queryRaw<{ day: Date; created: bigint; resolved: bigint }[]>`
      WITH days AS (
        SELECT generate_series((${from}::timestamptz AT TIME ZONE ${tz})::date,
                               (${to}::timestamptz AT TIME ZONE ${tz})::date, interval '1 day')::date AS day
      )
      SELECT d.day,
        (SELECT COUNT(*) FROM "Ticket" t WHERE ${extra} AND (t."createdAt" AT TIME ZONE ${tz})::date = d.day) AS created,
        (SELECT COUNT(*) FROM "Ticket" t WHERE ${extra} AND t."resolvedAt" IS NOT NULL AND (t."resolvedAt" AT TIME ZONE ${tz})::date = d.day) AS resolved
      FROM days d ORDER BY d.day`;
    return {
      range: { from, to },
      timezone: tz,
      points: rows.map((r) => ({ day: r.day.toISOString().slice(0, 10), created: Number(r.created), resolved: Number(r.resolved) })),
    };
  }

  /** SLA compliance by category × severity for tickets resolved in the period, plus currently breached open tickets. */
  async sla(q: AnalyticsQuery) {
    const rows = await this.prisma.raw.$queryRaw<
      { categoryId: string; code: string; name: unknown; severity: string; resolved: bigint; on_time: bigint; breached: bigint; avg_min: number | null }[]
    >`
      SELECT t."categoryId" AS "categoryId", c.code, c.name, t.severity::text AS severity,
             COUNT(*) AS resolved,
             COUNT(*) FILTER (WHERE t."resolvedAt" <= t."resolutionDueAt") AS on_time,
             COUNT(*) FILTER (WHERE t."slaBreachedAt" IS NOT NULL) AS breached,
             AVG(EXTRACT(EPOCH FROM (t."resolvedAt" - t."createdAt")) / 60) AS avg_min
      FROM "Ticket" t JOIN "Category" c ON c.id = t."categoryId" AND c."tenantId" = t."tenantId"
      WHERE ${this.base(q, Prisma.sql`t."resolvedAt"`)} AND t."resolvedAt" IS NOT NULL AND t."resolutionDueAt" IS NOT NULL
      GROUP BY t."categoryId", c.code, c.name, t.severity
      ORDER BY c.code, t.severity`;
    const openBreached = await this.prisma.db.ticket.count({
      where: { campusId: q.campusId, buildingId: q.buildingId, status: { in: [...OPEN_STATUSES] }, slaBreachedAt: { not: null } },
    });
    return {
      range: this.range(q),
      openBreached,
      rows: rows.map((r) => ({
        categoryId: r.categoryId,
        code: r.code,
        name: r.name,
        severity: r.severity,
        resolved: Number(r.resolved),
        onTime: Number(r.on_time),
        breached: Number(r.breached),
        compliancePct: Number(r.resolved) ? Math.round((Number(r.on_time) / Number(r.resolved)) * 1000) / 10 : null,
        avgResolutionMinutes: r.avg_min === null ? null : Math.round(Number(r.avg_min)),
      })),
    };
  }

  /** Ticket density by location (or by weekday × hour in the campus timezone). */
  async heatmap(q: HeatmapQuery) {
    const groupBy = q.groupBy ?? 'building';
    if (groupBy === 'weekday_hour') {
      const tz = (await this.prisma.raw.tenant.findUnique({ where: { id: RequestCtx.tenantId() }, select: { timezone: true } }))?.timezone ?? 'UTC';
      const rows = await this.prisma.raw.$queryRaw<{ dow: number; hour: number; count: bigint }[]>`
        SELECT EXTRACT(DOW FROM t."createdAt" AT TIME ZONE ${tz})::int AS dow,
               EXTRACT(HOUR FROM t."createdAt" AT TIME ZONE ${tz})::int AS hour,
               COUNT(*) AS count
        FROM "Ticket" t WHERE ${this.base(q)}
        GROUP BY 1, 2 ORDER BY 1, 2`;
      return { groupBy, timezone: tz, cells: rows.map((r) => ({ weekday: r.dow, hour: r.hour, count: Number(r.count) })) };
    }
    const spec = {
      building: { col: Prisma.sql`t."buildingId"`, table: Prisma.sql`"Building"` },
      floor: { col: Prisma.sql`t."floorId"`, table: Prisma.sql`"Floor"` },
      room: { col: Prisma.sql`t."roomId"`, table: Prisma.sql`"Room"` },
      category: { col: Prisma.sql`t."categoryId"`, table: Prisma.sql`"Category"` },
    }[groupBy];
    const rows = await this.prisma.raw.$queryRaw<{ id: string; name: unknown; total: bigint; open: bigint; critical: bigint; breached: bigint }[]>`
      SELECT x.id, x.name,
             COUNT(*) AS total,
             COUNT(*) FILTER (WHERE t.status::text = ANY(${[...OPEN_STATUSES]})) AS open,
             COUNT(*) FILTER (WHERE t.severity = 'CRITICAL') AS critical,
             COUNT(*) FILTER (WHERE t."slaBreachedAt" IS NOT NULL) AS breached
      FROM "Ticket" t JOIN ${spec.table} x ON x.id = ${spec.col} AND x."tenantId" = t."tenantId"
      WHERE ${this.base(q)}
      GROUP BY x.id, x.name
      ORDER BY total DESC`;
    return {
      groupBy,
      cells: rows.map((r) => ({ id: r.id, name: r.name, total: Number(r.total), open: Number(r.open), critical: Number(r.critical), breached: Number(r.breached) })),
    };
  }

  /** Per-technician performance in the period + current workload. */
  async technicians(q: AnalyticsQuery) {
    const rows = await this.prisma.raw.$queryRaw<
      { id: string; fullName: string; assigned: bigint; resolved: bigint; avg_min: number | null; breached: bigint; avg_rating: number | null }[]
    >`
      SELECT u.id, u."fullName" AS "fullName",
             COUNT(t.id) AS assigned,
             COUNT(t.id) FILTER (WHERE t."resolvedAt" IS NOT NULL) AS resolved,
             AVG(EXTRACT(EPOCH FROM (t."resolvedAt" - t."createdAt")) / 60) AS avg_min,
             COUNT(t.id) FILTER (WHERE t."slaBreachedAt" IS NOT NULL) AS breached,
             AVG(r.score) AS avg_rating
      FROM "User" u
      JOIN "Role" ro ON ro.id = u."roleId" AND ro.name = 'TECHNICIAN'
      LEFT JOIN "Ticket" t ON t."assigneeId" = u.id AND ${this.base(q)}
      LEFT JOIN "Rating" r ON r."ticketId" = t.id
      WHERE u."tenantId" = ${RequestCtx.tenantId()}::uuid AND u."isActive" = true
      GROUP BY u.id, u."fullName"
      ORDER BY resolved DESC, u."fullName"`;
    const workload = await this.prisma.db.ticket.groupBy({
      by: ['assigneeId'],
      where: { assigneeId: { in: rows.map((r) => r.id) }, status: { in: [...OPEN_STATUSES] } },
      _count: { _all: true },
    });
    const load = new Map(workload.map((w) => [w.assigneeId, w._count._all]));
    return {
      range: this.range(q),
      technicians: rows.map((r) => ({
        id: r.id,
        fullName: r.fullName,
        assigned: Number(r.assigned),
        resolved: Number(r.resolved),
        avgResolutionMinutes: r.avg_min === null ? null : Math.round(Number(r.avg_min)),
        slaBreaches: Number(r.breached),
        avgRating: num(r.avg_rating) === null ? null : Math.round(Number(r.avg_rating) * 100) / 100,
        openWorkload: load.get(r.id) ?? 0,
      })),
    };
  }

  /** Same room + same category reported repeatedly → candidates for preventive maintenance. */
  async recurringIssues(q: RecurringQuery) {
    const minCount = q.minCount ?? 3;
    const rows = await this.prisma.raw.$queryRaw<
      { roomId: string; roomCode: string; roomName: unknown; buildingName: unknown; categoryId: string; categoryName: unknown; count: bigint; last_at: Date; ticket_numbers: number[] }[]
    >`
      SELECT t."roomId" AS "roomId", rm.code AS "roomCode", rm.name AS "roomName", b.name AS "buildingName",
             t."categoryId" AS "categoryId", c.name AS "categoryName",
             COUNT(*) AS count, MAX(t."createdAt") AS last_at,
             (ARRAY_AGG(t.number ORDER BY t."createdAt" DESC))[1:10] AS ticket_numbers
      FROM "Ticket" t
      JOIN "Room" rm ON rm.id = t."roomId" AND rm."tenantId" = t."tenantId"
      JOIN "Building" b ON b.id = rm."buildingId" AND b."tenantId" = t."tenantId"
      JOIN "Category" c ON c.id = t."categoryId" AND c."tenantId" = t."tenantId"
      WHERE ${this.base(q)} AND t.status <> 'DUPLICATE' AND t.status <> 'CANCELLED'
      GROUP BY t."roomId", rm.code, rm.name, b.name, t."categoryId", c.name
      HAVING COUNT(*) >= ${minCount}
      ORDER BY count DESC, last_at DESC
      LIMIT ${q.limit ?? 50}`;
    return {
      range: this.range(q),
      minCount,
      items: rows.map((r) => ({ ...r, count: Number(r.count), lastAt: r.last_at, last_at: undefined })),
    };
  }
}
