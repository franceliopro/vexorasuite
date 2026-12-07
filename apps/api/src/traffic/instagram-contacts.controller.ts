import { Controller, Get, Put, Post, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { InstagramContactsService } from './instagram-contacts.service';
import { AuthGuard } from '../auth/auth.guard';

@Controller('api/instagram/contacts')
@UseGuards(AuthGuard)
export class InstagramContactsController {
  constructor(private readonly service: InstagramContactsService) {}

  @Get()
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
  async getTags(@Request() req: any) {
    return this.service.getTags(req.user.tenantId);
  }

  @Get('ratings')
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
  async findOne(@Request() req: any, @Param('id') id: string) {
    return this.service.findOne(req.user.tenantId, id);
  }

  @Put(':id')
  async update(@Request() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.service.update(req.user.tenantId, id, dto);
  }

  @Post('bulk')
  async bulkAction(
    @Request() req: any,
    @Body() body: { action: 'addTag' | 'removeTag' | 'sendDM'; ids: string[]; data: any },
  ) {
    return this.service.bulkAction(req.user.tenantId, body.action, body.ids, body.data);
  }

  @Post('export/whatsapp')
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
  async submitRating(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { rating: number; comment?: string; sendToGoogle?: boolean },
  ) {
    return this.service.submitRating(req.user.tenantId, id, body);
  }

  @Put('ratings/:ratingId/review')
  async reviewRating(
    @Request() req: any,
    @Param('ratingId') ratingId: string,
    @Body() body: { approved: boolean; notes?: string },
  ) {
    return this.service.reviewGoogleFilter(req.user.tenantId, ratingId, body.approved, body.notes, req.user.id);
  }
}