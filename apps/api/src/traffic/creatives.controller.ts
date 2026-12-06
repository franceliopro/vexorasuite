import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { CreativesService } from './creatives.service';

@Controller('api/creatives')
@UseGuards(AuthGuard)
export class CreativesController {
  constructor(private readonly service: CreativesService) {}

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.create(req.user.tenantId, body);
  }

  @Get()
  list(@Req() req: AuthenticatedRequest, @Query('type') type?: string) {
    return this.service.list(req.user.tenantId, type);
  }

  @Delete(':id')
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.remove(req.user.tenantId, id);
  }
}