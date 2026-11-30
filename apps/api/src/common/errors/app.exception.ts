import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Domain error carrying an i18n key. The global filter translates it into the
 * caller's language (Accept-Language or profile) using packages/i18n + tenant overrides.
 */
export class AppException extends HttpException {
  constructor(
    public readonly key: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly params: Record<string, unknown> = {},
    public readonly details?: unknown,
  ) {
    super(key, status);
  }
}

type Entity = 'ticket' | 'room' | 'user' | 'campus' | 'building' | 'floor' | 'asset' | 'category' | 'record';

export const Errors = {
  unauthorized: () => new AppException('errors.unauthorized', HttpStatus.UNAUTHORIZED),
  forbidden: () => new AppException('errors.forbidden', HttpStatus.FORBIDDEN),
  notFound: (entity: Entity = 'record') =>
    new AppException('errors.notFound', HttpStatus.NOT_FOUND, { entityKey: `entity.${entity}` }),
  conflict: (details?: unknown) => new AppException('errors.conflict', HttpStatus.CONFLICT, {}, details),
  validation: (details: unknown) => new AppException('errors.validation', HttpStatus.BAD_REQUEST, {}, details),
  invalidCredentials: () => new AppException('errors.invalidCredentials', HttpStatus.UNAUTHORIZED),
  invalidRefreshToken: () => new AppException('errors.invalidRefreshToken', HttpStatus.UNAUTHORIZED),
  tenantAmbiguous: () => new AppException('errors.tenantAmbiguous', HttpStatus.BAD_REQUEST),
  invalidTransition: (from: string, to: string) =>
    new AppException('errors.invalidTransition', HttpStatus.CONFLICT, { fromKey: `status.${from}`, toKey: `status.${to}`, from, to }),
  beforeMediaRequired: () => new AppException('errors.beforeMediaRequired', HttpStatus.UNPROCESSABLE_ENTITY),
  afterMediaRequired: () => new AppException('errors.afterMediaRequired', HttpStatus.UNPROCESSABLE_ENTITY),
  resolutionNoteRequired: () => new AppException('errors.resolutionNoteRequired', HttpStatus.UNPROCESSABLE_ENTITY),
  reasonRequired: () => new AppException('errors.reasonRequired', HttpStatus.UNPROCESSABLE_ENTITY),
  mediaNotFound: () => new AppException('errors.mediaNotFound', HttpStatus.UNPROCESSABLE_ENTITY),
  mediaKeyInvalid: () => new AppException('errors.mediaKeyInvalid', HttpStatus.UNPROCESSABLE_ENTITY),
  unsupportedMediaType: (type: string) =>
    new AppException('errors.unsupportedMediaType', HttpStatus.UNSUPPORTED_MEDIA_TYPE, { type }),
  mediaTooLarge: (maxMb: number) => new AppException('errors.mediaTooLarge', HttpStatus.PAYLOAD_TOO_LARGE, { max: maxMb }),
  duplicateOfSelf: () => new AppException('errors.duplicateOfSelf', HttpStatus.UNPROCESSABLE_ENTITY),
  ratingNotAllowed: () => new AppException('errors.ratingNotAllowed', HttpStatus.FORBIDDEN),
  ratingExists: () => new AppException('errors.ratingExists', HttpStatus.CONFLICT),
  technicianNotEligible: () => new AppException('errors.technicianNotEligible', HttpStatus.UNPROCESSABLE_ENTITY),
  noEligibleTechnician: () => new AppException('errors.noEligibleTechnician', HttpStatus.UNPROCESSABLE_ENTITY),
  emailTaken: () => new AppException('errors.emailTaken', HttpStatus.CONFLICT),
  qrNotFound: () => new AppException('errors.qrNotFound', HttpStatus.NOT_FOUND),
  notAssignee: () => new AppException('errors.notAssignee', HttpStatus.FORBIDDEN),
};
