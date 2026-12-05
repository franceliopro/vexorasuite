import { Controller, Get, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { TrafficInsightsService } from './traffic-insights.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Traffic Insights')
@ApiBearerAuth()
@Controller('api/traffic/insights')
@UseGuards(JwtAuthGuard)
export class TrafficInsightsController {
  constructor(private readonly service: TrafficInsightsService) {}

  @Get('timeseries')
  @ApiOperation({ summary: 'Série temporal de métricas' })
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
  @ApiOperation({ summary: 'Comparativo entre plataformas' })
  async getPlatformComparison(
    @Request() req: any,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.service.getPlatformComparison(req.user.tenantId, new Date(startDate), new Date(endDate));
  }

  @Get('funnel')
  @ApiOperation({ summary: 'Funil de conversão' })
  async getFunnel(
    @Request() req: any,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('platform') platform?: string,
  ) {
    return this.service.getFunnelData(req.user.tenantId, new Date(startDate), new Date(endDate), platform);
  }

  @Get('cohort')
  @ApiOperation({ summary: 'Análise de coorte (retenção)' })
  async getCohort(
    @Request() req: any,
    @Query('months') months?: number,
  ) {
    return this.service.getCohortAnalysis(req.user.tenantId, months || 12);
  }

  @Get('attribution')
  @ApiOperation({ summary: 'Modelos de atribuição' })
  async getAttribution(
    @Request() req: any,
    @Query('model') model: 'last_click' | 'first_click' | 'linear' | 'time_decay' | 'data_driven',
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.service.getAttributionData(req.user.tenantId, model || 'data_driven', new Date(startDate), new Date(endDate));
  }

  @Get('automations')
  @ApiOperation({ summary: 'Performance das automações' })
  async getAutomationPerformance(
    @Request() req: any,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.service.getAutomationPerformance(req.user.tenantId, new Date(startDate), new Date(endDate));
  }
}