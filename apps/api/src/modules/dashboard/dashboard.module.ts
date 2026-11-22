import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ExportsModule } from '../exports/exports.module';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  REPORTS_QUEUE,
  ReportSchedulesController,
  ReportSchedulesProcessor,
  ReportSchedulesService,
} from './report-schedules';
import { SavedFiltersController } from './saved-filters.controller';
import { TenantsController } from './tenants.controller';

/** Endpoints that exist for the web dashboard: saved filters, scheduled reports, tenant admin. */
@Module({
  imports: [ExportsModule, NotificationsModule, BullModule.registerQueue({ name: REPORTS_QUEUE })],
  controllers: [SavedFiltersController, ReportSchedulesController, TenantsController],
  providers: [ReportSchedulesService, ReportSchedulesProcessor],
})
export class DashboardModule {}
