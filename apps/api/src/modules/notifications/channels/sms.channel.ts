import { Injectable, Logger } from '@nestjs/common';
import { env } from '../../../common/env';

/**
 * Optional SMS channel. The default "log" driver only logs; plug a provider
 * (Twilio, Vonage, a local aggregator…) in `send` keyed on SMS_DRIVER.
 */
@Injectable()
export class SmsChannel {
  private readonly logger = new Logger(SmsChannel.name);

  async send(to: string, text: string): Promise<'sent' | 'skipped'> {
    switch (env.smsDriver) {
      case 'log':
        this.logger.log(`[SMS → ${to}] ${text}`);
        return 'sent';
      default:
        this.logger.warn(`SMS driver "${env.smsDriver}" not implemented`);
        return 'skipped';
    }
  }
}
