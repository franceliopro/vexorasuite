import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { TrafficCampaignsService } from './traffic-campaigns.service';
import { AuthGuard } from '../auth/auth.guard';

@Controller('api/traffic/campaigns')
@UseGuards(AuthGuard)
export class TrafficCampaignsController {
  constructor(private readonly service: TrafficCampaignsService) {}

  @Post()
  async create(@Request() req: any, @Body() dto: any) {
    return this.service.create(req.user.tenantId, req.user.id, dto);
  }

  @Get()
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
  async findOne(@Request() req: any, @Param('id') id: string) {
    return this.service.findOne(req.user.tenantId, id);
  }

  @Put(':id')
  async update(@Request() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.service.update(req.user.tenantId, id, dto);
  }

  @Put(':id/status')
  async toggleStatus(@Request() req: any, @Param('id') id: string, @Body('status') status: 'ACTIVE' | 'PAUSED') {
    return this.service.toggleStatus(req.user.tenantId, id, status);
  }

  @Post(':id/sync')
  async sync(@Request() req: any, @Param('id') id: string) {
    return this.service.syncFromPlatform(req.user.tenantId, id);
  }

  @Delete(':id')
  async delete(@Request() req: any, @Param('id') id: string) {
    return this.service.delete(req.user.tenantId, id);
  }
}