import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Language, RoleName } from '@prisma/client';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';

/** Skip JWT authentication for this route. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Restrict a route to the given roles. SUPER_ADMIN always passes. */
export const Roles = (...roles: RoleName[]) => SetMetadata(ROLES, roles);

/** Common role sets. */
export const STAFF: RoleName[] = ['SUPERVISOR', 'ADMIN'];
export const ADMINS: RoleName[] = ['ADMIN'];

/** Claims carried by the access token. */
export interface JwtPayload {
  sub: string;
  tid: string;
  role: RoleName;
  lang: Language;
}

export interface AuthUser {
  id: string;
  tenantId: string;
  role: RoleName;
  lang: Language;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});
