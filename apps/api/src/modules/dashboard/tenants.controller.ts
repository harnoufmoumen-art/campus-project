import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Language, RoleName } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../../common/audit/audit.service';
import { Roles } from '../../common/auth/decorators';
import { RequestCtx } from '../../common/context/request-context';
import { Errors } from '../../common/errors/app.exception';
import { PrismaService } from '../../common/prisma/prisma.service';

export const PLANS = ['FREE', 'STANDARD', 'ENTERPRISE'] as const;
export const SUBSCRIPTION_STATUSES = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED'] as const;

class TenantAdminDto {
  @IsEmail() email: string;
  @IsString() @MinLength(2) @MaxLength(200) fullName: string;
  @IsString() @MinLength(8) @MaxLength(200) password: string;
}

export class CreateTenantDto {
  @Matches(/^[a-z0-9-]{3,60}$/) slug: string;
  @IsString() @MinLength(2) @MaxLength(200) name: string;
  @IsOptional() @IsEnum(Language) defaultLanguage?: Language;
  @IsOptional() @IsString() @MaxLength(60) timezone?: string;
  @IsOptional() @IsIn(PLANS) plan?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000) seats?: number;
  @IsOptional() @IsEmail() billingEmail?: string;
  @ValidateNested() @Type(() => TenantAdminDto) admin: TenantAdminDto;
}

export class UpdateTenantDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) name?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsIn(PLANS) plan?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000) seats?: number;
  @IsOptional() @IsEmail() billingEmail?: string;
  @IsOptional() @IsIn(SUBSCRIPTION_STATUSES) subscriptionStatus?: string;
  @IsOptional() @IsDateString() currentPeriodEnd?: string;
}

/** SUPER_ADMIN: manage institutions (tenants) and their subscription/billing fields. */
@ApiTags('Super admin')
@ApiBearerAuth()
@Roles('SUPER_ADMIN')
@Controller('tenants')
export class TenantsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list() {
    const tenants = await this.prisma.raw.tenant.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { users: true, tickets: true, campuses: true } } },
    });
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const monthly = await this.prisma.raw.ticket.groupBy({ by: ['tenantId'], where: { createdAt: { gte: monthStart } }, _count: { _all: true } });
    const activeUsers = await this.prisma.raw.user.groupBy({ by: ['tenantId'], where: { isActive: true }, _count: { _all: true } });
    return tenants.map((t) => ({
      ...t,
      usage: {
        users: t._count.users,
        activeUsers: activeUsers.find((x) => x.tenantId === t.id)?._count._all ?? 0,
        campuses: t._count.campuses,
        tickets: t._count.tickets,
        ticketsThisMonth: monthly.find((x) => x.tenantId === t.id)?._count._all ?? 0,
      },
    }));
  }

  @Post()
  async create(@Body() dto: CreateTenantDto) {
    if (await this.prisma.raw.tenant.findUnique({ where: { slug: dto.slug } })) throw Errors.conflict({ slug: dto.slug });
    const { admin, ...data } = dto;
    const tenant = await this.prisma.raw.$transaction(async (tx) => {
      const t = await tx.tenant.create({ data });
      for (const name of Object.values(RoleName)) await tx.role.create({ data: { tenantId: t.id, name } });
      const adminRole = await tx.role.findFirstOrThrow({ where: { tenantId: t.id, name: 'ADMIN' } });
      await tx.user.create({
        data: {
          tenantId: t.id,
          roleId: adminRole.id,
          email: admin.email.toLowerCase(),
          fullName: admin.fullName,
          passwordHash: await bcrypt.hash(admin.password, 12),
          preferredLanguage: dto.defaultLanguage ?? 'fr',
        },
      });
      return t;
    });
    await this.audit.log({ action: 'tenant.create', entity: 'Tenant', entityId: tenant.id, after: tenant });
    return tenant;
  }

  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTenantDto) {
    const t = await this.prisma.raw.tenant.update({
      where: { id },
      data: { ...dto, currentPeriodEnd: dto.currentPeriodEnd ? new Date(dto.currentPeriodEnd) : undefined },
    });
    // Audit lands in the acting super admin's tenant.
    if (RequestCtx.get()?.tenantId) await this.audit.log({ action: 'tenant.update', entity: 'Tenant', entityId: id, after: dto });
    return t;
  }
}
