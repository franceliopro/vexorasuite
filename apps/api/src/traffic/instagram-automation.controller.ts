import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InstagramAutomationService } from './instagram-automation.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Instagram Automation')
@ApiBearerAuth()
@Controller('api/instagram/automations')
@UseGuards(JwtAuthGuard)
export class InstagramAutomationController {
  constructor(private readonly service: InstagramAutomationService) {}

  @Post()
  @ApiOperation({ summary: 'Criar nova automação' })
  async create(@Request() req: any, @Body() dto: any) {
    return this.service.create(req.user.tenantId, req.user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar automações' })
  async findAll(
    @Request() req: any,
    @Query('status') status?: string,
    @Query('campaignId') campaignId?: string,
  ) {
    return this.service.findAll(req.user.tenantId, { status, campaignId });
  }

  @Get('stats')
  @ApiOperation({ summary: 'Estatísticas das automações' })
  async getStats(@Request() req: any, @Query('automationId') automationId?: string) {
    return this.service.getStats(req.user.tenantId, automationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obter automação por ID' })
  async findOne(@Request() req: any, @Param('id') id: string) {
    return this.service.findOne(req.user.tenantId, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Atualizar automação' })
  async update(@Request() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.service.update(req.user.tenantId, id, dto);
  }

  @Put(':id/status')
  @ApiOperation({ summary: 'Alterar status' })
  async toggleStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body('status') status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED',
  ) {
    return this.service.toggleStatus(req.user.tenantId, id, status);
  }

  @Post(':id/duplicate')
  @ApiOperation({ summary: 'Duplicar automação' })
  async duplicate(@Request() req: any, @Param('id') id: string) {
    return this.service.duplicate(req.user.tenantId, id, req.user.id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Excluir automação' })
  async delete(@Request() req: any, @Param('id') id: string) {
    return this.service.delete(req.user.tenantId, id);
  }
}