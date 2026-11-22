import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { IsBoolean, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthUser, CurrentUser, Roles, STAFF } from '../../common/auth/decorators';
import { Errors } from '../../common/errors/app.exception';
import { PrismaService } from '../../common/prisma/prisma.service';

export class CreateSavedFilterDto {
  @IsString() @MinLength(1) @MaxLength(80) name: string;
  /** The ticket list query (status, severity, categoryId, …) as sent to GET /tickets. */
  @IsObject() filters: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(40) scope?: string;
  /** Visible to all staff of the tenant. */
  @IsOptional() @IsBoolean() isShared?: boolean;
}

/** Saved ticket-list filters (own + shared). */
@ApiTags('Dashboard')
@ApiBearerAuth()
@Roles(...STAFF)
@Controller('saved-filters')
export class SavedFiltersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.prisma.db.savedFilter.findMany({
      where: { OR: [{ userId: u.id }, { isShared: true }] },
      orderBy: { name: 'asc' },
      include: { user: { select: { id: true, fullName: true } } },
    });
  }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateSavedFilterDto) {
    return this.prisma.db.savedFilter.create({
      data: {
        tenantId: u.tenantId,
        userId: u.id,
        name: dto.name,
        scope: dto.scope ?? 'tickets',
        filters: dto.filters as Prisma.InputJsonValue,
        isShared: dto.isShared ?? false,
      },
    });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { count } = await this.prisma.db.savedFilter.deleteMany({ where: { id, userId: u.id } });
    if (!count) throw Errors.notFound('record');
  }
}
