import { Controller, Get, Put, Post, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InstagramContactsService } from './instagram-contacts.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Instagram Contacts')
@ApiBearerAuth()
@Controller('api/instagram/contacts')
@UseGuards(JwtAuthGuard)
export class InstagramContactsController {
  constructor(private readonly service: InstagramContactsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar contatos com filtros' })
  async findAll(
    @Request() req: any,
    @Query('search') search?: string,
    @Query('tag') tag?: string,
    @Query('optIn') optIn?: string,
    @Query('rating') rating?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.service.findAll(req.user.tenantId, { search, tag, optIn, rating, page, limit });
  }

  @Get('tags')
  @ApiOperation({ summary: 'Listar tags com contagem' })
  async getTags(@Request() req: any) {
    return this.service.getTags(req.user.tenantId);
  }

  @Get('ratings')
  @ApiOperation({ summary: 'Listar avaliações' })
  async getRatings(
    @Request() req: any,
    @Query('automationId') automationId?: string,
    @Query('sendToGoogle') sendToGoogle?: string,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.service.getRatings(req.user.tenantId, {
      automationId,
      sendToGoogle: sendToGoogle === 'true',
      status,
      page,
      limit,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obter contato por ID' })
  async findOne(@Request() req: any, @Param('id') id: string) {
    return this.service.findOne(req.user.tenantId, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Atualizar contato' })
  async update(@Request() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.service.update(req.user.tenantId, id, dto);
  }

  @Post('bulk')
  @ApiOperation({ summary: 'Ação em lote (tags, DMs)' })
  async bulkAction(
    @Request() req: any,
    @Body() body: { action: 'addTag' | 'removeTag' | 'sendDM'; ids: string[]; data: any },
  ) {
    return this.service.bulkAction(req.user.tenantId, body.action, body.ids, body.data);
  }

  @Post('export/whatsapp')
  @ApiOperation({ summary: 'Exportar contatos com WhatsApp para CSV' })
  async exportWhatsApp(@Request() req: any, @Body() body: { ids?: string[] }) {
    const contacts = await this.service.exportWhatsApp(req.user.tenantId, body.ids);
    // Return CSV format
    const csv = [
      'Nome,Username,WhatsApp,Tags',
      ...contacts.map(c => `"${c.nome}","${c.username}","${c.whatsapp}","${c.tags}"`),
    ].join('\n');
    return { csv, filename: `contatos-whatsapp-${new Date().toISOString().split('T')[0]}.csv` };
  }

  @Post(':id/rating')
  @ApiOperation({ summary: 'Enviar avaliação (1-5 estrelas)' })
  async submitRating(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { rating: number; comment?: string; sendToGoogle?: boolean },
  ) {
    return this.service.submitRating(req.user.tenantId, id, body);
  }

  @Put('ratings/:ratingId/review')
  @ApiOperation({ summary: 'Aprovar/Rejeitar avaliação para Google (filtro empresa)' })
  async reviewRating(
    @Request() req: any,
    @Param('ratingId') ratingId: string,
    @Body() body: { approved: boolean; notes?: string },
  ) {
    return this.service.reviewGoogleFilter(req.user.tenantId, ratingId, body.approved, body.notes, req.user.id);
  }
}