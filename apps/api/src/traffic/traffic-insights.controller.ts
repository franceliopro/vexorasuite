import { Controller, Get, Query, UseGuards, Request } from '@nestjs/common';
import { TrafficInsightsService } from './traffic-insights.service';
import { AuthGuard } from '../auth/auth.guard';

@Controller('api/traffic/insights')
@UseGuards(AuthGuard)
export class TrafficInsightsController {
  constructor(private readonly service: TrafficInsightsService) {}

  @Get('timeseries')
  async getTimeSeries(
    @Request() req: any,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('platform') platform?: string,
    @Query('metric') metric?: string,
    @Query('granularity') granularity?: 'day' | 'week' | 'month',
  ) {
    return this.service.getTimeSeries(req.user.tenantId, {
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      platform,
      metric,
      granularity,
    });
  }

  @Get('platform-comparison')
  async getPlatformComparison(
    @Request() req: any,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.service.getPlatformComparison(req.user.tenantId, new Date(startDate), new Date(endDate));
  }

  @Get('funnel')
  async getFunnel(
    @Request() req: any,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('platform') platform?: string,
  ) {
    return this.service.getFunnelData(req.user.tenantId, new Date(startDate), new Date(endDate), platform);
  }

  @Get('cohort')
  async getCohort(
    @Request() req: any,
    @Query('months') months?: number,
  ) {
    return this.service.getCohortAnalysis(req.user.tenantId, months || 12);
  }

  @Get('attribution')
  async getAttribution(
    @Request() req: any,
    @Query('model') model: 'last_click' | 'first_click' | 'linear' | 'time_decay' | 'data_driven',
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.service.getAttributionData(req.user.tenantId, model || 'data_driven', new Date(startDate), new Date(endDate));
  }

  @Get('automations')
  async getAutomationPerformance(
    @Request() req: any,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.service.getAutomationPerformance(req.user.tenantId, new Date(startDate), new Date(endDate));
  }
}