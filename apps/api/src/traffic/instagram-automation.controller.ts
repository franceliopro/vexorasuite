import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { InstagramAutomationService } from './instagram-automation.service';
import { AuthGuard } from '../auth/auth.guard';

@Controller('api/instagram/automations')
@UseGuards(AuthGuard)
export class InstagramAutomationController {
  constructor(private readonly service: InstagramAutomationService) {}

  @Post()
  async create(@Request() req: any, @Body() dto: any) {
    return this.service.create(req.user.tenantId, req.user.id, dto);
  }

  @Get()
  async findAll(
    @Request() req: any,
    @Query('status') status?: string,
    @Query('campaignId') campaignId?: string,
  ) {
    return this.service.findAll(req.user.tenantId, { status, campaignId });
  }

  @Get('stats')
  async getStats(@Request() req: any, @Query('automationId') automationId?: string) {
    return this.service.getStats(req.user.tenantId, automationId);
  }

  @Get(':id')
  async findOne(@Request() req: any, @Param('id') id: string) {
    return this.service.findOne(req.user.tenantId, id);
  }

  @Put(':id')
  async update(@Request() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.service.update(req.user.tenantId, id, dto);
  }

  @Put(':id/status')
  async toggleStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body('status') status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED',
  ) {
    return this.service.toggleStatus(req.user.tenantId, id, status);
  }

  @Post(':id/duplicate')
  async duplicate(@Request() req: any, @Param('id') id: string) {
    return this.service.duplicate(req.user.tenantId, id, req.user.id);
  }

  @Delete(':id')
  async delete(@Request() req: any, @Param('id') id: string) {
    return this.service.delete(req.user.tenantId, id);
  }
}