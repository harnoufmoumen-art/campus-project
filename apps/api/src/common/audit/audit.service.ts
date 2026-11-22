import { Global, Injectable, Module } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RequestCtx } from '../context/request-context';
import { PrismaService, TenantTx } from '../prisma/prisma.service';

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  /** Defaults to the current request user; null = system. */
  actorId?: string | null;
}

const json = (v: unknown) =>
  v === undefined ? undefined : v === null ? Prisma.JsonNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Write an audit record (inside `tx` when given, so it commits atomically with the change). */
  async log(entry: AuditEntry, tx?: TenantTx) {
    const ctx = RequestCtx.get();
    const client = tx ?? this.prisma.db;
    await client.auditLog.create({
      data: {
        tenantId: RequestCtx.tenantId(),
        actorId: entry.actorId === undefined ? ctx?.userId ?? null : entry.actorId,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        before: json(entry.before),
        after: json(entry.after),
        ip: ctx?.ip,
        userAgent: ctx?.userAgent?.slice(0, 500),
      },
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
