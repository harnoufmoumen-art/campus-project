import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  NotificationChannel,
  NotificationEvent,
  Prisma,
  RecipientRole,
  type Language,
  type User,
} from '@prisma/client';
import { formatDate, formatDigits, interpolate, pickTranslation, translate, type Lang } from '@campus/i18n';
import { Queue } from 'bullmq';
import { RequestCtx } from '../../common/context/request-context';
import { I18nService } from '../../common/i18n/i18n.service';
import { pageArgs, paginated, PaginationQuery } from '../../common/http/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { EVENT_TO_NOTIFICATION, TicketEventPayload, TicketEvents } from '../tickets/ticket.events';
import { DEFAULT_NOTIFICATION_RULES, RuleSpec } from './default-rules';

export const NOTIFICATIONS_QUEUE = 'notifications';

type Recipient = Pick<User, 'id' | 'email' | 'phone' | 'fullName' | 'preferredLanguage' | 'digitStyle' | 'calendarPreference'>;
const RECIPIENT_SELECT = {
  id: true,
  email: true,
  phone: true,
  fullName: true,
  preferredLanguage: true,
  digitStyle: true,
  calendarPreference: true,
} satisfies Prisma.UserSelect;

/**
 * Event-driven notifications. For every ticket event:
 *   rule (tenant override or default) → recipients → per-recipient language →
 *   template (tenant NotificationTemplate or packages/i18n) → one Notification row per channel.
 * IN_APP is delivered immediately over WebSocket; PUSH/EMAIL/SMS go through a BullMQ queue with retries.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly i18n: I18nService,
    private readonly realtime: RealtimeGateway,
    @InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue: Queue,
  ) {}

  @OnEvent(TicketEvents.created, { async: true })
  @OnEvent(TicketEvents.assigned, { async: true })
  @OnEvent(TicketEvents.statusChanged, { async: true })
  @OnEvent(TicketEvents.slaWarning, { async: true })
  @OnEvent(TicketEvents.slaBreached, { async: true })
  @OnEvent(TicketEvents.resolved, { async: true })
  @OnEvent(TicketEvents.reopened, { async: true })
  @OnEvent(TicketEvents.closed, { async: true })
  @OnEvent(TicketEvents.assignmentNeeded, { async: true })
  @OnEvent(TicketEvents.commented, { async: true })
  async onTicketEvent(p: TicketEventPayload) {
    try {
      await RequestCtx.asTenant(p.tenantId, () => this.dispatch(p));
    } catch (e) {
      this.logger.error(`Notification dispatch failed for ${p.event}/${p.ticketId}: ${(e as Error).stack}`);
    }
  }

  private async rule(event: NotificationEvent): Promise<RuleSpec | null> {
    const row = await this.prisma.db.notificationRule.findFirst({ where: { event } });
    if (row) return row.enabled ? { channels: row.channels, recipients: row.recipients } : null;
    return DEFAULT_NOTIFICATION_RULES[event];
  }

  private async dispatch(p: TicketEventPayload) {
    const event = EVENT_TO_NOTIFICATION[p.event];
    // Status-change notifications are redundant with the more specific events.
    if (event === 'TICKET_STATUS_CHANGED' && ['ASSIGNED', 'RESOLVED', 'REOPENED', 'CLOSED'].includes(p.to ?? '')) return;
    const rule = await this.rule(event);
    if (!rule?.channels.length) return;

    const ticket = await this.prisma.db.ticket.findUnique({
      where: { id: p.ticketId },
      include: {
        room: { select: { code: true, name: true } },
        building: { select: { name: true } },
        campus: { select: { name: true, timezone: true } },
        reporter: { select: RECIPIENT_SELECT },
        assignee: { select: RECIPIENT_SELECT },
      },
    });
    if (!ticket) return;

    const recipients = await this.resolveRecipients(rule.recipients, ticket, p);
    if (!recipients.length) return;

    const comment = p.commentId
      ? await this.prisma.db.ticketComment.findUnique({ where: { id: p.commentId }, include: { author: { select: { fullName: true } } } })
      : null;
    const overrides = await this.i18n.overrides(p.tenantId);
    const templates = await this.prisma.db.notificationTemplate.findMany({ where: { event } });

    for (const user of recipients) {
      const lang = user.preferredLanguage as Lang;
      const t = (key: string) => translate(lang, key, {}, overrides);
      const date = (d: Date | null) =>
        d ? formatDate(d, { lang, digitStyle: user.digitStyle, calendar: user.calendarPreference, timeZone: ticket.campus.timezone }) : '—';
      const location = ticket.room
        ? `${pickTranslation(ticket.room.name as Record<Lang, string>, lang)}${ticket.building ? ` — ${pickTranslation(ticket.building.name as Record<Lang, string>, lang)}` : ''}`
        : pickTranslation((ticket.building?.name ?? ticket.campus.name) as Record<Lang, string>, lang);
      const vars = {
        ticketNumber: formatDigits(String(ticket.number), user.digitStyle),
        title: ticket.title,
        status: t(`status.${p.to ?? ticket.status}`),
        severity: t(`severity.${ticket.severity}`),
        location,
        dueAt: date(ticket.resolutionDueAt),
        reason: p.reason ?? '',
        technician: ticket.assignee?.fullName ?? '',
        author: comment?.author.fullName ?? '',
        comment: comment ? comment.body.slice(0, 140) : '',
        name: user.fullName,
      };

      for (const channel of rule.channels) {
        if (channel === 'EMAIL' && !user.email) continue;
        if (channel === 'SMS' && !user.phone) continue;
        const tpl = templates.find((x) => x.language === lang && x.channel === channel);
        const title = interpolate(tpl?.subject ?? translate(lang, `notifications.${event}.title`, {}, overrides), vars);
        const body = interpolate(tpl?.body ?? translate(lang, `notifications.${event}.body`, {}, overrides), vars);

        const n = await this.prisma.db.notification.create({
          data: {
            tenantId: p.tenantId,
            userId: user.id,
            ticketId: ticket.id,
            event,
            channel,
            language: lang as Language,
            title,
            body,
            data: { ticketId: ticket.id, ticketNumber: ticket.number, event, status: ticket.status },
            status: channel === 'IN_APP' ? 'SENT' : 'PENDING',
            sentAt: channel === 'IN_APP' ? new Date() : null,
          },
        });
        if (channel === 'IN_APP') {
          this.realtime.toUser(p.tenantId, user.id, 'notification.new', n);
        } else {
          await this.queue.add(
            'deliver',
            { tenantId: p.tenantId, notificationId: n.id },
            { attempts: 5, backoff: { type: 'exponential', delay: 10_000 }, removeOnComplete: true, removeOnFail: 1000 },
          );
        }
      }
    }
  }

  private async resolveRecipients(
    roles: RecipientRole[],
    ticket: { reporter: Recipient; assignee: Recipient | null; campusId: string },
    p: TicketEventPayload,
  ): Promise<Recipient[]> {
    const map = new Map<string, Recipient>();
    const add = (u?: Recipient | null) => u && map.set(u.id, u);

    if (roles.includes('REPORTER') && !(p.event === TicketEvents.commented && p.isInternalComment)) add(ticket.reporter);
    if (roles.includes('ASSIGNEE')) add(ticket.assignee);
    const staffRoles = [
      ...(roles.includes('SUPERVISORS') ? (['SUPERVISOR', 'MANAGER'] as const) : []),
      ...(roles.includes('ADMINS') ? (['ADMIN'] as const) : []),
    ];
    if (staffRoles.length) {
      const staff = await this.prisma.db.user.findMany({
        where: {
          isActive: true,
          role: { name: { in: [...staffRoles] } },
          // Supervisors bound to a campus only hear about their campus.
          OR: [{ campusId: null }, { campusId: ticket.campusId }],
        },
        select: RECIPIENT_SELECT,
      });
      staff.forEach(add);
    }
    // Don't notify people about their own actions.
    if (p.actorId) map.delete(p.actorId);
    return [...map.values()];
  }

  // ───────────── In-app inbox (used by both clients) ─────────────

  async inbox(userId: string, q: PaginationQuery & { unread?: boolean }) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.NotificationWhereInput = { userId, channel: 'IN_APP', ...(q.unread ? { readAt: null } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.db.notification.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.prisma.db.notification.count({ where }),
    ]);
    return paginated(items, total, page, pageSize);
  }

  async unreadCount(userId: string) {
    return { count: await this.prisma.db.notification.count({ where: { userId, channel: 'IN_APP', readAt: null } }) };
  }

  async markRead(userId: string, id: string) {
    await this.prisma.db.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  }

  async markAllRead(userId: string) {
    const { count } = await this.prisma.db.notification.updateMany({
      where: { userId, channel: 'IN_APP', readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: count };
  }

  /** Channels that a rule can use — exposed for config UIs. */
  static readonly CHANNELS = Object.values(NotificationChannel);
}
