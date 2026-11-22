import { Injectable, Logger } from '@nestjs/common';
import type { DeviceToken } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { env } from '../../../common/env';

export interface PushMessage {
  title: string;
  body: string;
  data?: Record<string, string>;
}
export interface PushResult {
  sent: number;
  /** Tokens the provider reported as no longer valid — caller should delete them. */
  invalidTokens: string[];
  errors: string[];
}

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';

/**
 * Push delivery. Expo tokens go through the Expo Push API (which fronts FCM/APNs);
 * raw FCM tokens use firebase-admin when FCM_SERVICE_ACCOUNT_PATH is configured.
 */
@Injectable()
export class PushChannel {
  private readonly logger = new Logger(PushChannel.name);
  private fcm?: Promise<{ send: (m: object) => Promise<string> } | null>;

  async send(tokens: DeviceToken[], msg: PushMessage): Promise<PushResult> {
    const result: PushResult = { sent: 0, invalidTokens: [], errors: [] };
    const expo = tokens.filter((t) => t.provider === 'EXPO').map((t) => t.token);
    const fcm = tokens.filter((t) => t.provider === 'FCM').map((t) => t.token);
    if (expo.length) await this.sendExpo(expo, msg, result);
    if (fcm.length) await this.sendFcm(fcm, msg, result);
    return result;
  }

  private async sendExpo(tokens: string[], msg: PushMessage, r: PushResult) {
    for (let i = 0; i < tokens.length; i += 100) {
      const chunk = tokens.slice(i, i + 100);
      const res = await fetch(EXPO_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(env.expoAccessToken ? { Authorization: `Bearer ${env.expoAccessToken}` } : {}),
        },
        body: JSON.stringify(
          chunk.map((to) => ({ to, title: msg.title, body: msg.body, data: msg.data, sound: 'default', priority: 'high' })),
        ),
      });
      if (!res.ok) {
        r.errors.push(`expo http ${res.status}`);
        continue;
      }
      const json = (await res.json()) as { data?: { status: string; details?: { error?: string }; message?: string }[] };
      json.data?.forEach((ticket, idx) => {
        if (ticket.status === 'ok') r.sent++;
        else if (ticket.details?.error === 'DeviceNotRegistered') r.invalidTokens.push(chunk[idx]);
        else r.errors.push(ticket.message ?? 'expo error');
      });
    }
  }

  private loadFcm() {
    this.fcm ??= (async () => {
      if (!env.fcmServiceAccountPath) return null;
      try {
        // Optional dependency — only loaded when FCM is configured (untyped on purpose so
        // the build doesn't require firebase-admin to be installed).
        const moduleName = 'firebase-admin';
        // eslint-disable-next-line @typescript-eslint/no-var-requires, @typescript-eslint/no-explicit-any
        const admin: any = require(moduleName);
        const credentials = JSON.parse(readFileSync(env.fcmServiceAccountPath, 'utf8'));
        const app = admin.apps.length ? admin.app() : admin.initializeApp({ credential: admin.credential.cert(credentials) });
        return { send: (m: object) => admin.messaging(app).send(m as never) };
      } catch (e) {
        this.logger.warn(`FCM disabled: ${(e as Error).message}`);
        return null;
      }
    })();
    return this.fcm;
  }

  private async sendFcm(tokens: string[], msg: PushMessage, r: PushResult) {
    const fcm = await this.loadFcm();
    if (!fcm) {
      r.errors.push('fcm not configured');
      return;
    }
    for (const token of tokens) {
      try {
        await fcm.send({ token, notification: { title: msg.title, body: msg.body }, data: msg.data });
        r.sent++;
      } catch (e) {
        const code = (e as { code?: string }).code ?? '';
        if (code.includes('registration-token-not-registered') || code.includes('invalid-argument')) r.invalidTokens.push(token);
        else r.errors.push(code || (e as Error).message);
      }
    }
  }
}
