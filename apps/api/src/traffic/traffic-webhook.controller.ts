import { Controller, Post, Body, Headers, RawBodyRequest, Req, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Request } from 'express';
import { InstagramAutomationService } from './instagram-automation.service';
import { ZernioService } from '../operations/zernio.service';
import { PrismaService } from '../prisma/prisma.service';
import { TrafficIntegrationsService } from './traffic-integrations.service';

@ApiTags('Traffic Webhooks')
@Controller('api/traffic/webhooks')
export class TrafficWebhookController {
  constructor(
    private automationService: InstagramAutomationService,
    private zernio: ZernioService,
    private prisma: PrismaService,
    private integrations: TrafficIntegrationsService,
  ) {}

  // ============================================
  // ZERNIO WEBHOOKS (WhatsApp/Instagram via Zernio)
  // ============================================

  @Post('zernio')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Webhook Zernio (WhatsApp/Instagram)' })
  async handleZernioWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-zernio-signature') signature: string,
    @Body() payload: any,
  ) {
    // Verificar assinatura
    const tenantId = await this.resolveTenantFromZernioPayload(payload);
    if (!tenantId) {
      return { success: false, message: 'Tenant não identificado' };
    }

    const integration = await this.integrations.getIntegration(tenantId, 'ZERNIO');
    if (!integration?.config?.webhookSecret) {
      return { success: false, message: 'Webhook secret não configurado' };
    }

    const isValid = this.zernio.verifyWebhook(req.rawBody, signature, integration.config.webhookSecret);
    if (!isValid) {
      return { success: false, message: 'Assinatura inválida' };
    }

    // Salvar evento para debug
    await this.prisma.instagramWebhookEvent.create({
      data: {
        tenantId,
        eventType: payload.event || 'unknown',
        instagramEventId: payload.id || `zernio_${Date.now()}`,
        payload,
        processed: false,
      },
    });

    // Processar baseado no tipo de evento
    const eventType = payload.event;
    switch (eventType) {
      case 'message.received':
        await this.automationService.handleDmWebhook(tenantId, {
          threadId: payload.thread_id,
          userId: payload.from,
          username: payload.from_username,
          userName: payload.from_name,
          text: payload.text,
          timestamp: payload.timestamp,
          messageId: payload.id,
        });
        break;

      case 'comment.created':
        await this.automationService.handleCommentWebhook(tenantId, {
          commentId: payload.comment_id,
          postId: payload.post_id,
          postType: payload.post_type || 'POST',
          userId: payload.from,
          username: payload.from_username,
          userName: payload.from_name,
          text: payload.text,
          timestamp: payload.timestamp,
        });
        break;

      case 'story.reply':
        await this.automationService.handleStoryReplyWebhook(tenantId, {
          storyId: payload.story_id,
          userId: payload.from,
          username: payload.from_username,
          userName: payload.from_name,
          text: payload.text,
          timestamp: payload.timestamp,
        });
        break;

      case 'live.comment':
        await this.automationService.handleLiveCommentWebhook(tenantId, {
          liveVideoId: payload.live_video_id,
          commentId: payload.comment_id,
          userId: payload.from,
          username: payload.from_username,
          userName: payload.from_name,
          text: payload.text,
          timestamp: payload.timestamp,
        });
        break;

      case 'user.followed':
        await this.automationService.handleFollowWebhook(tenantId, {
          userId: payload.user_id,
          username: payload.username,
          userName: payload.user_name,
          timestamp: payload.timestamp,
        });
        break;
    }

    // Marcar como processado
    await this.prisma.instagramWebhookEvent.updateMany({
      where: { tenantId, instagramEventId: payload.id || `zernio_${Date.now()}` },
      data: { processed: true, processedAt: new Date() },
    });

    return { success: true };
  }

  // ============================================
  // INSTAGRAM GRAPH API WEBHOOKS (Direto)
  // ============================================

  @Get('instagram')
  @ApiOperation({ summary: 'Verificação de webhook Instagram' })
  async verifyInstagramWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') verifyToken: string,
    @Query('hub.challenge') challenge: string,
    @Req() req: Request,
  ) {
    // Buscar tenant pelo verify_token
    const tenantId = await this.resolveTenantFromVerifyToken(verifyToken);
    if (!tenantId) {
      return 'Token de verificação inválido';
    }

    const integration = await this.integrations.getInstagramGraphConfig(tenantId);
    if (integration?.config?.webhookVerifyToken !== verifyToken) {
      return 'Token de verificação inválido';
    }

    return parseInt(challenge, 10);
  }

  @Post('instagram')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Webhook Instagram Graph API' })
  async handleInstagramWebhook(@Body() payload: any, @Req() req: Request) {
    // Identificar tenant pelo payload ou header
    const tenantId = await this.resolveTenantFromInstagramPayload(payload);
    if (!tenantId) return { success: false, message: 'Tenant não identificado' };

    // Salvar evento
    await this.prisma.instagramWebhookEvent.create({
      data: {
        tenantId,
        eventType: 'instagram_graph',
        instagramEventId: `ig_${Date.now()}`,
        payload,
        processed: false,
      },
    });

    // Processar entries
    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        const field = change.field;
        const value = change.value;

        switch (field) {
          case 'comments':
            await this.processCommentChange(tenantId, value);
            break;
          case 'messages':
            await this.processMessageChange(tenantId, value);
            break;
          case 'story_insights':
          case 'story_replies':
            await this.processStoryReply(tenantId, value);
            break;
          case 'live_videos':
            await this.processLiveVideoChange(tenantId, value);
            break;
          case 'mentioned_media':
            await this.processMention(tenantId, value);
            break;
        }
      }
    }

    return { success: true };
  }

  // ============================================
  // META ADS WEBHOOKS (Campanhas)
  // ============================================

  @Post('meta/ads')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Webhook Meta Ads (campanhas, leads, etc)' })
  async handleMetaAdsWebhook(@Body() payload: any) {
    // Verificar assinatura X-Hub-Signature-256
    // TODO: Implementar verificação HMAC

    const tenantId = await this.resolveTenantFromMetaPayload(payload);
    if (!tenantId) return { success: false, message: 'Tenant não identificado' };

    // Processar eventos de campanhas
    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field === 'leadgen') {
          await this.processMetaLead(tenantId, change.value);
        }
      }
    }

    return { success: true };
  }

  // ============================================
  // GOOGLE ADS WEBHOOKS
  // ============================================

  @Post('google/ads')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Webhook Google Ads (conversões, etc)' })
  async handleGoogleAdsWebhook(@Body() payload: any) {
    // Google Ads usa webhooks diferentes (Pub/Sub, etc)
    // Por enquanto, apenas log
    console.log('Google Ads webhook:', payload);
    return { success: true };
  }

  // ============================================
  // TIKTOK ADS WEBHOOKS
  // ============================================

  @Post('tiktok/ads')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Webhook TikTok Ads' })
  async handleTikTokAdsWebhook(@Body() payload: any) {
    // TikTok Ads webhook
    console.log('TikTok Ads webhook:', payload);
    return { success: true };
  }

  // ============================================
  // HELPER METHODS
  // ============================================

  private async resolveTenantFromZernioPayload(payload: any): Promise<string | null> {
    // Tentar identificar pela conta Zernio ou webhook URL
    // Por enquanto, buscar tenant que tem integração Zernio ativa
    const integrations = await this.prisma.tenantTrafficIntegration.findMany({
      where: { zernioApiKey: { not: null } },
      select: { tenantId: true },
    });
    return integrations[0]?.tenantId || null;
  }

  private async resolveTenantFromVerifyToken(verifyToken: string): Promise<string | null> {
    const integration = await this.prisma.tenantTrafficIntegration.findFirst({
      where: { instagramWebhookVerifyToken: verifyToken },
      select: { tenantId: true },
    });
    return integration?.tenantId || null;
  }

  private async resolveTenantFromInstagramPayload(payload: any): Promise<string | null> {
    // Instagram Graph webhook inclui o ID da conta
    const accountId = payload.entry?.[0]?.id;
    if (accountId) {
      const integration = await this.prisma.tenantTrafficIntegration.findFirst({
        where: { instagramBusinessAccountId: accountId },
        select: { tenantId: true },
      });
      return integration?.tenantId || null;
    }
    return null;
  }

  private async resolveTenantFromMetaPayload(payload: any): Promise<string | null> {
    // Meta Ads webhook pode incluir account_id
    const accountId = payload.entry?.[0]?.id;
    if (accountId) {
      const integration = await this.prisma.tenantTrafficIntegration.findFirst({
        where: { metaAdAccountId: `act_${accountId}` },
        select: { tenantId: true },
      });
      return integration?.tenantId || null;
    }
    return null;
  }

  private async processCommentChange(tenantId: string, value: any) {
    const verb = value.verb; // 'add', 'edit', 'delete'
    const commentId = value.comment_id;
    const postId = value.post_id;
    const from = value.from;
    const message = value.message;

    if (verb === 'add') {
      await this.automationService.handleCommentWebhook(tenantId, {
        commentId,
        postId,
        postType: value.post_type || 'POST',
        userId: from?.id,
        username: from?.username,
        userName: from?.name,
        text: message,
        timestamp: value.created_time,
      });
    }
  }

  private async processMessageChange(tenantId: string, value: any) {
    const threadId = value.thread_id;
    const message = value.message;
    const from = value.from;

    await this.automationService.handleDmWebhook(tenantId, {
      threadId,
      userId: from?.id,
      username: from?.username,
      userName: from?.name,
      text: message,
      timestamp: value.created_time,
      messageId: value.id,
    });
  }

  private async processStoryReply(tenantId: string, value: any) {
    await this.automationService.handleStoryReplyWebhook(tenantId, {
      storyId: value.story_id,
      userId: value.from?.id,
      username: value.from?.username,
      userName: value.from?.name,
      text: value.message,
      timestamp: value.created_time,
    });
  }

  private async processLiveVideoChange(tenantId: string, value: any) {
    if (value.verb === 'comment') {
      await this.automationService.handleLiveCommentWebhook(tenantId, {
        liveVideoId: value.live_video_id,
        commentId: value.comment_id,
        userId: value.from?.id,
        username: value.from?.username,
        userName: value.from?.name,
        text: value.message,
        timestamp: value.created_time,
      });
    }
  }

  private async processMention(tenantId: string, value: any) {
    // Trigger para menções
    const automations = await this.prisma.instagramAutomation.findMany({
      where: { tenantId, status: 'ACTIVE', triggerType: 'MENTION' },
    });

    for (const automation of automations) {
      const execution = await this.prisma.automationExecution.create({
        data: {
          automationId: automation.id,
          triggerData: value,
          contactUsername: value.from?.username,
          contactName: value.from?.name,
          status: 'RUNNING',
        },
      });
      // Executar ações
    }
  }

  private async processMetaLead(tenantId: string, lead: any) {
    // Criar/atualizar contato com dados do lead
    const contact = await this.prisma.instagramContact.upsert({
      where: { tenantId_instagramUserId: { tenantId, instagramUserId: lead.leadgen_id } },
      create: {
        tenantId,
        instagramUserId: lead.leadgen_id,
        username: `lead_${lead.leadgen_id}`,
        fullName: lead.field_data?.find((f: any) => f.name === 'full_name')?.values?.[0] || 'Lead Meta',
        profilePicUrl: '',
        tags: ['meta-lead', lead.form_id],
        customFields: lead.field_data,
        sourceCampaignId: lead.adgroup_id,
      },
      update: {
        customFields: lead.field_data,
        tags: { push: 'meta-lead' },
      },
    });

    // Disparar automações de lead
    const automations = await this.prisma.instagramAutomation.findMany({
      where: { tenantId, status: 'ACTIVE', triggerType: 'DM_RECEIVED' },
    });
    // TODO: Processar
  }
}

import { Query } from '@nestjs/common';