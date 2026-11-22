import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Job } from 'bullmq';
import { AuditService } from '../../../common/audit/audit.service';
import { RequestCtx } from '../../../common/context/request-context';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { SLA_RUNNING_STATUSES } from '../status-machine';
import { TicketEventPayload, TicketEvents } from '../ticket.events';
import { TicketsService } from '../tickets.service';
import { SLA_QUEUE, SlaJobData, SlaJobName } from './sla.service';

@Processor(SLA_QUEUE)
export class SlaProcessor extends WorkerHost {
  private readonly logger = new Logger(SlaProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventEmitter2,
    private readonly tickets: TicketsService,
  ) {
    super();
  }

  async process(job: Job<SlaJobData, unknown, SlaJobName>) {
    const { tenantId, ticketId } = job.data;
    return RequestCtx.asTenant(tenantId, async () => {
      switch (job.name) {
        case 'sla-warning':
          return this.warn(tenantId, ticketId);
        case 'sla-breach':
          return this.breach(tenantId, ticketId);
        case 'auto-close':
          return this.tickets.autoClose(ticketId);
      }
    });
  }

  private async warn(tenantId: string, ticketId: string) {
    // Conditional update = idempotent even if the job runs twice.
    const { count } = await this.prisma.db.ticket.updateMany({
      where: { id: ticketId, slaWarnedAt: null, status: { in: [...SLA_RUNNING_STATUSES] } },
      data: { slaWarnedAt: new Date() },
    });
    if (!count) return 'skipped';
    this.emit({ event: TicketEvents.slaWarning, tenantId, ticketId, actorId: null });
    return 'warned';
  }

  private async breach(tenantId: string, ticketId: string) {
    const { count } = await this.prisma.db.ticket.updateMany({
      where: { id: ticketId, slaBreachedAt: null, status: { in: [...SLA_RUNNING_STATUSES] } },
      data: { slaBreachedAt: new Date(), escalationLevel: { increment: 1 } },
    });
    if (!count) return 'skipped';
    await this.audit.log({ action: 'ticket.sla_breached', entity: 'Ticket', entityId: ticketId, actorId: null });
    this.logger.warn(`SLA breached for ticket ${ticketId} — escalating`);
    // Escalation: notification rules route SLA_BREACHED to supervisors + admins.
    this.emit({ event: TicketEvents.slaBreached, tenantId, ticketId, actorId: null });
    return 'breached';
  }

  private emit(p: TicketEventPayload) {
    this.events.emit(p.event, p);
  }
}
