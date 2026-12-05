import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { TrafficCampaignsService } from './traffic-campaigns.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Traffic Campaigns')
@ApiBearerAuth()
@Controller('api/traffic/campaigns')
@UseGuards(JwtAuthGuard)
export class TrafficCampaignsController {
  constructor(private readonly service: TrafficCampaignsService) {}

  @Post()
  @ApiOperation({ summary: 'Criar nova campanha' })
  async create(@Request() req: any, @Body() dto: any) {
    return this.service.create(req.user.tenantId, req.user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar campanhas com filtros' })
  async findAll(
    @Request() req: any,
    @Query('platform') platform?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.service.findAll(req.user.tenantId, { platform, status, search, page, limit });
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Estatísticas do dashboard' })
  async getDashboard(
    @Request() req: any,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const start = startDate ? new Date(startDate) : undefined;
    const end = endDate ? new Date(endDate) : undefined;
    return this.service.getDashboardStats(req.user.tenantId, { start, end });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obter campanha por ID' })
  async findOne(@Request() req: any, @Param('id') id: string) {
    return this.service.findOne(req.user.tenantId, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Atualizar campanha' })
  async update(@Request() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.service.update(req.user.tenantId, id, dto);
  }

  @Put(':id/status')
  @ApiOperation({ summary: 'Alternar status (Ativar/Pausar)' })
  async toggleStatus(@Request() req: any, @Param('id') id: string, @Body('status') status: 'ACTIVE' | 'PAUSED') {
    return this.service.toggleStatus(req.user.tenantId, id, status);
  }

  @Post(':id/sync')
  @ApiOperation({ summary: 'Sincronizar com plataforma' })
  async sync(@Request() req: any, @Param('id') id: string) {
    return this.service.syncFromPlatform(req.user.tenantId, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Excluir campanha' })
  async delete(@Request() req: any, @Param('id') id: string) {
    return this.service.delete(req.user.tenantId, id);
  }
}