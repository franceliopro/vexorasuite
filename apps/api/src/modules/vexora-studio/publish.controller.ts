import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../auth/auth.guard';
import type { AuthenticatedRequest } from '../../auth/auth.types';
import { PublishService } from './publish.service';

@Controller('studio/publish')
@UseGuards(AuthGuard)
export class PublishController {
  constructor(private readonly service: PublishService) {}

  @Post()
  publish(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    const creativeId = typeof body?.creativeId === 'string' ? body.creativeId : '';
    const networks = Array.isArray(body?.networks) ? (body.networks as string[]) : [];
    return this.service.publish(req.user.tenantId, creativeId, networks);
  }
}