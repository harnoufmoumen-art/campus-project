import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { translate, type Lang } from '@campus/i18n';
import { Job } from 'bullmq';
import { RequestCtx } from '../../common/context/request-context';
import { env } from '../../common/env';
import { I18nService } from '../../common/i18n/i18n.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EmailChannel } from './channels/email.channel';
import { PushChannel } from './channels/push.channel';
import { SmsChannel } from './channels/sms.channel';
import { NOTIFICATIONS_QUEUE } from './notifications.service';

/** Delivers PUSH / EMAIL / SMS notifications with retries; records status on the Notification row. */
@Processor(NOTIFICATIONS_QUEUE, { concurrency: 10 })
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly i18n: I18nService,
    private readonly push: PushChannel,
    private readonly email: EmailChannel,
    private readonly sms: SmsChannel,
  ) {
    super();
  }

  async process(job: Job<{ tenantId: string; notificationId: string }>) {
    const { tenantId, notificationId } = job.data;
    return RequestCtx.asTenant(tenantId, async () => {
      const n = await this.prisma.db.notification.findUnique({
        where: { id: notificationId },
        include: { user: { include: { deviceTokens: true } } },
      });
      if (!n || n.status === 'SENT') return 'skipped';
      const lang = n.language as Lang;

      try {
        let outcome: 'SENT' | 'SKIPPED' = 'SENT';
        if (n.channel === 'PUSH') {
          if (!n.user.deviceTokens.length) outcome = 'SKIPPED';
          else {
            const r = await this.push.send(n.user.deviceTokens, {
              title: n.title,
              body: n.body,
              data: { ticketId: n.ticketId ?? '', event: n.event, notificationId: n.id },
            });
            if (r.invalidTokens.length) await this.prisma.db.deviceToken.deleteMany({ where: { token: { in: r.invalidTokens } } });
            if (!r.sent && r.errors.length) throw new Error(r.errors.join('; '));
            if (!r.sent) outcome = 'SKIPPED';
          }
        } else if (n.channel === 'EMAIL') {
          const ov = await this.i18n.overrides(tenantId);
          await this.email.send({
            to: n.user.email,
            lang,
            subject: n.title,
            greeting: translate(lang, 'email.greeting', { name: n.user.fullName }, ov),
            body: n.body,
            ctaLabel: translate(lang, 'email.viewTicket', {}, ov),
            ctaUrl: n.ticketId ? `${env.publicWebUrl.replace(/\/$/, '')}/tickets/${n.ticketId}` : undefined,
            footer: translate(lang, 'email.footer', {}, ov),
          });
        } else if (n.channel === 'SMS') {
          if (!n.user.phone) outcome = 'SKIPPED';
          else if ((await this.sms.send(n.user.phone, `${n.title}: ${n.body}`)) === 'skipped') outcome = 'SKIPPED';
        }
        await this.prisma.db.notification.update({
          where: { id: n.id },
          data: { status: outcome, sentAt: outcome === 'SENT' ? new Date() : null, error: null },
        });
        return outcome;
      } catch (e) {
        const msg = (e as Error).message;
        const final = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        await this.prisma.db.notification.update({
          where: { id: n.id },
          data: { status: final ? 'FAILED' : 'PENDING', error: msg.slice(0, 1000) },
        });
        this.logger.warn(`Delivery ${n.channel} ${n.id} failed (attempt ${job.attemptsMade + 1}): ${msg}`);
        throw e;
      }
    });
  }
}
