import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TrafficIntegrationsService } from './traffic-integrations.service';

interface CreateCampaignDto {
  name: string;
  platform: 'META' | 'GOOGLE' | 'TIKTOK' | 'INSTAGRAM';
  objective: string;
  budgetType: 'DAILY' | 'LIFETIME';
  budgetAmount: number;
  currency?: string;
  startDate: string;
  endDate?: string;
  targeting?: Record<string, any>;
  utmParams?: Record<string, string>;
  externalAccountId?: string;
  creativeIds?: string[];
  adSets?: Array<{
    name: string;
    budget?: number;
    budgetType?: 'DAILY' | 'LIFETIME';
    startDate?: string;
    ageMin?: number;
    ageMax?: number;
    genders?: string;
    locations?: string;
    interests?: string;
    ads?: Array<{ name: string; format?: string; headline?: string; text?: string; mediaUrl?: string }>;
  }>;
}

interface UpdateCampaignDto extends Partial<CreateCampaignDto> {
  status?: 'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'REJECTED' | 'ERROR';
}

@Injectable()
export class TrafficCampaignsService {
  constructor(
    private prisma: PrismaService,
    private integrationsService: TrafficIntegrationsService,
  ) {}

  async create(tenantId: string, userId: string, dto: CreateCampaignDto) {
    const integration = await this.integrationsService.getIntegration(tenantId, dto.platform);
    if (!integration) {
      throw new BadRequestException(`Integração ${dto.platform} não configurada para este tenant`);
    }

    const campaign = await this.prisma.trafficCampaign.create({
      data: {
        tenantId,
        name: dto.name,
        platform: dto.platform,
        objective: dto.objective as any,
        budgetType: dto.budgetType,
        budgetAmount: dto.budgetAmount,
        currency: dto.currency || 'BRL',
        startDate: new Date(dto.startDate),
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        targeting: dto.targeting,
        utmSource: dto.utmParams?.source,
        utmMedium: dto.utmParams?.medium,
        utmCampaign: dto.utmParams?.campaign,
        utmContent: dto.utmParams?.content,
        utmTerm: dto.utmParams?.term,
        externalAccountId: dto.externalAccountId || integration.config?.adAccountId,
        creativeIds: dto.creativeIds ?? [],
        createdBy: userId,
        status: 'DRAFT',
        ...(dto.adSets && dto.adSets.length
          ? {
              adSets: {
                create: dto.adSets.map((set) => ({
                  name: set.name,
                  budgetAmount: set.budget ?? 0,
                  budgetType: set.budgetType ?? 'DAILY',
                  startDate: set.startDate ? new Date(set.startDate) : new Date(),
                  ageMin: set.ageMin,
                  ageMax: set.ageMax,
                  genders: set.genders ? [set.genders] : [],
                  locations: set.locations ? { value: set.locations } : undefined,
                  interests: set.interests ? [set.interests] : [],
                  ads: {
                    create: (set.ads || []).map((ad) => ({
                      name: ad.name,
                      format: ad.format === 'IMAGE' ? 'SINGLE_IMAGE' : ad.format || 'SINGLE_IMAGE',
                      headline: ad.headline,
                      primaryText: ad.text,
                      mediaUrls: ad.mediaUrl ? [ad.mediaUrl] : [],
                    })),
                  },
                })),
              },
            }
          : {}),
      } as any,
    });

    return campaign;
  }

