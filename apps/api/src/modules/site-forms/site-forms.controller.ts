import { Body, Controller, Get, Param, Put, Query, Req, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { AuthGuard } from '../../auth/auth.guard';
import { AuthenticatedRequest } from '../../auth/auth.types';
import { SiteFormsService } from './site-forms.service';

/**
 * Leitura das respostas recebidas e configuração dos destinos (targets) de cada
 * formulário. Exige autenticação, módulo SITES e pertencimento da empresa — o
 * service confirma o tenant antes de devolver ou gravar qualquer dado.
 */
@UseGuards(AuthGuard)
@Controller('sites/:siteId/forms')
export class SiteFormsController {
  constructor(private readonly service: SiteFormsService) {}

  @Get('submissions')
  async submissions(
    @Param('siteId', ParseUUIDPipe) siteId: string,
    @Query('limit') limit: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.list(siteId, req.user.tenantId, Number(limit));
  }

  @Get(':blockId/targets')
  async targets(
    @Param('siteId', ParseUUIDPipe) siteId: string,
    @Param('blockId') blockId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.getTargets(siteId, req.user.tenantId, blockId);
  }

  /** Grava para onde as submissões deste formulário são roteadas (departamento/atendente). */
  @Put(':blockId/targets')
  async setTargets(
    @Param('siteId', ParseUUIDPipe) siteId: string,
    @Param('blockId') blockId: string,
    @Body() body: { targets?: unknown },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.setTargets(siteId, req.user.tenantId, blockId, body?.targets, req.user.sub);
  }
}
