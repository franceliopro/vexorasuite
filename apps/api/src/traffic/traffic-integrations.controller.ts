import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { TrafficIntegrationsService } from './traffic-integrations.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Traffic Integrations')
@ApiBearerAuth()
@Controller('api/traffic/integrations')
@UseGuards(JwtAuthGuard)
export class TrafficIntegrationsController {
  constructor(private readonly service: TrafficIntegrationsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar todas as integrações' })
  async list(@Request() req: any) {
    return this.service.listIntegrations(req.user.tenantId);
  }

  @Get(':platform')
  @ApiOperation({ summary: 'Obter configuração de uma integração' })
  async get(@Request() req: any, @Param('platform') platform: string) {
    return this.service.getIntegration(req.user.tenantId, platform.toUpperCase());
  }

  @Put(':platform')
  @ApiOperation({ summary: 'Criar/Atualizar integração' })
  async upsert(@Request() req: any, @Param('platform') platform: string, @Body() config: Record<string, any>) {
    return this.service.upsertIntegration(req.user.tenantId, platform.toUpperCase(), config);
  }

  @Delete(':platform')
  @ApiOperation({ summary: 'Remover integração' })
  async delete(@Request() req: any, @Param('platform') platform: string) {
    return this.service.deleteIntegration(req.user.tenantId, platform.toUpperCase());
  }

  @Post(':platform/test')
  @ApiOperation({ summary: 'Testar conexão' })
  async test(@Request() req: any, @Param('platform') platform: string) {
    return this.service.testConnection(req.user.tenantId, platform.toUpperCase());
  }

  @Post('meta')
  @ApiOperation({ summary: 'Configurar Meta Ads' })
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
  @ApiOperation({ summary: 'Configurar Google Ads' })
  async setGoogle(@Request() req: any, @Body() config: {
    customerId: string;
    developerToken: string;
    loginCustomerId: string;
    refreshToken: string;
  }) {
    return this.service.upsertIntegration(req.user.tenantId, 'GOOGLE', config);
  }

  @Post('tiktok')
  @ApiOperation({ summary: 'Configurar TikTok Ads' })
  async setTikTok(@Request() req: any, @Body() config: {
    advertiserId: string;
    appId: string;
    appSecret: string;
    accessToken: string;
  }) {
    return this.service.upsertIntegration(req.user.tenantId, 'TIKTOK', config);
  }

  @Post('instagram-graph')
  @ApiOperation({ summary: 'Configurar Instagram Graph API' })
  async setInstagramGraph(@Request() req: any, @Body() config: {
    businessAccountId: string;
    pageAccessToken: string;
    pageId: string;
    webhookVerifyToken: string;
  }) {
    return this.service.upsertIntegration(req.user.tenantId, 'INSTAGRAM_GRAPH', config);
  }

  @Post('zernio')
  @ApiOperation({ summary: 'Configurar Zernio' })
  async setZernio(@Request() req: any, @Body() config: {
    apiKey: string;
    webhookSecret: string;
    webhookUrl: string;
  }) {
    return this.service.upsertIntegration(req.user.tenantId, 'ZERNIO', config);
  }
}