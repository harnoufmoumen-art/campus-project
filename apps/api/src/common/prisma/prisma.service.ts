import { Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { tenantExtension } from './tenant-extension';

function createClients() {
  const raw = new PrismaClient({ log: ['warn', 'error'] });
  return { raw, db: raw.$extends(tenantExtension) };
}
export type TenantPrisma = ReturnType<typeof createClients>['db'];
/** Interactive-transaction client of the tenant-scoped Prisma client (same deny-list Prisma uses). */
export type TenantTx = Omit<TenantPrisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly clients = createClients();

  /** Tenant-scoped client — use this everywhere. */
  get db(): TenantPrisma {
    return this.clients.db;
  }

  /**
   * Unscoped client for $queryRaw and genuinely global lookups.
   * Every query issued through it MUST filter by tenant_id explicitly.
   */
  get raw(): PrismaClient {
    return this.clients.raw;
  }

  async onModuleInit() {
    await this.clients.raw.$connect();
    this.logger.log('Connected to PostgreSQL');
  }

  async onModuleDestroy() {
    await this.clients.raw.$disconnect();
  }
}

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
