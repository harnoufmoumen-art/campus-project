import { BullModule } from '@nestjs/bullmq';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerModule } from '@nestjs/throttler';
import { ClientIpThrottlerGuard } from './common/http/client-ip-throttler.guard';
import { AuditModule } from './common/audit/audit.service';
import { JwtAuthGuard, RolesGuard } from './common/auth/guards';
import { RequestContextMiddleware } from './common/context/request-context.middleware';
import { env } from './common/env';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter';
import { LocalizeInterceptor } from './common/http/localize.interceptor';
import { I18nModule } from './common/i18n/i18n.service';
import { PdfModule } from './common/pdf/pdf.service';
import { PrismaModule } from './common/prisma/prisma.service';
import { StorageModule } from './common/storage/storage.service';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { ConfigModule } from './modules/config/config.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { ExportsModule } from './modules/exports/exports.module';
import { LocationsModule } from './modules/locations/locations.module';
import { MediaModule } from './modules/media/media.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { UsersModule } from './modules/users/users.module';

function redisConnection() {
  const u = new URL(env.redisUrl);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : undefined,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

@Module({
  imports: [
    // infrastructure
    PrismaModule,
    I18nModule,
    AuditModule,
    StorageModule,
    PdfModule,
    EventEmitterModule.forRoot(),
    BullModule.forRoot({ connection: redisConnection(), prefix: 'campus' }),
    // Per visitor IP; generous so a room of users on one campus Wi-Fi is never throttled.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1000 }]),
    // features
    AuthModule,
    RealtimeModule,
    LocationsModule,
    MediaModule,
    TicketsModule,
    NotificationsModule,
    UsersModule,
    ConfigModule,
    AnalyticsModule,
    ExportsModule,
    DashboardModule,
  ],
  providers: [
    // Order matters: authenticate → authorize → rate-limit.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: ClientIpThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: LocalizeInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
