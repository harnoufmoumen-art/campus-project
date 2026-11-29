import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Language, RoleName } from '@prisma/client';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';

/** Skip JWT authentication for this route. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Restrict a route to the given roles. SUPER_ADMIN always passes. */
export const Roles = (...roles: RoleName[]) => SetMetadata(ROLES, roles);

/** Common role sets. */
export const STAFF: RoleName[] = ['SUPERVISOR', 'MANAGER', 'ADMIN'];
export const ADMINS: RoleName[] = ['ADMIN'];

/**
 * MANAGER is the all-in-one operator: it may do whatever a REPORTER, TECHNICIAN or
 * SUPERVISOR may do (report, assign, work on tasks). Admin-only areas stay closed to it.
 */
export const MANAGER_ACTS_AS: readonly RoleName[] = ['REPORTER', 'TECHNICIAN', 'SUPERVISOR'];

/** True when `role` satisfies a list of allowed roles (SUPER_ADMIN always does). */
export function roleAllows(role: RoleName, allowed: readonly (RoleName | 'system')[]): boolean {
  if (role === 'SUPER_ADMIN' || allowed.includes(role)) return true;
  return role === 'MANAGER' && MANAGER_ACTS_AS.some((r) => allowed.includes(r));
}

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
