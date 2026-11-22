import { Controller, Get, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles, STAFF } from '../../common/auth/decorators';
import { AnalyticsQuery, AnalyticsService, HeatmapQuery, RecurringQuery } from './analytics.service';

@ApiTags('Analytics')
@ApiBearerAuth()
@Roles(...STAFF)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly svc: AnalyticsService) {}

  @Get('overview') overview(@Query() q: AnalyticsQuery) { return this.svc.overview(q); }
  /** Daily created/resolved series (zero-filled) for trend charts. */
  @Get('trend') trend(@Query() q: AnalyticsQuery) { return this.svc.trend(q); }
  @Get('sla') sla(@Query() q: AnalyticsQuery) { return this.svc.sla(q); }
  /** groupBy = building | floor | room | category | weekday_hour */
  @Get('heatmap') heatmap(@Query() q: HeatmapQuery) { return this.svc.heatmap(q); }
  @Get('technicians') technicians(@Query() q: AnalyticsQuery) { return this.svc.technicians(q); }
  @Get('recurring-issues') recurring(@Query() q: RecurringQuery) { return this.svc.recurringIssues(q); }
}

@Module({ controllers: [AnalyticsController], providers: [AnalyticsService], exports: [AnalyticsService] })
export class AnalyticsModule {}
