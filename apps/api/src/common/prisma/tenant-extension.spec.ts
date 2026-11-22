import { RequestCtx } from '../context/request-context';
import { tenantExtension, TenantContextMissingError } from './tenant-extension';

/**
 * Exercises the extension's $allOperations hook directly (no database):
 * Prisma.defineExtension returns a function of the client; we feed it a fake client
 * that captures the config passed to $extends.
 */
type Hook = (p: { model: string; operation: string; args: any; query: (a: any) => Promise<any> }) => Promise<any>;
const hook: Hook = (() => {
  let captured: any;
  (tenantExtension as unknown as (c: any) => unknown)({ $extends: (cfg: any) => (captured = cfg) });
  return captured.query.$allModels.$allOperations;
})();

const run = (model: string, operation: string, args: any) => hook({ model, operation, args, query: async (a) => a });

describe('tenant isolation extension', () => {
  it('adds tenantId to reads, updates and deletes', async () => {
    await RequestCtx.asTenant('t1', async () => {
      expect(await run('Ticket', 'findMany', { where: { status: 'NEW' } })).toEqual({ where: { status: 'NEW', tenantId: 't1' } });
      expect(await run('Ticket', 'findUnique', { where: { id: 'x' } })).toEqual({ where: { id: 'x', tenantId: 't1' } });
      expect(await run('Ticket', 'updateMany', { where: {}, data: {} })).toEqual({ where: { tenantId: 't1' }, data: {} });
      expect(await run('Room', 'delete', { where: { id: 'r' } })).toEqual({ where: { id: 'r', tenantId: 't1' } });
      expect(await run('Ticket', 'count', undefined)).toEqual({ where: { tenantId: 't1' } });
    });
  });

  it('cannot be overridden by a caller-supplied tenantId', async () => {
    await RequestCtx.asTenant('t1', async () => {
      expect(await run('Ticket', 'findMany', { where: { tenantId: 't2' } })).toEqual({ where: { tenantId: 't1' } });
      expect(await run('Ticket', 'create', { data: { tenantId: 't2', title: 'x' } })).toEqual({ data: { tenantId: 't1', title: 'x' } });
    });
  });

  it('stamps tenantId on createMany and upsert', async () => {
    await RequestCtx.asTenant('t1', async () => {
      expect(await run('Shift', 'createMany', { data: [{ a: 1 }, { a: 2 }] })).toEqual({ data: [{ a: 1, tenantId: 't1' }, { a: 2, tenantId: 't1' }] });
      expect(await run('DeviceToken', 'upsert', { where: { token: 'k' }, create: { token: 'k' }, update: {} })).toEqual({
        where: { token: 'k', tenantId: 't1' },
        create: { token: 'k', tenantId: 't1' },
        update: {},
      });
    });
  });

  it('throws without a tenant in context', async () => {
    await expect(run('Ticket', 'findMany', {})).rejects.toBeInstanceOf(TenantContextMissingError);
  });

  it('leaves the global Tenant model and system() calls untouched', async () => {
    expect(await run('Tenant', 'findMany', { where: {} })).toEqual({ where: {} });
    await RequestCtx.system(async () => {
      expect(await run('User', 'findMany', { where: { email: 'a' } })).toEqual({ where: { email: 'a' } });
    });
  });
});
