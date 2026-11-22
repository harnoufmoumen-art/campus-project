import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Severity, SLAPolicy } from '@prisma/client';
import { Queue } from 'bullmq';
import { env } from '../../../common/env';
import { PrismaService } from '../../../common/prisma/prisma.service';

export const SLA_QUEUE = 'sla';
export type SlaJobName = 'sla-warning' | 'sla-breach' | 'auto-close';
export interface SlaJobData {
  tenantId: string;
  ticketId: string;
}

// BullMQ custom job ids must not contain ':'.
const jobId = (name: SlaJobName, ticketId: string) => `${name}-${ticketId}`;

export interface TenantSettings {
  autoCloseHours?: number;
  slaWarningPct?: number;
}

/** Pure helper (unit-testable): when the warning should fire. */
export function warningAt(dueAt: Date, windowMs: number, pct: number): Date {
  return new Date(dueAt.getTime() - windowMs * (1 - pct / 100));
}

/**
 * SLA timers as BullMQ delayed jobs (deterministic ids so they can be cancelled/rescheduled):
 *   sla-warning at 75 % of the resolution window, sla-breach at 100 % → escalation,
 *   auto-close N hours after RESOLVED if nobody verifies.
 * Jobs re-check the ticket when they fire, so a stale job is harmless.
 */
@Injectable()
export class SlaService {
  private readonly logger = new Logger(SlaService.name);

  constructor(
    @InjectQueue(SLA_QUEUE) private readonly queue: Queue<SlaJobData, unknown, SlaJobName>,
    private readonly prisma: PrismaService,
  ) {}

  /** Category-specific policy first, then the severity-wide fallback. */
  async findPolicy(categoryId: string, severity: Severity): Promise<SLAPolicy | null> {
    return (
      (await this.prisma.db.sLAPolicy.findFirst({ where: { isActive: true, severity, categoryId } })) ??
      (await this.prisma.db.sLAPolicy.findFirst({ where: { isActive: true, severity, categoryId: null } }))
    );
  }

  async tenantSettings(tenantId: string): Promise<Required<TenantSettings>> {
    const t = await this.prisma.raw.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } });
    const s = (t?.settings ?? {}) as TenantSettings;
    return {
      autoCloseHours: Number(s.autoCloseHours ?? env.autoCloseHours),
      slaWarningPct: Number(s.slaWarningPct ?? env.slaWarningPct),
    };
  }

  /** (Re)schedule warning + breach jobs for a ticket whose clock is running. */
  async schedule(ticket: {
    id: string;
    tenantId: string;
    createdAt: Date;
    resolutionDueAt: Date | null;
    slaWarnedAt?: Date | null;
    slaBreachedAt?: Date | null;
    slaPolicy?: { resolutionMinutes: number } | null;
  }) {
    await this.cancel(ticket.id);
    if (!ticket.resolutionDueAt) return;
    const { slaWarningPct } = await this.tenantSettings(ticket.tenantId);
    const due = ticket.resolutionDueAt;
    const windowMs = ticket.slaPolicy
      ? ticket.slaPolicy.resolutionMinutes * 60_000
      : Math.max(0, due.getTime() - ticket.createdAt.getTime());
    const now = Date.now();
    const data = { tenantId: ticket.tenantId, ticketId: ticket.id };
    const opts = { removeOnComplete: true, removeOnFail: 500, attempts: 3, backoff: { type: 'exponential', delay: 5000 } };

    if (!ticket.slaWarnedAt) {
      const warnAt = warningAt(due, windowMs, slaWarningPct).getTime();
      await this.queue.add('sla-warning', data, { ...opts, jobId: jobId('sla-warning', ticket.id), delay: Math.max(0, warnAt - now) });
    }
    if (!ticket.slaBreachedAt) {
      await this.queue.add('sla-breach', data, { ...opts, jobId: jobId('sla-breach', ticket.id), delay: Math.max(0, due.getTime() - now) });
    }
  }

  async cancel(ticketId: string) {
    await Promise.all(
      (['sla-warning', 'sla-breach'] as const).map((n) => this.queue.remove(jobId(n, ticketId)).catch(() => 0)),
    );
  }

  async scheduleAutoClose(tenantId: string, ticketId: string) {
    const { autoCloseHours } = await this.tenantSettings(tenantId);
    if (autoCloseHours <= 0) return;
    await this.cancelAutoClose(ticketId);
    await this.queue.add(
      'auto-close',
      { tenantId, ticketId },
      { jobId: jobId('auto-close', ticketId), delay: autoCloseHours * 3_600_000, removeOnComplete: true, removeOnFail: 500, attempts: 3 },
    );
    this.logger.debug(`Auto-close for ${ticketId} in ${autoCloseHours}h`);
  }

  async cancelAutoClose(ticketId: string) {
    await this.queue.remove(jobId('auto-close', ticketId)).catch(() => 0);
  }
}
