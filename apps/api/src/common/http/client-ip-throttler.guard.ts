import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Rate-limit by the real visitor, not by the hosting proxy.
 *
 * Behind Render (Cloudflare → Render proxy → API) `req.ip` is the proxy's address, so
 * every user shared one login budget. Cloudflare sets CF-Connecting-IP itself and
 * overwrites any value a client sends, so it cannot be spoofed to dodge the limit.
 * Locally (no Cloudflare) the socket address is used as before.
 */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const cf = req.headers?.['cf-connecting-ip'];
    return (typeof cf === 'string' && cf) || req.ip;
  }
}
