import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { RequestCtx } from '../../common/context/request-context';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TicketEventPayload, TicketEvents } from '../tickets/ticket.events';
import { RealtimeGateway, rooms } from './realtime.gateway';

/** Pushes lightweight ticket snapshots to dashboards and the involved users. */
@Injectable()
export class RealtimeListener {
  constructor(
    private readonly gateway: RealtimeGateway,
    private readonly prisma: PrismaService,
  ) {}

  @OnEvent(TicketEvents.created, { async: true })
  @OnEvent(TicketEvents.statusChanged, { async: true })
  @OnEvent(TicketEvents.slaWarning, { async: true })
  @OnEvent(TicketEvents.slaBreached, { async: true })
  @OnEvent(TicketEvents.commented, { async: true })
  async onTicketEvent(p: TicketEventPayload) {
    await RequestCtx.asTenant(p.tenantId, async () => {
      const t = await this.prisma.db.ticket.findUnique({
        where: { id: p.ticketId },
        select: {
          id: true, number: true, title: true, status: true, severity: true, categoryId: true, campusId: true,
          buildingId: true, roomId: true, reporterId: true, assigneeId: true, resolutionDueAt: true,
          slaWarnedAt: true, slaBreachedAt: true, updatedAt: true,
        },
      });
      if (!t) return;
      const event =
        p.event === TicketEvents.created ? 'ticket.created' : p.event === TicketEvents.commented ? 'ticket.commented' : 'ticket.updated';
      const targets = [
        rooms.role(p.tenantId, 'SUPERVISOR'),
        rooms.role(p.tenantId, 'MANAGER'),
        rooms.role(p.tenantId, 'ADMIN'),
        rooms.ticket(p.tenantId, t.id),
        rooms.user(p.tenantId, t.assigneeId ?? '-'),
      ];
      // Internal comments must not reach the reporter.
      if (!(p.event === TicketEvents.commented && p.isInternalComment)) targets.push(rooms.user(p.tenantId, t.reporterId));
      this.gateway.toRooms(targets, event, { cause: p.event, from: p.from, to: p.to, ticket: t });
    });
  }
}
