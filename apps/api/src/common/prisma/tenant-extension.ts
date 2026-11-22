import { Prisma } from '@prisma/client';
import { RequestCtx } from '../context/request-context';

/** Models that are NOT tenant-scoped. */
const GLOBAL_MODELS = new Set<string>(['Tenant']);

const WHERE_OPS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
]);

export class TenantContextMissingError extends Error {
  constructor(model: string, op: string) {
    super(`Tenant context missing for ${model}.${op}. Wrap the call in RequestCtx.asTenant() or RequestCtx.system().`);
  }
}

/**
 * Enforces tenant isolation on every top-level Prisma query:
 *  - reads/updates/deletes get `where.tenantId = <current tenant>` (Prisma 5's
 *    extendedWhereUnique lets findUnique/update/delete accept the extra filter);
 *  - creates get `data.tenantId` forced to the current tenant.
 * Queries without a tenant in context throw, unless RequestCtx.system() is used.
 *
 * NOT intercepted: nested writes and $queryRaw. Always set tenantId explicitly in
 * nested `create` payloads and filter `tenant_id` in raw SQL (see analytics.service.ts).
 */
export const tenantExtension = Prisma.defineExtension({
  name: 'tenant-isolation',
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (GLOBAL_MODELS.has(model)) return query(args);
        const ctx = RequestCtx.get();
        if (ctx?.bypassTenant) return query(args);
        const tenantId = ctx?.tenantId;
        if (!tenantId) throw new TenantContextMissingError(model, operation);

        const a = (args ?? {}) as Record<string, any>;
        if (WHERE_OPS.has(operation)) {
          a.where = { ...(a.where ?? {}), tenantId };
        } else if (operation === 'create') {
          a.data = { ...(a.data ?? {}), tenantId };
        } else if (operation === 'createMany' || operation === 'createManyAndReturn') {
          const rows = Array.isArray(a.data) ? a.data : [a.data];
          a.data = rows.map((r: object) => ({ ...r, tenantId }));
        } else if (operation === 'upsert') {
          a.where = { ...(a.where ?? {}), tenantId };
          a.create = { ...(a.create ?? {}), tenantId };
        }
        return query(a as typeof args);
      },
    },
  },
});
