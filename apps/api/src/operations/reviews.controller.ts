import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { ReviewsService } from './reviews.service';

@Controller('api/reviews')
@UseGuards(AuthGuard)
export class ReviewsController {
  constructor(private readonly service: ReviewsService) {}

  // Coleta interna de uma nota recebida (ex.: resposta do cliente no WhatsApp).
  @Post()
  submit(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.submit(req.user.tenantId, body as never);
  }

  // Painel de auditoria: lista com filtro por status.
  @Get()
  list(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.service.list(req.user.tenantId, { status, page, limit });
  }

  @Post(':id/approve')
  approve(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.approve(req.user.tenantId, id, req.user.sub);
  }

  @Post(':id/reject')
  reject(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.service.reject(req.user.tenantId, id, req.user.sub, typeof body?.reason === 'string' ? body.reason : undefined);
  }

  // Convite ao Google (link) via WhatsApp — não publica a review, apenas convida.
  @Post(':id/invite-google')
  inviteGoogle(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.inviteGoogle(req.user.tenantId, id);
  }
}