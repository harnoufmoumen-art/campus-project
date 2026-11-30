import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma, RoleName, Severity, Ticket, TicketStatus } from '@prisma/client';
import { normalizeArabic, type Lang } from '@campus/i18n';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser, roleAllows } from '../../common/auth/decorators';
import { RequestCtx } from '../../common/context/request-context';
import { AppException, Errors } from '../../common/errors/app.exception';
import { pageArgs, paginated } from '../../common/http/pagination';
import { PrismaService, TenantTx } from '../../common/prisma/prisma.service';
import { MediaService } from '../media/media.service';
import { AutoAssignService } from './auto-assign.service';
import { buildSearchText } from './search-text';
import { SlaService } from './sla/sla.service';
import { ACTION_ROLES, checkTransition, OPEN_STATUSES, TicketAction, TransitionContext } from './status-machine';
import { TicketEventName, TicketEventPayload, TicketEvents } from './ticket.events';
import {
  AssignTicketDto,
  CreateCommentDto,
  CreateRatingDto,
  CreateTicketDto,
  MarkDuplicateDto,
  ResolveTicketDto,
  TicketListQuery,
  VerifyTicketDto,
} from './tickets.dto';

const STAFF_ROLES: RoleName[] = ['SUPERVISOR', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'];
/** Roles a ticket can be assigned to (managers can take on work themselves). */
const ASSIGNABLE_ROLES: RoleName[] = ['TECHNICIAN', 'MANAGER'];
const isStaff = (u: AuthUser) => STAFF_ROLES.includes(u.role);

const DETAIL_INCLUDE = {
  category: true,
  campus: true,
  building: true,
  floor: true,
  room: true,
  asset: true,
  reporter: { select: { id: true, fullName: true, preferredLanguage: true } },
  assignee: { select: { id: true, fullName: true, phone: true } },
  media: { orderBy: { createdAt: 'asc' } },
  comments: { orderBy: { createdAt: 'asc' }, include: { author: { select: { id: true, fullName: true } } } },
  history: { orderBy: { createdAt: 'asc' } },
  assignments: { orderBy: { createdAt: 'asc' } },
  rating: true,
} satisfies Prisma.TicketInclude;

const LIST_INCLUDE = {
  category: { select: { id: true, code: true, name: true } },
  building: { select: { id: true, code: true, name: true } },
  room: { select: { id: true, code: true, name: true } },
  assignee: { select: { id: true, fullName: true } },
  media: { where: { kind: 'BEFORE' }, take: 1, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.TicketInclude;

interface TransitionOpts {
  actor: AuthUser | null;
  action: TicketAction;
  to: TicketStatus;
  ctx?: TransitionContext;
  data?: Prisma.TicketUncheckedUpdateManyInput;
  reason?: string | null;
  /** Extra writes in the same transaction (media, assignments…). */
  extra?: (tx: TenantTx, ticket: Ticket) => Promise<unknown>;
  events?: TicketEventName[];
  technicianId?: string | null;
}

@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly audit: AuditService,
    private readonly autoAssign: AutoAssignService,
    private readonly sla: SlaService,
    private readonly events: EventEmitter2,
  ) {}

  private get db() {
    return this.prisma.db;
  }

  // ───────────────────────────── Queries ─────────────────────────────

  async list(q: TicketListQuery, scope: Prisma.TicketWhereInput = {}) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.TicketWhereInput = { AND: [scope, this.filters(q)] };
    const [items, total] = await Promise.all([
      this.db.ticket.findMany({ where, skip, take, orderBy: this.order(q.sort), include: LIST_INCLUDE }),
      this.db.ticket.count({ where }),
    ]);
    const signed = await Promise.all(items.map(async (t) => ({ ...t, media: await this.media.sign(t.media) })));
    return paginated(signed, total, page, pageSize);
  }

  filters(q: TicketListQuery): Prisma.TicketWhereInput {
    const and: Prisma.TicketWhereInput[] = [];
    if (q.status?.length) and.push({ status: { in: q.status } });
    if (q.severity?.length) and.push({ severity: { in: q.severity } });
    if (q.categoryId) and.push({ categoryId: q.categoryId });
    if (q.campusId) and.push({ campusId: q.campusId });
    if (q.buildingId) and.push({ buildingId: q.buildingId });
    if (q.roomId) and.push({ roomId: q.roomId });
    if (q.technicianId) and.push({ assigneeId: q.technicianId });
    if (q.reporterId) and.push({ reporterId: q.reporterId });
    if (q.from || q.to) and.push({ createdAt: { gte: q.from ? new Date(q.from) : undefined, lt: q.to ? new Date(q.to) : undefined } });
    if (q.breached) and.push({ slaBreachedAt: { not: null } });
    if (q.search?.trim()) {
      const raw = q.search.trim();
      const num = /^#?(\d{1,9})$/.exec(raw);
      const normalized = normalizeArabic(raw);
      and.push({
        OR: [
          // Trigram GIN index on search_text makes this LIKE '%…%' fast.
          { searchText: { contains: normalized } },
          ...(num ? [{ number: Number(num[1]) }] : []),
        ],
      });
    }
    return { AND: and };
  }

  private order(sort?: string): Prisma.TicketOrderByWithRelationInput[] {
    if (!sort) return [{ createdAt: 'desc' }];
    const desc = sort.startsWith('-');
    const field = sort.replace(/^-/, '') as 'createdAt' | 'updatedAt' | 'resolutionDueAt' | 'severity';
    const dir = desc ? 'desc' : 'asc';
    if (field === 'resolutionDueAt') return [{ resolutionDueAt: { sort: dir, nulls: 'last' } }, { createdAt: 'desc' }];
    return [{ [field]: dir } as Prisma.TicketOrderByWithRelationInput, { createdAt: 'desc' }];
  }

  mine(user: AuthUser, q: TicketListQuery) {
    return this.list(q, { reporterId: user.id });
  }

  assigned(user: AuthUser, q: TicketListQuery) {
    const scope: Prisma.TicketWhereInput = { assigneeId: user.id };
    if (!q.status?.length) scope.status = { in: [...OPEN_STATUSES, 'RESOLVED'] };
    return this.list(q, scope);
  }

  /** Visibility: reporters see their own; technicians see tickets assigned (now or before) to them; staff see all. */
  private visibility(user: AuthUser): Prisma.TicketWhereInput {
    if (isStaff(user)) return {};
    if (user.role === 'TECHNICIAN') return { OR: [{ assigneeId: user.id }, { assignments: { some: { technicianId: user.id } } }] };
    return { reporterId: user.id };
  }

  async get(user: AuthUser, id: string) {
    return this.detail({ id, ...this.visibility(user) }, user.role === 'REPORTER');
  }

  private async detail(where: Prisma.TicketWhereInput, hideInternal: boolean) {
    const t = await this.db.ticket.findFirst({ where, include: DETAIL_INCLUDE });
    if (!t) throw Errors.notFound('ticket');
    const comments = hideInternal ? t.comments.filter((c) => !c.isInternal) : t.comments;
    return { ...t, comments, media: await this.media.sign(t.media) };
  }

  private async load(id: string) {
    const t = await this.db.ticket.findUnique({ where: { id }, include: { slaPolicy: true } });
    if (!t) throw Errors.notFound('ticket');
    return t;
  }

  // ───────────────────────────── Create ─────────────────────────────

  async create(user: AuthUser, dto: CreateTicketDto) {
    // Reporters must attach a photo/video/voice note; staff (manager, supervisor, admin)
    // may log a report without one, e.g. a problem phoned in to the maintenance desk.
    if (!dto.media?.length && !isStaff(user)) throw Errors.beforeMediaRequired();

    const category = await this.db.category.findFirst({ where: { id: dto.categoryId, isActive: true } });
    if (!category) throw Errors.notFound('category');

    // Resolve location: asset → room → building/campus.
    let roomId = dto.roomId ?? null;
    if (dto.assetId) {
      const asset = await this.db.asset.findUnique({ where: { id: dto.assetId } });
      if (!asset) throw Errors.notFound('asset');
      roomId = asset.roomId;
    }
    let loc: { campusId: string; buildingId: string | null; floorId: string | null; roomId: string | null };
    const names: unknown[] = [category.name];
    if (roomId) {
      const room = await this.db.room.findUnique({ where: { id: roomId }, include: { building: true, floor: true, campus: true } });
      if (!room) throw Errors.notFound('room');
      loc = { campusId: room.campusId, buildingId: room.buildingId, floorId: room.floorId, roomId: room.id };
      names.push(room.code, room.name, room.building.name, room.campus.name);
    } else {
      const campus = await this.db.campus.findUnique({ where: { id: dto.campusId! } });
      if (!campus) throw Errors.notFound('campus');
      let buildingId: string | null = null;
      if (dto.buildingId) {
        const b = await this.db.building.findFirst({ where: { id: dto.buildingId, campusId: campus.id } });
        if (!b) throw Errors.notFound('building');
        buildingId = b.id;
        names.push(b.name);
      }
      loc = { campusId: campus.id, buildingId, floorId: null, roomId: null };
      names.push(campus.name);
    }

    const severity = dto.severity ?? category.defaultSeverity;
    const policy = await this.sla.findPolicy(category.id, severity);
    const now = new Date();
    const mediaRows = await this.media.prepare(dto.media ?? [], 'BEFORE', user.id);
    const searchText = buildSearchText(dto.title, dto.description, names);
    const originalLanguage = (dto.originalLanguage ?? RequestCtx.lang()) as Lang;

    const ticket = await this.db.$transaction(async (tx) => {
      const created = await tx.ticket.create({
        data: {
          tenantId: user.tenantId,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          originalLanguage,
          searchText,
          severity,
          categoryId: category.id,
          ...loc,
          assetId: dto.assetId ?? null,
          reporterId: user.id,
          slaPolicyId: policy?.id ?? null,
          responseDueAt: policy ? new Date(now.getTime() + policy.responseMinutes * 60_000) : null,
          resolutionDueAt: policy ? new Date(now.getTime() + policy.resolutionMinutes * 60_000) : null,
          media: { createMany: { data: mediaRows } },
        },
        include: { media: true, slaPolicy: true },
      });
      await tx.ticketStatusHistory.create({
        data: { tenantId: user.tenantId, ticketId: created.id, fromStatus: null, toStatus: 'NEW', actorId: user.id },
      });
      await this.audit.log({ action: 'ticket.create', entity: 'Ticket', entityId: created.id, after: { ...created, media: undefined } }, tx);
      return created;
    });

    await this.media.queueThumbnails(ticket.media);
    await this.sla.schedule(ticket);
    this.emit({ event: TicketEvents.created, tenantId: user.tenantId, ticketId: ticket.id, actorId: user.id, to: 'NEW' });

    await this.tryAutoAssign(ticket.id);
    return this.detail({ id: ticket.id }, !isStaff(user));
  }

  /**
   * Auto-assignment: category skill → location → on shift → lowest workload.
   * Falls back to ASSIGNMENT_NEEDED (supervisors are notified to assign manually).
   */
  async tryAutoAssign(ticketId: string, exclude: string[] = []): Promise<boolean> {
    const ticket = await this.load(ticketId);
    try {
      const tech = await this.autoAssign.findBest(
        { categoryId: ticket.categoryId, campusId: ticket.campusId, buildingId: ticket.buildingId },
        exclude,
      );
      if (tech) {
        await this.applyAssignment(ticket, tech.id, null, 'AUTO');
        return true;
      }
    } catch (e) {
      this.logger.error(`Auto-assign failed for ${ticketId}: ${(e as Error).message}`);
    }
    if (ticket.status === 'ASSIGNED') {
      // Declined and nobody else available → back to the queue.
      await this.transition(ticket, {
        actor: null,
        action: 'assign',
        to: 'NEW',
        data: { assigneeId: null },
        reason: 'no-eligible-technician',
        events: [TicketEvents.statusChanged],
      });
    }
    this.emit({ event: TicketEvents.assignmentNeeded, tenantId: ticket.tenantId, ticketId, actorId: null });
    return false;
  }

  // ───────────────────────────── Lifecycle actions ─────────────────────────────

  async assign(user: AuthUser, id: string, dto: AssignTicketDto) {
    this.requireRole(user, 'assign');
    const ticket = await this.load(id);
    const tech = await this.db.user.findFirst({ where: { id: dto.technicianId, isActive: true, role: { name: { in: ASSIGNABLE_ROLES } } } });
    if (!tech) throw Errors.technicianNotEligible();
    await this.applyAssignment(ticket, tech.id, user, 'MANUAL', dto.note);
    return this.get(user, id);
  }

  /** "Auto-assign" button: let the system pick the best technician now (staff only). */
  async autoAssignNow(user: AuthUser, id: string) {
    this.requireRole(user, 'assign');
    const ticket = await this.load(id);
    const tech = await this.autoAssign.findBest({ categoryId: ticket.categoryId, campusId: ticket.campusId, buildingId: ticket.buildingId });
    if (!tech) throw Errors.noEligibleTechnician();
    await this.applyAssignment(ticket, tech.id, user, 'AUTO');
    return this.get(user, id);
  }

  private async applyAssignment(ticket: Ticket, technicianId: string, actor: AuthUser | null, method: 'AUTO' | 'MANUAL', note?: string) {
    await this.transition(ticket, {
      actor,
      action: 'assign',
      to: 'ASSIGNED',
      data: { assigneeId: technicianId, acceptedAt: null },
      reason: note ?? (method === 'AUTO' ? 'auto-assigned' : null),
      technicianId,
      events: [TicketEvents.assigned],
      extra: async (tx, t) => {
        await tx.assignment.updateMany({
          where: { ticketId: t.id, status: { in: ['PENDING', 'ACCEPTED'] } },
          data: { status: 'SUPERSEDED', respondedAt: new Date() },
        });
        await tx.assignment.create({
          data: { tenantId: t.tenantId, ticketId: t.id, technicianId, assignedById: actor?.id ?? null, method },
        });
      },
    });
  }

  async accept(user: AuthUser, id: string) {
    this.requireRole(user, 'accept');
    const ticket = await this.load(id);
    this.requireAssignee(user, ticket);
    await this.transition(ticket, {
      actor: user,
      action: 'accept',
      to: 'ACCEPTED',
      data: { acceptedAt: new Date() },
      extra: (tx, t) =>
        tx.assignment.updateMany({
          where: { ticketId: t.id, technicianId: user.id, status: 'PENDING' },
          data: { status: 'ACCEPTED', respondedAt: new Date() },
        }),
    });
    return this.get(user, id);
  }

  async decline(user: AuthUser, id: string, reason: string) {
    this.requireRole(user, 'decline');
    const ticket = await this.load(id);
    this.requireAssignee(user, ticket);
    if (ticket.status !== 'ASSIGNED') throw Errors.invalidTransition(ticket.status, 'NEW');
    if (!reason?.trim()) throw Errors.reasonRequired();

    await this.db.$transaction(async (tx) => {
      await tx.assignment.updateMany({
        where: { ticketId: id, technicianId: user.id, status: 'PENDING' },
        data: { status: 'DECLINED', declineReason: reason, respondedAt: new Date() },
      });
      await this.audit.log({ action: 'ticket.decline', entity: 'Ticket', entityId: id, after: { reason } }, tx);
    });
    // Try the next best technician, excluding everyone who already declined this ticket.
    const declined = await this.db.assignment.findMany({ where: { ticketId: id, status: 'DECLINED' }, select: { technicianId: true } });
    await this.tryAutoAssign(id, declined.map((d) => d.technicianId));
    return { ok: true };
  }

  /** ACCEPTED|REOPENED → IN_PROGRESS, or resume from ON_HOLD. */
  async start(user: AuthUser, id: string) {
    this.requireRole(user, 'start');
    const ticket = await this.load(id);
    if (user.role === 'TECHNICIAN') this.requireAssignee(user, ticket);
    const resuming = ticket.status === 'ON_HOLD';
    const now = new Date();
    let resolutionDueAt = ticket.resolutionDueAt;
    if (resuming && ticket.slaPausedAt && resolutionDueAt) {
      // Push the deadline by the time spent on hold.
      resolutionDueAt = new Date(resolutionDueAt.getTime() + (now.getTime() - ticket.slaPausedAt.getTime()));
    }
    const updated = await this.transition(ticket, {
      actor: user,
      action: resuming ? 'resume' : 'start',
      to: 'IN_PROGRESS',
      data: { startedAt: ticket.startedAt ?? now, slaPausedAt: null, holdReason: null, resolutionDueAt },
    });
    if (resuming) await this.sla.schedule({ ...updated, slaPolicy: ticket.slaPolicy });
    return this.get(user, id);
  }

  async hold(user: AuthUser, id: string, reason: string) {
    this.requireRole(user, 'hold');
    const ticket = await this.load(id);
    if (user.role === 'TECHNICIAN') this.requireAssignee(user, ticket);
    await this.transition(ticket, {
      actor: user,
      action: 'hold',
      to: 'ON_HOLD',
      ctx: { reason },
      reason,
      data: { holdReason: reason, slaPausedAt: new Date() },
    });
    await this.sla.cancel(id); // clock paused
    return this.get(user, id);
  }

  async resolve(user: AuthUser, id: string, dto: ResolveTicketDto) {
    this.requireRole(user, 'resolve');
    const ticket = await this.load(id);
    if (user.role === 'TECHNICIAN') this.requireAssignee(user, ticket);
    const rows = await this.media.prepare(dto.media ?? [], 'AFTER', user.id);
    const existingAfter = await this.db.ticketMedia.count({ where: { ticketId: id, kind: 'AFTER' } });

    const createdMedia: { id: string; type: 'IMAGE' | 'VIDEO' | 'AUDIO'; url: string; thumbnailUrl: string | null }[] = [];
    await this.transition(ticket, {
      actor: user,
      action: 'resolve',
      to: 'RESOLVED',
      ctx: { afterMediaCount: existingAfter + rows.length, resolutionNote: dto.note },
      data: { resolvedAt: new Date(), resolutionNote: dto.note.trim() },
      events: [TicketEvents.resolved],
      extra: async (tx, t) => {
        for (const r of rows) {
          createdMedia.push(await tx.ticketMedia.create({ data: { ...r, ticketId: t.id } }));
        }
        // Defense in depth: re-check inside the transaction that AFTER media exists.
        const count = await tx.ticketMedia.count({ where: { ticketId: t.id, kind: 'AFTER' } });
        if (count < 1) throw Errors.afterMediaRequired();
      },
    });
    await this.media.queueThumbnails(createdMedia);
    await this.sla.cancel(id);
    await this.sla.scheduleAutoClose(ticket.tenantId, id);
    return this.get(user, id);
  }

  async verify(user: AuthUser, id: string, dto: VerifyTicketDto) {
    const action: TicketAction = dto.decision === 'confirm' ? 'confirm' : 'reject';
    this.requireRole(user, action);
    const ticket = await this.load(id);
    if (user.role === 'REPORTER' && ticket.reporterId !== user.id) throw Errors.forbidden();

    if (action === 'confirm') {
      await this.transition(ticket, { actor: user, action, to: 'CLOSED', data: { closedAt: new Date() }, events: [TicketEvents.closed] });
      await this.sla.cancelAutoClose(id);
    } else {
      const now = new Date();
      const due = ticket.slaPolicy ? new Date(now.getTime() + ticket.slaPolicy.resolutionMinutes * 60_000) : ticket.resolutionDueAt;
      const updated = await this.transition(ticket, {
        actor: user,
        action,
        to: 'REOPENED',
        ctx: { reason: dto.reason },
        reason: dto.reason,
        data: { reopenCount: { increment: 1 }, resolvedAt: null, resolutionDueAt: due, slaWarnedAt: null },
        events: [TicketEvents.reopened],
      });
      await this.sla.cancelAutoClose(id);
      await this.sla.schedule({ ...updated, slaBreachedAt: null, slaPolicy: ticket.slaPolicy });
    }
    return this.get(user, id);
  }

  async cancel(user: AuthUser, id: string, reason: string) {
    this.requireRole(user, 'cancel');
    const ticket = await this.load(id);
    if (user.role === 'REPORTER') {
      // Reporters may withdraw their own ticket only before work starts.
      if (ticket.reporterId !== user.id) throw Errors.forbidden();
      if (!['NEW', 'ASSIGNED'].includes(ticket.status)) throw Errors.invalidTransition(ticket.status, 'CANCELLED');
    }
    await this.transition(ticket, {
      actor: user,
      action: 'cancel',
      to: 'CANCELLED',
      ctx: { reason },
      reason,
      data: { cancelReason: reason, closedAt: new Date() },
    });
    await this.sla.cancel(id);
    return this.get(user, id);
  }

  async markDuplicate(user: AuthUser, id: string, dto: MarkDuplicateDto) {
    this.requireRole(user, 'markDuplicate');
    if (dto.duplicateOfId === id) throw Errors.duplicateOfSelf();
    const ticket = await this.load(id);
    const original = await this.db.ticket.findUnique({ where: { id: dto.duplicateOfId } });
    if (!original) throw Errors.notFound('ticket');
    await this.transition(ticket, {
      actor: user,
      action: 'markDuplicate',
      to: 'DUPLICATE',
      reason: `#${original.number}`,
      data: { duplicateOfId: original.id, closedAt: new Date() },
    });
    await this.sla.cancel(id);
    return this.get(user, id);
  }

  /** Called by the auto-close BullMQ job. */
  async autoClose(id: string) {
    const ticket = await this.db.ticket.findUnique({ where: { id } });
    if (!ticket || ticket.status !== 'RESOLVED') return 'skipped';
    await this.transition(ticket, {
      actor: null,
      action: 'autoClose',
      to: 'CLOSED',
      reason: 'auto-closed: no verification',
      data: { closedAt: new Date() },
      events: [TicketEvents.closed],
    });
    return 'closed';
  }

  // ───────────────────────────── Comments & rating ─────────────────────────────

  async comment(user: AuthUser, id: string, dto: CreateCommentDto) {
    const ticket = await this.db.ticket.findFirst({ where: { id, ...this.visibility(user) } });
    if (!ticket) throw Errors.notFound('ticket');
    const isInternal = !!dto.isInternal && user.role !== 'REPORTER';
    const c = await this.db.ticketComment.create({
      data: { tenantId: user.tenantId, ticketId: id, authorId: user.id, body: dto.body.trim(), isInternal },
      include: { author: { select: { id: true, fullName: true } } },
    });
    // Comments are searchable too.
    await this.db.ticket.update({
      where: { id },
      data: { searchText: `${ticket.searchText} ${normalizeArabic(dto.body)}`.slice(0, 20_000) },
    });
    this.emit({
      event: TicketEvents.commented,
      tenantId: user.tenantId,
      ticketId: id,
      actorId: user.id,
      commentId: c.id,
      isInternalComment: isInternal,
    });
    return c;
  }

  async rate(user: AuthUser, id: string, dto: CreateRatingDto) {
    const ticket = await this.db.ticket.findUnique({ where: { id }, include: { rating: true } });
    if (!ticket) throw Errors.notFound('ticket');
    if (ticket.reporterId !== user.id || !['RESOLVED', 'CLOSED'].includes(ticket.status)) throw Errors.ratingNotAllowed();
    if (ticket.rating) throw Errors.ratingExists();
    const rating = await this.db.rating.create({
      data: { tenantId: user.tenantId, ticketId: id, raterId: user.id, score: dto.score, comment: dto.comment ?? null },
    });
    await this.audit.log({ action: 'ticket.rate', entity: 'Ticket', entityId: id, after: rating });
    return rating;
  }

  // ───────────────────────────── Priority & audit ─────────────────────────────

  /**
   * Change severity (priority). Re-resolves the SLA policy and recomputes the deadlines
   * from the ticket's creation time; running SLA timers are rescheduled.
   */
  async changeSeverity(user: AuthUser, id: string, severity: Severity, reason?: string) {
    const ticket = await this.load(id);
    if (ticket.severity === severity) return this.get(user, id);
    if (!OPEN_STATUSES.includes(ticket.status)) throw Errors.invalidTransition(ticket.status, ticket.status);
    const policy = await this.sla.findPolicy(ticket.categoryId, severity);
    const base = ticket.createdAt.getTime();
    const updated = await this.db.$transaction(async (tx) => {
      const t = await tx.ticket.update({
        where: { id },
        data: {
          severity,
          slaPolicyId: policy?.id ?? null,
          responseDueAt: policy ? new Date(base + policy.responseMinutes * 60_000) : null,
          resolutionDueAt: policy ? new Date(base + policy.resolutionMinutes * 60_000) : null,
          slaWarnedAt: null,
        },
        include: { slaPolicy: true },
      });
      await this.audit.log(
        { action: 'ticket.severity', entity: 'Ticket', entityId: id, before: { severity: ticket.severity }, after: { severity, reason } },
        tx,
      );
      return t;
    });
    if (ticket.status !== 'ON_HOLD') await this.sla.schedule(updated);
    this.emit({ event: TicketEvents.statusChanged, tenantId: ticket.tenantId, ticketId: id, actorId: user.id, from: ticket.status, to: ticket.status, reason: reason ?? null });
    return this.get(user, id);
  }

  /** Audit trail for one ticket (staff only), newest first. */
  async auditTrail(id: string) {
    await this.load(id);
    return this.db.auditLog.findMany({
      where: { entity: 'Ticket', entityId: id },
      orderBy: { createdAt: 'desc' },
      include: { actor: { select: { id: true, fullName: true } } },
      take: 500,
    });
  }

  // ───────────────────────────── Core transition ─────────────────────────────

  /**
   * The single place where a ticket changes status. Validates against the state machine,
   * uses optimistic concurrency (status must still be `from`), and writes
   * TicketStatusHistory + AuditLog in the same transaction. Events are emitted after commit.
   */
  async transition(ticket: Ticket, opts: TransitionOpts): Promise<Ticket> {
    const from = ticket.status;
    const err = checkTransition(from, opts.to, opts.ctx ?? { reason: opts.reason });
    if (err) throw this.toException(err, from, opts.to);

    const updated = await this.db.$transaction(async (tx) => {
      const { count } = await tx.ticket.updateMany({
        where: { id: ticket.id, status: from },
        data: { ...(opts.data ?? {}), status: opts.to },
      });
      if (!count) throw Errors.conflict({ reason: 'ticket status changed concurrently' });
      if (opts.extra) await opts.extra(tx, ticket);
      await tx.ticketStatusHistory.create({
        data: {
          tenantId: ticket.tenantId,
          ticketId: ticket.id,
          fromStatus: from,
          toStatus: opts.to,
          actorId: opts.actor?.id ?? null,
          reason: opts.reason ?? null,
        },
      });
      const after = await tx.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
      await this.audit.log(
        {
          action: `ticket.${opts.action}`,
          entity: 'Ticket',
          entityId: ticket.id,
          actorId: opts.actor?.id ?? null,
          before: { status: from, assigneeId: ticket.assigneeId },
          after: { status: after.status, assigneeId: after.assigneeId, reason: opts.reason ?? undefined },
        },
        tx,
      );
      return after;
    });

    const base = { tenantId: ticket.tenantId, ticketId: ticket.id, actorId: opts.actor?.id ?? null, from, to: opts.to, reason: opts.reason ?? null, technicianId: opts.technicianId ?? updated.assigneeId };
    // Always broadcast a generic status change (real-time UI); plus specific events for notifications.
    this.emit({ ...base, event: TicketEvents.statusChanged });
    for (const e of opts.events ?? []) if (e !== TicketEvents.statusChanged) this.emit({ ...base, event: e });
    return updated;
  }

  private toException(err: NonNullable<ReturnType<typeof checkTransition>>, from: TicketStatus, to: TicketStatus): AppException {
    switch (err.code) {
      case 'AFTER_MEDIA_REQUIRED':
        return Errors.afterMediaRequired();
      case 'RESOLUTION_NOTE_REQUIRED':
        return Errors.resolutionNoteRequired();
      case 'REASON_REQUIRED':
        return Errors.reasonRequired();
      default:
        return Errors.invalidTransition(from, to);
    }
  }

  private requireRole(user: AuthUser, action: TicketAction) {
    if (!roleAllows(user.role, ACTION_ROLES[action])) throw Errors.forbidden();
  }

  private requireAssignee(user: AuthUser, ticket: Ticket) {
    if (user.role === 'TECHNICIAN' && ticket.assigneeId !== user.id) throw Errors.notAssignee();
  }

  private emit(payload: TicketEventPayload) {
    // Listeners are async and isolated; a failing notification must never break the request.
    this.events.emitAsync(payload.event, payload).catch((e) => this.logger.error(`Event ${payload.event} failed: ${e?.message}`));
  }
}
