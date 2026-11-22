import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DevicePlatform, PushProvider } from '@prisma/client';
import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

export class RegisterDeviceDto {
  /** Expo push token ("ExponentPushToken[...]") or raw FCM registration token. */
  @IsString()
  @MinLength(10)
  @MaxLength(4096)
  token: string;

  @IsEnum(DevicePlatform)
  platform: DevicePlatform;

  @IsEnum(PushProvider)
  provider: PushProvider;
}

/** Push-token registration for the mobile app. */
@ApiTags('Devices')
@ApiBearerAuth()
@Controller('devices')
export class DevicesController {
  constructor(private readonly prisma: PrismaService) {}

  /** Register (or re-bind) a device push token to the current user. Idempotent. */
  @Post()
  async register(@CurrentUser() user: AuthUser, @Body() dto: RegisterDeviceDto) {
    // A token is globally unique; if the device switched user/tenant, move it.
    const existing = await this.prisma.raw.deviceToken.findUnique({ where: { token: dto.token } });
    if (existing && (existing.userId !== user.id || existing.tenantId !== user.tenantId)) {
      await this.prisma.raw.deviceToken.delete({ where: { id: existing.id } });
    }
    return this.prisma.db.deviceToken.upsert({
      where: { token: dto.token },
      create: { tenantId: user.tenantId, userId: user.id, ...dto },
      update: { platform: dto.platform, provider: dto.provider, lastSeenAt: new Date() },
    });
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.prisma.db.deviceToken.findMany({ where: { userId: user.id }, orderBy: { lastSeenAt: 'desc' } });
  }

  @Delete(':token')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    await this.prisma.db.deviceToken.deleteMany({ where: { userId: user.id, token } });
  }
}
