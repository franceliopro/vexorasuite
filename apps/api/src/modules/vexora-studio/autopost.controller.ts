import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../auth/auth.guard';
import type { AuthenticatedRequest } from '../../auth/auth.types';
import { AutopostService } from './autopost.service';

@Controller('studio/autopost')
@UseGuards(AuthGuard)
export class AutopostController {
  constructor(private readonly service: AutopostService) {}

  @Post()
  generate(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    const theme = typeof body?.theme === 'string' ? body.theme : '';
    const niche = typeof body?.niche === 'string' ? body.niche : '';
    return this.service.generate(req.user.tenantId, theme, niche);
  }
}