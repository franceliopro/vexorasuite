import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { TrafficIntegrationsService } from './traffic-integrations.service';
import { AuthGuard } from '../auth/auth.guard';

@Controller('api/traffic/integrations')
@UseGuards(AuthGuard)
export class TrafficIntegrationsController {
  constructor(private readonly service: TrafficIntegrationsService) {}

  @Get()
  async list(@Request() req: any) {
    return this.service.listIntegrations(req.user.tenantId);
  }

  @Get(':platform')
  async get(@Request() req: any, @Param('platform') platform: string) {
    return this.service.getIntegration(req.user.tenantId, platform.toUpperCase());
  }

  @Put(':platform')
  async upsert(@Request() req: any, @Param('platform') platform: string, @Body() config: Record<string, any>) {
    return this.service.upsertIntegration(req.user.tenantId, platform.toUpperCase(), config);
  }

  @Delete(':platform')
  async delete(@Request() req: any, @Param('platform') platform: string) {
    return this.service.deleteIntegration(req.user.tenantId, platform.toUpperCase());
  }

  @Post(':platform/test')
  async test(@Request() req: any, @Param('platform') platform: string) {
    return this.service.testConnection(req.user.tenantId, platform.toUpperCase());
  }

  @Post('meta')
  async setMeta(@Request() req: any, @Body() config: {
    adAccountId: string;
    appId: string;
    appSecret: string;
    accessToken: string;
    pixelIds?: string[];
    businessId?: string;
  }) {
    return this.service.upsertIntegration(req.user.tenantId, 'META', config);
  }

  @Post('google')
  async setGoogle(@Request() req: any, @Body() config: {
    customerId: string;
    developerToken: string;
    loginCustomerId: string;
    refreshToken: string;
  }) {
    return this.service.upsertIntegration(req.user.tenantId, 'GOOGLE', config);
  }

  @Post('tiktok')
  async setTikTok(@Request() req: any, @Body() config: {
    advertiserId: string;
    appId: string;
    appSecret: string;
    accessToken: string;
  }) {
    return this.service.upsertIntegration(req.user.tenantId, 'TIKTOK', config);
  }

  @Post('instagram-graph')
  async setInstagramGraph(@Request() req: any, @Body() config: {
    businessAccountId: string;
    pageAccessToken: string;
    pageId: string;
    webhookVerifyToken: string;
  }) {
    return this.service.upsertIntegration(req.user.tenantId, 'INSTAGRAM_GRAPH', config);
  }

  @Post('zernio')
  async setZernio(@Request() req: any, @Body() config: {
    apiKey: string;
    webhookSecret: string;
    webhookUrl: string;
  }) {
    return this.service.upsertIntegration(req.user.tenantId, 'ZERNIO', config);
  }
}