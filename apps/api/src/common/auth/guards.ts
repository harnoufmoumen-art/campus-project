import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { RoleName } from '@prisma/client';
import type { Request } from 'express';
import { RequestCtx } from '../context/request-context';
import { Errors } from '../errors/app.exception';
import { AuthUser, IS_PUBLIC, JwtPayload, ROLES } from './decorators';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Global guard: verifies the Bearer access token and binds tenant/user/role to the
 * request context so every downstream Prisma query is tenant-scoped.
 * SUPER_ADMIN may act on another tenant by sending `X-Tenant-Id`.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw Errors.unauthorized();

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw Errors.unauthorized();
    }

    let tenantId = payload.tid;
    const override = req.headers['x-tenant-id'];
    if (payload.role === 'SUPER_ADMIN' && typeof override === 'string' && UUID.test(override)) tenantId = override;

    const user: AuthUser = { id: payload.sub, tenantId, role: payload.role, lang: payload.lang };
    req.user = user;

    const ctx = RequestCtx.get();
    if (ctx) {
      ctx.tenantId = tenantId;
      ctx.userId = user.id;
      ctx.role = user.role;
      if (!ctx.langFromHeader) ctx.lang = user.lang;
    }
    return true;
  }
}

/** Global guard: enforces @Roles(). Routes without @Roles() are open to any authenticated user. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<RoleName[]>(ROLES, [context.getHandler(), context.getClass()]);
    if (!roles?.length) return true;
    const user = context.switchToHttp().getRequest().user as AuthUser | undefined;
    if (!user) throw Errors.unauthorized();
    if (user.role === 'SUPER_ADMIN' || roles.includes(user.role)) return true;
    throw Errors.forbidden();
  }
}