  async findAll(tenantId: string, filters?: {
    platform?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const where: any = { tenantId };
    if (filters?.platform) where.platform = filters.platform;
    if (filters?.status) where.status = filters.status;
    if (filters?.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { externalId: { contains: filters.search } },
      ];
    }

    const page = filters?.page || 1;
    const limit = filters?.limit || 20;

    const [campaigns, total] = await Promise.all([
      this.prisma.trafficCampaign.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          adSets: { select: { id: true, name: true, status: true } },
          ads: { select: { id: true, name: true, status: true } },
          insights: { orderBy: { date: 'desc' }, take: 1 },
        },
      }),
      this.prisma.trafficCampaign.count({ where }),
    ]);

    return { campaigns, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(tenantId: string, id: string) {
    const campaign = await this.prisma.trafficCampaign.findFirst({
      where: { id, tenantId },
      include: {
        adSets: {
          include: { ads: true, insights: { orderBy: { date: 'desc' }, take: 7 } },
        },
        ads: { include: { insights: { orderBy: { date: 'desc' }, take: 7 } } },
        insights: { orderBy: { date: 'desc' }, take: 30 },
        automations: { select: { id: true, name: true, status: true } },
      },
    });

    if (!campaign) throw new NotFoundException('Campanha não encontrada');
    return campaign;
  }

  async update(tenantId: string, id: string, dto: UpdateCampaignDto) {
    const campaign = await this.findOne(tenantId, id);

    // Se está ativando, validar se tem configuração mínima
    if (dto.status === 'ACTIVE' && campaign.status !== 'ACTIVE') {
      await this.validateForActivation(campaign);
    }

    // Se mudando para PENDING_REVIEW, tentar criar na plataforma
    if (dto.status === 'PENDING_REVIEW' && campaign.status === 'DRAFT') {
      await this.pushToPlatform(tenantId, campaign.id, dto);
    }

    const updated = await this.prisma.trafficCampaign.update({
      where: { id },
      data: {
        ...dto,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
        targeting: dto.targeting,
      } as any,
    });

    return updated;
  }

  async delete(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    await this.prisma.trafficCampaign.delete({ where: { id } });
    return { success: true };
  }

  async toggleStatus(tenantId: string, id: string, newStatus: 'ACTIVE' | 'PAUSED') {
    const campaign = await this.findOne(tenantId, id);

    if (newStatus === 'ACTIVE' && campaign.status !== 'ACTIVE') {
      await this.validateForActivation(campaign);
      await this.pushToPlatform(tenantId, id, { status: 'ACTIVE' });
    } else if (newStatus === 'PAUSED' && campaign.status === 'ACTIVE') {
      await this.pauseOnPlatform(tenantId, campaign);
    }

    return this.prisma.trafficCampaign.update({
      where: { id },
      data: { status: newStatus },
    });
  }

  async syncFromPlatform(tenantId: string, id: string) {
    const campaign = await this.findOne(tenantId, id);
    const integration = await this.integrationsService.getIntegration(tenantId, campaign.platform);

    // TODO: Implementar sync real com APIs
    // Por enquanto, atualiza timestamp
    await this.prisma.trafficCampaign.update({
      where: { id },
      data: { lastSyncedAt: new Date(), syncStatus: 'SYNCED' },
    });

    return { success: true, message: 'Sincronização iniciada' };
  }

  private async validateForActivation(campaign: any) {
    if (!campaign.externalAccountId) {
      throw new BadRequestException('ID da conta de anúncios não configurado');
    }
    if (!campaign.adSets?.length) {
      throw new BadRequestException('Campanha precisa ter pelo menos um conjunto de anúncios');
    }
    const hasActiveAdSet = campaign.adSets.some((adset: any) => adset.status === 'ACTIVE');
    if (!hasActiveAdSet) {
      throw new BadRequestException('Pelo menos um conjunto de anúncios deve estar ativo');
    }
  }

  private async pushToPlatform(tenantId: string, campaignId: string, dto: any) {
    const campaign = await this.prisma.trafficCampaign.findUnique({ where: { id: campaignId } });
    if (!campaign) throw new NotFoundException('Campanha não encontrada');
    const integration = await this.integrationsService.getIntegration(tenantId, campaign.platform);

    // TODO: Implementar criação real na API da plataforma
    // Meta: POST /act_{adAccountId}/campaigns
    // Google: POST /customers/{customerId}/campaigns
    // TikTok: POST /advertiser/{advertiserId}/campaigns/create

    await this.prisma.trafficCampaign.update({
      where: { id: campaignId },
      data: { syncStatus: 'SYNCING' },
    });

    // Simular criação externa
    const externalId = `ext_${campaign.platform.toLowerCase()}_${Date.now()}`;
    await this.prisma.trafficCampaign.update({
      where: { id: campaignId },
      data: { externalId, syncStatus: 'SYNCED', lastSyncedAt: new Date() },
    });
  }

  private async pauseOnPlatform(tenantId: string, campaign: any) {
    if (!campaign.externalId) return;
    // TODO: Implementar pause na API da plataforma
  }

  async getDashboardStats(tenantId: string, dateRange?: { start?: Date; end?: Date }) {
    const start = dateRange?.start || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = dateRange?.end || new Date();

    const [campaigns, insights] = await Promise.all([
      this.prisma.trafficCampaign.findMany({
        where: { tenantId },
        select: { id: true, platform: true, status: true, budgetAmount: true },
      }),
      this.prisma.campaignInsight.findMany({
        where: {
          campaign: { tenantId },
          date: { gte: start, lte: end },
        },
      }),
    ]);

    const totalSpend = insights.reduce((sum, i) => sum + Number(i.spend), 0);
    const totalImpressions = insights.reduce((sum, i) => sum + Number(i.impressions), 0);
    const totalClicks = insights.reduce((sum, i) => sum + Number(i.clicks), 0);
    const totalConversions = insights.reduce((sum, i) => sum + Number(i.conversions), 0);
    const totalRevenue = insights.reduce((sum, i) => sum + Number(i.conversionValue || 0), 0);

    const byPlatform = campaigns.reduce((acc, c) => {
      const platformInsights = insights.filter(i => i.campaignId === c.id);
      acc[c.platform] = {
        spend: platformInsights.reduce((s, i) => s + Number(i.spend), 0),
        impressions: platformInsights.reduce((s, i) => s + Number(i.impressions), 0),
        clicks: platformInsights.reduce((s, i) => s + Number(i.clicks), 0),
        conversions: platformInsights.reduce((s, i) => s + Number(i.conversions), 0),
        roas: platformInsights.reduce((s, i) => s + Number(i.roas || 0), 0) / Math.max(1, platformInsights.length),
      };
      return acc;
    }, {} as Record<string, any>);

    return {
      summary: {
        totalCampaigns: campaigns.length,
        activeCampaigns: campaigns.filter(c => c.status === 'ACTIVE').length,
        totalSpend,
        totalImpressions,
        totalClicks,
        totalConversions,
        totalRevenue,
        roas: totalSpend > 0 ? totalRevenue / totalSpend : 0,
        cpa: totalConversions > 0 ? totalSpend / totalConversions : 0,
        ctr: totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0,
      },
      byPlatform,
      trends: await this.getTrends(tenantId, start, end),
    };
  }

  private async getTrends(tenantId: string, start: Date, end: Date) {
    const insights = await this.prisma.campaignInsight.findMany({
      where: { campaign: { tenantId }, date: { gte: start, lte: end } },
      orderBy: { date: 'asc' },
    });

    return insights.reduce((acc, i) => {
      const date = i.date.toISOString().slice(0, 10);
      if (!acc[date]) {
        acc[date] = { date, spend: 0, impressions: 0, clicks: 0, conversions: 0, roas: 0, cpa: 0, ctr: 0 };
      }
      acc[date].spend += Number(i.spend);
      acc[date].impressions += Number(i.impressions);
      acc[date].clicks += Number(i.clicks);
      acc[date].conversions += Number(i.conversions);
      return acc;
    }, {} as Record<string, any>);
  }
}