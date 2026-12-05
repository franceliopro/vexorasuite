import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ZernioService } from '../operations/zernio.service';
import { InstagramGraphService } from './instagram-graph.service';

interface CreateAutomationDto {
  name: string;
  description?: string;
  campaignId?: string;
  triggerType: string;
  triggerConfig: Record<string, any>;
  actions: Array<{ type: string; config: Record<string, any>; delay: number; order: number }>;
  isRetroactive?: boolean;
  retroactiveHours?: number;
  followToUnlock?: boolean;
  followConfig?: Record<string, any>;
  maxActionsPerHour?: number;
  cooldownMinutes?: number;
  workingHours?: Record<string, any>;
}

@Injectable()
export class InstagramAutomationService {
  constructor(
    private prisma: PrismaService,
    private zernio: ZernioService,
    private igGraph: InstagramGraphService,
  ) {}

  async create(tenantId: string, userId: string, dto: CreateAutomationDto) {
    const automation = await this.prisma.instagramAutomation.create({
      data: {
        tenantId,
        name: dto.name,
        description: dto.description,
        campaignId: dto.campaignId,
        triggerType: dto.triggerType as any,
        triggerConfig: dto.triggerConfig,
        actions: dto.actions,
        isRetroactive: dto.isRetroactive || false,
        retroactiveHours: dto.retroactiveHours || 24,
        followToUnlock: dto.followToUnlock || false,
        followConfig: dto.followConfig,
        maxActionsPerHour: dto.maxActionsPerHour || 100,
        cooldownMinutes: dto.cooldownMinutes || 1,
        workingHours: dto.workingHours,
        createdBy: userId,
        status: 'DRAFT',
      },
    });

    // Se retroativo, processar comentários das últimas 24h
    if (dto.isRetroactive) {
      this.processRetroactive(tenantId, automation.id);
    }

    return automation;
  }

