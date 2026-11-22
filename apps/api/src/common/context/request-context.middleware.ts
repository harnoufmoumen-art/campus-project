import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { resolveLanguage } from '@campus/i18n';
import { RequestCtx } from './request-context';

/** Opens the AsyncLocalStorage scope for each HTTP request and resolves the language. */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    const header = req.headers['accept-language'];
    RequestCtx.run(
      {
        lang: resolveLanguage(header),
        langFromHeader: Boolean(header),
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      },
      next,
    );
  }
}
