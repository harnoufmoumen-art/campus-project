import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { I18nService } from '../i18n/i18n.service';
import { AppException } from './app.exception';

/**
 * Converts every error into `{ statusCode, code, message, details? }` with
 * `message` localized into the request language.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  constructor(private readonly i18n: I18nService) {}

  async catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() !== 'http') return;
    const res = host.switchToHttp().getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let key = 'errors.internal';
    let params: Record<string, unknown> = {};
    let details: unknown;

    if (exception instanceof AppException) {
      status = exception.getStatus();
      key = exception.key;
      params = { ...exception.params };
      details = exception.details;
    } else if (exception instanceof ThrottlerException) {
      status = HttpStatus.TOO_MANY_REQUESTS;
      key = 'errors.tooManyRequests';
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        key = 'errors.conflict';
        details = { fields: exception.meta?.target };
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        key = 'errors.notFound';
        params = { entityKey: 'entity.record' };
      } else if (exception.code === 'P2003') {
        status = HttpStatus.UNPROCESSABLE_ENTITY;
        key = 'errors.validation';
        details = { field: exception.meta?.field_name };
      } else {
        this.logger.error(exception.message, exception.stack);
      }
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      key =
        status === 401 ? 'errors.unauthorized'
        : status === 403 ? 'errors.forbidden'
        : status === 404 ? 'errors.notFound'
        : status === 400 ? 'errors.validation'
        : 'errors.internal';
      if (status === 404) params = { entityKey: 'entity.record' };
      if (status >= 500) this.logger.error(exception.message, exception.stack);
      else details = exception.getResponse();
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }

    // Translate nested keys (e.g. entity name, status labels) before the main message.
    const t = await this.i18n.translator();
    for (const [k, v] of Object.entries(params)) {
      if (k.endsWith('Key') && typeof v === 'string') params[k.slice(0, -3)] = t(v);
    }

    res.status(status).json({
      statusCode: status,
      code: key.replace(/^errors\./, ''),
      message: t(key, params),
      ...(details !== undefined ? { details } : {}),
    });
  }
}
