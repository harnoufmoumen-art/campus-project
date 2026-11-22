import { AsyncLocalStorage } from 'node:async_hooks';
import type { RoleName } from '@prisma/client';
import { DEFAULT_LANGUAGE, type Lang } from '@campus/i18n';

/**
 * Per-request (or per-job) context propagated with AsyncLocalStorage.
 * The tenant-isolation Prisma extension reads `tenantId` from here, so every
 * query issued while handling a request is automatically scoped.
 */
export interface RequestContext {
  tenantId?: string;
  userId?: string;
  role?: RoleName;
  lang: Lang;
  /** true when the language came from Accept-Language rather than the user profile */
  langFromHeader?: boolean;
  /** Explicit escape hatch for cross-tenant system queries (login lookup, schedulers). */
  bypassTenant?: boolean;
  ip?: string;
  userAgent?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export const RequestCtx = {
  get(): RequestContext | undefined {
    return storage.getStore();
  },
  run<T>(ctx: RequestContext, fn: () => T): T {
    return storage.run(ctx, fn);
  },
  /** Run `fn` scoped to a tenant — used by background jobs and event handlers. */
  asTenant<T>(tenantId: string, fn: () => T, extra: Partial<RequestContext> = {}): T {
    return storage.run({ lang: DEFAULT_LANGUAGE, ...extra, tenantId, bypassTenant: false }, fn);
  },
  /** Run `fn` with tenant filtering disabled. Use sparingly and always filter manually. */
  system<T>(fn: () => T): T {
    const parent = storage.getStore();
    return storage.run({ lang: DEFAULT_LANGUAGE, ...parent, bypassTenant: true }, fn);
  },
  tenantId(): string {
    const t = storage.getStore()?.tenantId;
    if (!t) throw new Error('No tenant in request context');
    return t;
  },
  userId(): string | undefined {
    return storage.getStore()?.userId;
  },
  lang(): Lang {
    return storage.getStore()?.lang ?? DEFAULT_LANGUAGE;
  },
};