  async findAll(tenantId: string, filters?: { status?: string; campaignId?: string }) {
    const where: any = { tenantId };
    if (filters?.status) where.status = filters.status;
    if (filters?.campaignId) where.campaignId = filters.campaignId;

    return this.prisma.instagramAutomation.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        campaign: { select: { id: true, name: true, platform: true } },
        _count: { select: { executions: true } },
      },
    });
  }

  async findOne(tenantId: string, id: string) {
    const automation = await this.prisma.instagramAutomation.findFirst({
      where: { id, tenantId },
      include: {
        campaign: { select: { id: true, name: true } },
        executions: { orderBy: { startedAt: 'desc' }, take: 50 },
        ratings: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });

    if (!automation) throw new NotFoundException('Automação não encontrada');
    return automation;
  }

  async update(tenantId: string, id: string, dto: Partial<CreateAutomationDto>) {
    await this.findOne(tenantId, id);

    return this.prisma.instagramAutomation.update({
      where: { id },
      data: {
        ...dto,
        triggerConfig: dto.triggerConfig,
        actions: dto.actions,
        followConfig: dto.followConfig,
        workingHours: dto.workingHours,
      } as any,
    });
  }

  async delete(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    await this.prisma.instagramAutomation.delete({ where: { id } });
    return { success: true };
  }

  async toggleStatus(tenantId: string, id: string, status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED') {
    const automation = await this.findOne(tenantId, id);

    if (status === 'ACTIVE' && automation.status !== 'ACTIVE') {
      await this.validateAutomation(automation);
      // Registrar webhooks necessários
      await this.registerWebhooks(tenantId, automation);
    }

    return this.prisma.instagramAutomation.update({
      where: { id },
      data: { status },
    });
  }

  async duplicate(tenantId: string, id: string, userId: string) {
    const automation = await this.findOne(tenantId, id);
    const { id: _, createdAt, updatedAt, campaign, executions, ratings, ...data } = automation;

    return this.prisma.instagramAutomation.create({
      data: {
        ...data,
        name: `${automation.name} (Cópia)`,
        status: 'DRAFT',
        createdBy: userId,
        totalTriggered: 0,
        totalExecuted: 0,
        totalFailed: 0,
      } as any,
    });
  }

  async getStats(tenantId: string, automationId?: string) {
    const where: any = { tenantId };
    if (automationId) where.id = automationId;

    const automations = await this.prisma.instagramAutomation.findMany({ where });

    return automations.map(a => ({
      id: a.id,
      name: a.name,
      status: a.status,
      triggerType: a.triggerType,
      totalTriggered: a.totalTriggered,
      totalExecuted: a.totalExecuted,
      totalFailed: a.totalFailed,
      successRate: a.totalTriggered > 0 ? (a.totalExecuted / a.totalTriggered) * 100 : 0,
      lastExecutedAt: a.lastExecutedAt,
    }));
  }

  // Processar webhook de comentário recebido
  async handleCommentWebhook(tenantId: string, payload: any) {
    const { commentId, postId, postType, userId, username, userName, text, timestamp } = payload;

    // Buscar automações que correspondem a este trigger
    const automations = await this.prisma.instagramAutomation.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
        triggerType: this.mapPostTypeToTrigger(postType),
        OR: [
          { triggerConfig: { path: ['postIds'], array_contains: postId } },
          { triggerConfig: { path: ['postIds'], equals: [] } },
          { triggerConfig: { path: ['postIds'], equals: null } },
        ],
      } as any,
    });

    for (const automation of automations) {
      // Verificar condições (keywords, etc)
      if (!this.matchesConditions(automation, text)) continue;

      // Verificar rate limiting
      if (!await this.checkRateLimit(automation)) continue;

      // Verificar horário de funcionamento
      if (!this.isWithinWorkingHours(automation)) continue;

      // Criar execução
      const execution = await this.prisma.automationExecution.create({
        data: {
          automationId: automation.id,
          triggerData: { commentId, postId, postType, userId, username, userName, text, timestamp },
          contactUsername: username,
          contactName: userName,
          status: 'RUNNING',
          executedActions: [],
        },
      });

      // Executar ações de forma assíncrona
      this.executeActions(tenantId, automation, execution.id, { commentId, postId, userId, username, userName, text });

      // Atualizar stats
      await this.prisma.instagramAutomation.update({
        where: { id: automation.id },
        data: { totalTriggered: { increment: 1 } },
      });
    }
  }

  // Processar webhook de DM recebida
  async handleDmWebhook(tenantId: string, payload: any) {
    const { threadId, userId, username, userName, text, timestamp, messageId } = payload;

    const automations = await this.prisma.instagramAutomation.findMany({
      where: { tenantId, status: 'ACTIVE', triggerType: 'DM_RECEIVED' },
    });

    for (const automation of automations) {
      // Verificar FAQ match
      const faqMatch = this.matchFAQ(automation.triggerConfig, text);
      if (!faqMatch && !(automation.triggerConfig as any)?.fallbackAction) continue;

      const execution = await this.prisma.automationExecution.create({
        data: {
          automationId: automation.id,
          triggerData: { threadId, userId, username, userName, text, timestamp, messageId, faqMatch },
          contactUsername: username,
          contactName: userName,
          status: 'RUNNING',
          executedActions: [],
        },
      });

      this.executeActions(tenantId, automation, execution.id, { threadId, userId, username, userName, text, faqMatch });
      await this.prisma.instagramAutomation.update({
        where: { id: automation.id },
        data: { totalTriggered: { increment: 1 } },
      });
    }
  }

  // Processar webhook de novo seguidor
  async handleFollowWebhook(tenantId: string, payload: any) {
    const { userId, username, userName, timestamp } = payload;

    const automations = await this.prisma.instagramAutomation.findMany({
      where: { tenantId, status: 'ACTIVE', triggerType: 'NEW_FOLLOWER' },
    });

    for (const automation of automations) {
      const execution = await this.prisma.automationExecution.create({
        data: {
          automationId: automation.id,
          triggerData: { userId, username, userName, timestamp },
          contactUsername: username,
          contactName: userName,
          status: 'RUNNING',
          executedActions: [],
        },
      });

      this.executeActions(tenantId, automation, execution.id, { userId, username, userName });
      await this.prisma.instagramAutomation.update({
        where: { id: automation.id },
        data: { totalTriggered: { increment: 1 } },
      });
    }
  }

  // Processar webhook de live comment
  async handleLiveCommentWebhook(tenantId: string, payload: any) {
    return this.handleCommentWebhook(tenantId, { ...payload, postType: 'LIVE' });
  }

  // Processar webhook de story reply
  async handleStoryReplyWebhook(tenantId: string, payload: any) {
    return this.handleCommentWebhook(tenantId, { ...payload, postType: 'STORY' });
  }

  private async executeActions(tenantId: string, automation: any, executionId: string, context: any) {
    const execution = await this.prisma.automationExecution.findUnique({ where: { id: executionId } });
    if (!execution) return;

    const executedActions: any[] = [];
    let currentStep = 0;

    try {
      for (const action of automation.actions.sort((a: any, b: any) => a.order - b.order)) {
        // Aplicar delay
        if (action.delay > 0) {
          await new Promise(resolve => setTimeout(resolve, action.delay * 1000));
        }

        // Verificar se automação ainda está ativa
        const currentAutomation = await this.prisma.instagramAutomation.findUnique({ where: { id: automation.id } });
        if (currentAutomation?.status !== 'ACTIVE') break;

        // Executar ação
        const result = await this.executeAction(tenantId, automation, action, context, execution);
        executedActions.push({ step: currentStep, action: action.type, result, executedAt: new Date() });

        // Atualizar progresso
        await this.prisma.automationExecution.update({
          where: { id: executionId },
          data: { currentStep: currentStep + 1, executedActions },
        });

        currentStep++;
      }

      // Marcar como completo
      await this.prisma.automationExecution.update({
        where: { id: executionId },
        data: { status: 'COMPLETED', completedAt: new Date(), executedActions },
      });

      await this.prisma.instagramAutomation.update({
        where: { id: automation.id },
        data: { totalExecuted: { increment: 1 }, lastExecutedAt: new Date() },
      });

      // Se tem follow-up, agendar
      const followUpAction = automation.actions.find((a: any) => a.type === 'SEND_FOLLOW_UP');
      if (followUpAction) {
        this.scheduleFollowUp(tenantId, automation, execution, followUpAction, context);
      }

      // Se configurou solicitação de avaliação
      const ratingAction = automation.actions.find((a: any) => a.type === 'REQUEST_RATING');
      if (ratingAction) {
        this.scheduleRatingRequest(tenantId, automation, execution, context);
      }

    } catch (error) {
      await this.prisma.automationExecution.update({
        where: { id: executionId },
        data: { status: 'FAILED', errorMessage: (error as Error).message, executedActions },
      });

      await this.prisma.instagramAutomation.update({
        where: { id: automation.id },
        data: { totalFailed: { increment: 1 } },
      });
    }
  }

  private async executeAction(tenantId: string, automation: any, action: any, context: any, execution: any) {
    const { type, config } = action;

    switch (type) {
      case 'REPLY_COMMENT':
        return this.igGraph.replyToComment(tenantId, context.commentId, config.text);

      case 'SEND_DM':
        return this.igGraph.sendDM(tenantId, context.userId, config.text);

      case 'SEND_DM_WITH_BUTTON':
        return this.igGraph.sendDMWithButton(tenantId, context.userId, config.text, config.buttonText, config.buttonUrl, config.imageUrl);

      case 'SEND_DM_WITH_MEDIA':
        return this.igGraph.sendDMWithMedia(tenantId, context.userId, config.text, config.mediaUrl, config.buttonText, config.buttonUrl);

      case 'FOLLOW_USER':
        return this.igGraph.followUser(tenantId, context.userId);

      case 'UNFOLLOW_USER':
        return this.igGraph.unfollowUser(tenantId, context.userId);

      case 'LIKE_COMMENT':
        return this.igGraph.likeComment(tenantId, context.commentId);

      case 'HIDE_COMMENT':
        return this.igGraph.hideComment(tenantId, context.commentId);

      case 'DELETE_COMMENT':
        return this.igGraph.deleteComment(tenantId, context.commentId);

      case 'SEND_WHATSAPP_LINK':
        return this.igGraph.sendDMWithButton(tenantId, context.userId, config.text, 'Abrir WhatsApp', `https://wa.me/${config.phone}?text=${encodeURIComponent(config.message || '')}`);

      case 'SEND_TELEGRAM_LINK':
        return this.igGraph.sendDMWithButton(tenantId, context.userId, config.text, 'Abrir Telegram', `https://t.me/${config.username}`);

      case 'ASSIGN_AGENT':
        return this.assignAgent(tenantId, context.threadId, config.agentId);

      case 'SEND_FOLLOW_UP':
        // Handled separately
        return { scheduled: true };

      case 'REQUEST_RATING':
        // Handled separately
        return { scheduled: true };

      case 'AUTO_REPLY_FAQ':
        return this.sendFAQResponse(tenantId, context.threadId, context.faqMatch);

      default:
        return { error: `Ação não suportada: ${type}` };
    }
  }

  private async scheduleFollowUp(tenantId: string, automation: any, execution: any, action: any, context: any) {
    const delayHours = action.config.delayHours || 2;
    setTimeout(async () => {
      const currentAutomation = await this.prisma.instagramAutomation.findUnique({ where: { id: automation.id } });
      if (currentAutomation?.status !== 'ACTIVE') return;

      await this.igGraph.sendDM(tenantId, context.userId, action.config.text);
    }, delayHours * 60 * 60 * 1000);
  }

  private async scheduleRatingRequest(tenantId: string, automation: any, execution: any, context: any) {
    // Agendar para 1 hora após a última interação
    setTimeout(async () => {
      const conversation = await this.prisma.instagramConversation.findFirst({
        where: { tenantId, contact: { username: context.username } },
      });

      if (conversation && !conversation.hasRating) {
        await this.igGraph.sendDM(tenantId, context.userId, automation.actions.find((a: any) => a.type === 'REQUEST_RATING')?.config?.text || 'Como foi seu atendimento? ⭐ Avalie de 1 a 5!');
      }
    }, 60 * 60 * 1000);
  }

  private async sendFAQResponse(tenantId: string, threadId: string, faqMatch: string) {
    // Resposta já veio no faqMatch
    return { sent: true };
  }

  private async assignAgent(tenantId: string, threadId: string, agentId: string) {
    await this.prisma.instagramConversation.update({
      where: { id: threadId },
      data: { assignedAgentId: agentId, isBotActive: false },
    });
    return { assigned: true };
  }

  private async processRetroactive(tenantId: string, automationId: string) {
    const automation = await this.prisma.instagramAutomation.findUnique({ where: { id: automationId } });
    if (!automation) return;

    const hours = automation.retroactiveHours || 24;
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);

    // Buscar comentários recentes via API
    // TODO: Implementar busca real via Instagram Graph API
    // const comments = await this.igGraph.getRecentComments(tenantId, automation.triggerConfig, since);

    // Por enquanto, apenas logar
    console.log(`Processamento retroativo para automação ${automationId}: buscando comentários desde ${since}`);
  }

  private async registerWebhooks(tenantId: string, automation: any) {
    // Registrar webhooks necessários no Instagram Graph API
    // TODO: Implementar registro real
  }

  private async validateAutomation(automation: any) {
    if (!automation.actions?.length) {
      throw new BadRequestException('Automação deve ter pelo menos uma ação');
    }

    // Verificar se tem ação de resposta para triggers de comentário
    const commentTriggers = ['COMMENT_POST', 'COMMENT_REEL', 'COMMENT_STORY', 'COMMENT_REMIX', 'COMMENT_LIVE'];
    if (commentTriggers.includes(automation.triggerType)) {
      const hasReply = automation.actions.some((a: any) => ['REPLY_COMMENT', 'SEND_DM', 'SEND_DM_WITH_BUTTON', 'SEND_DM_WITH_MEDIA'].includes(a.type));
      if (!hasReply) {
        throw new BadRequestException('Automações de comentário precisam de ação de resposta (REPLY_COMMENT ou SEND_DM)');
      }
    }
  }

  private mapPostTypeToTrigger(postType: string): string {
    const map: Record<string, string> = {
      'POST': 'COMMENT_POST',
      'REEL': 'COMMENT_REEL',
      'STORY': 'COMMENT_STORY',
      'REMIX': 'COMMENT_REMIX',
      'LIVE': 'COMMENT_LIVE',
    };
    return map[postType] || 'COMMENT_POST';
  }

  private matchesConditions(automation: any, text: string): boolean {
    const config = automation.triggerConfig;
    if (!config) return true;

    // Verificar keywords positivas
    if (config.keywords?.length) {
      const hasKeyword = config.keywords.some((kw: string) => text.toLowerCase().includes(kw.toLowerCase()));
      if (!hasKeyword) return false;
    }

    // Verificar keywords negativas (excluir)
    if (config.excludeKeywords?.length) {
      const hasExclude = config.excludeKeywords.some((kw: string) => text.toLowerCase().includes(kw.toLowerCase()));
      if (hasExclude) return false;
    }

    // Verificar condições JSON Logic customizadas
    if (config.conditions) {
      // TODO: Implementar avaliação de JSON Logic
    }

    return true;
  }

  private matchFAQ(config: any, text: string): string | null {
    if (!config?.keywords) return null;
    const lowerText = text.toLowerCase();
    for (const [keyword, response] of Object.entries(config.keywords)) {
      if (lowerText.includes(keyword.toLowerCase())) {
        return response as string;
      }
    }
    return null;
  }

  private async checkRateLimit(automation: any): Promise<boolean> {
    const now = new Date();
    const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);

    const recentExecutions = await this.prisma.automationExecution.count({
      where: {
        automationId: automation.id,
        startedAt: { gte: hourAgo },
      },
    });

    return recentExecutions < (automation.maxActionsPerHour || 100);
  }

  private isWithinWorkingHours(automation: any): boolean {
    if (!automation.workingHours?.enabled) return true;

    const now = new Date();
    const timezone = automation.workingHours.timezone || 'America/Sao_Paulo';
    const schedule = automation.workingHours.schedule || [];

    const localTime = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
    const day = localTime.getDay(); // 0 = Domingo
    const hour = localTime.getHours();
    const minute = localTime.getMinutes();
    const currentMinutes = hour * 60 + minute;

    const daySchedule = schedule.find((s: any) => s.day === day);
    if (!daySchedule) return false;

    const startMinutes = this.timeToMinutes(daySchedule.start);
    const endMinutes = this.timeToMinutes(daySchedule.end);

    return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
  }

  private timeToMinutes(timeStr: string): number {
    const [hours = 0, minutes = 0] = timeStr.split(':').map(Number);
    return hours * 60 + minutes;
  }
}