import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TrafficInsightsService {
  constructor(private prisma: PrismaService) {}

  async getTimeSeries(tenantId: string, params: {
    startDate: Date;
    endDate: Date;
    platform?: string;
    metric?: string;
    granularity?: 'day' | 'week' | 'month';
  }) {
    const where: any = {
      campaign: { tenantId },
      date: { gte: params.startDate, lte: params.endDate },
    };
    if (params.platform) where.campaign = { ...where.campaign, platform: params.platform };

    const insights = await this.prisma.campaignInsight.findMany({
      where,
      orderBy: { date: 'asc' },
      include: { campaign: { select: { platform: true } } },
    });

    return this.aggregateByGranularity(insights, params.granularity || 'day');
  }

  async getPlatformComparison(tenantId: string, startDate: Date, endDate: Date) {
    const insights = await this.prisma.campaignInsight.findMany({
      where: { campaign: { tenantId }, date: { gte: startDate, lte: endDate } },
      include: { campaign: { select: { platform: true } } },
    });

    const byPlatform = insights.reduce((acc, i) => {
      const platform = i.campaign.platform;
      if (!acc[platform]) {
        acc[platform] = { platform, spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0, count: 0 };
      }
      acc[platform].spend += Number(i.spend);
      acc[platform].impressions += Number(i.impressions);
      acc[platform].clicks += Number(i.clicks);
      acc[platform].conversions += Number(i.conversions);
      acc[platform].revenue += Number(i.conversionValue || 0);
      acc[platform].count += 1;
      return acc;
    }, {} as Record<string, any>);

    return Object.values(byPlatform).map(p => ({
      ...p,
      roas: p.spend > 0 ? p.revenue / p.spend : 0,
      cpa: p.conversions > 0 ? p.spend / p.conversions : 0,
      ctr: p.impressions > 0 ? (p.clicks / p.impressions) * 100 : 0,
      cpm: p.impressions > 0 ? (p.spend / p.impressions) * 1000 : 0,
    }));
  }

  async getFunnelData(tenantId: string, startDate: Date, endDate: Date, platform?: string) {
    const where: any = { campaign: { tenantId }, date: { gte: startDate, lte: endDate } };
    if (platform) where.campaign = { ...where.campaign, platform };

    const insights = await this.prisma.campaignInsight.findMany({ where });

    const totals = insights.reduce((acc, i) => {
      acc.impressions += Number(i.impressions);
      acc.clicks += Number(i.clicks);
      acc.conversions += Number(i.conversions);
      acc.leads += Number(i.leads || 0);
      return acc;
    }, { impressions: 0, clicks: 0, conversions: 0, leads: 0 });

    // Estimar etapas do funil
    return [
      { stage: 'Impressões', value: totals.impressions, rate: 100 },
      { stage: 'Cliques', value: totals.clicks, rate: totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : 0 },
      { stage: 'Leads', value: totals.leads || Math.floor(totals.clicks * 0.05), rate: totals.clicks > 0 ? ((totals.leads || totals.clicks * 0.05) / totals.clicks) * 100 : 0 },
      { stage: 'Qualificados', value: Math.floor((totals.leads || totals.clicks * 0.05) * 0.5), rate: 50 },
      { stage: 'Propostas', value: Math.floor((totals.leads || totals.clicks * 0.05) * 0.25), rate: 50 },
      { stage: 'Vendas', value: totals.conversions, rate: (totals.leads || totals.clicks * 0.05) > 0 ? (totals.conversions / (totals.leads || totals.clicks * 0.05)) * 100 : 0 },
    ];
  }

  async getCohortAnalysis(tenantId: string, months: number = 12) {
    // Buscar contatos criados por mês e suas conversões posteriores
    const contacts = await this.prisma.instagramContact.findMany({
      where: { tenantId },
      select: { createdAt: true, totalDmSent: true, totalDmReceived: true },
    });

    // Agrupar por mês de criação
    const cohorts: Record<string, any> = {};
    contacts.forEach(c => {
      const monthKey = c.createdAt.toISOString().slice(0, 7); // YYYY-MM
      if (!cohorts[monthKey]) {
        cohorts[monthKey] = { month: monthKey, newContacts: 0, retainedMonth1: 0, retainedMonth2: 0, retainedMonth3: 0, totalInteractions: 0 };
      }
      cohorts[monthKey].newContacts++;
      cohorts[monthKey].totalInteractions += c.totalDmSent + c.totalDmReceived;

      // Simular retenção baseada em interações
      const monthsDiff = this.monthDiff(c.createdAt, new Date());
      if (monthsDiff >= 1 && c.totalDmReceived > 0) cohorts[monthKey].retainedMonth1++;
      if (monthsDiff >= 2 && c.totalDmReceived > 1) cohorts[monthKey].retainedMonth2++;
      if (monthsDiff >= 3 && c.totalDmReceived > 2) cohorts[monthKey].retainedMonth3++;
    });

    return Object.values(cohorts)
      .sort((a: any, b: any) => a.month.localeCompare(b.month))
      .slice(-months)
      .map((c: any) => ({
        ...c,
        retainedMonth1: c.newContacts > 0 ? c.retainedMonth1 : 0,
        retainedMonth2: c.newContacts > 0 ? c.retainedMonth2 : 0,
        retainedMonth3: c.newContacts > 0 ? c.retainedMonth3 : 0,
        retentionRate1: c.newContacts > 0 ? (c.retainedMonth1 / c.newContacts) * 100 : 0,
        retentionRate2: c.newContacts > 0 ? (c.retainedMonth2 / c.newContacts) * 100 : 0,
        retentionRate3: c.newContacts > 0 ? (c.retainedMonth3 / c.newContacts) * 100 : 0,
        ltv: c.newContacts > 0 ? (c.totalInteractions / c.newContacts) * 50 : 0, // Estimado
      }));
  }

  async getAttributionData(tenantId: string, model: string, startDate: Date, endDate: Date) {
    // Simular diferentes modelos de atribuição
    const insights = await this.prisma.campaignInsight.findMany({
      where: { campaign: { tenantId }, date: { gte: startDate, lte: endDate } },
      include: { campaign: { select: { id: true, platform: true, name: true } } },
    });

    const byCampaign = insights.reduce((acc, i) => {
      const key = i.campaign.id;
      if (!acc[key]) {
        acc[key] = { campaignId: key, name: i.campaign.name, platform: i.campaign.platform, conversions: 0, revenue: 0 };
      }
      acc[key].conversions += Number(i.conversions);
      acc[key].revenue += Number(i.conversionValue || 0);
      return acc;
    }, {} as Record<string, any>);

    // Aplicar modelo de atribuição (simplificado)
    const multiplier = model === 'last_click' ? 1.0 : model === 'first_click' ? 0.8 : model === 'linear' ? 0.9 : 1.1;

    return Object.values(byCampaign).map(c => ({
      ...c,
      attributedConversions: Math.round(c.conversions * multiplier),
      attributedRevenue: Math.round(c.revenue * multiplier),
    }));
  }

  async getAutomationPerformance(tenantId: string, startDate: Date, endDate: Date) {
    const executions = await this.prisma.automationExecution.findMany({
      where: {
        automation: { tenantId },
        startedAt: { gte: startDate, lte: endDate },
      },
      include: { automation: { select: { name: true, triggerType: true } } },
    });

    const byAutomation = executions.reduce((acc, e) => {
      const key = e.automationId;
      if (!acc[key]) {
        acc[key] = { automationId: key, name: e.automation.name, trigger: e.automation.triggerType, triggers: 0, executed: 0, failed: 0 };
      }
      acc[key].triggers++;
      if (e.status === 'COMPLETED') acc[key].executed++;
      if (e.status === 'FAILED') acc[key].failed++;
      return acc;
    }, {} as Record<string, any>);

    return Object.values(byAutomation).map(a => ({
      ...a,
      successRate: a.triggers > 0 ? (a.executed / a.triggers) * 100 : 0,
      estimatedLeads: Math.floor(a.executed * 0.15),
      estimatedSales: Math.floor(a.executed * 0.03),
      estimatedRevenue: Math.floor(a.executed * 0.03 * 500),
    }));
  }

  private aggregateByGranularity(insights: any[], granularity: 'day' | 'week' | 'month') {
    const grouped = insights.reduce((acc, i) => {
      let key: string;
      const date = new Date(i.date);
      if (granularity === 'day') key = date.toISOString().slice(0, 10);
      else if (granularity === 'week') {
        const weekStart = new Date(date);
        weekStart.setDate(date.getDate() - date.getDay());
        key = weekStart.toISOString().slice(0, 10);
      } else {
        key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      }

      if (!acc[key]) {
        acc[key] = { date: key, spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0, count: 0 };
      }
      acc[key].spend += Number(i.spend);
      acc[key].impressions += Number(i.impressions);
      acc[key].clicks += Number(i.clicks);
      acc[key].conversions += Number(i.conversions);
      acc[key].revenue += Number(i.conversionValue || 0);
      acc[key].count++;
      return acc;
    }, {} as Record<string, any>);

    return Object.values(grouped).map((g: any) => ({
      ...g,
      roas: g.spend > 0 ? g.revenue / g.spend : 0,
      cpa: g.conversions > 0 ? g.spend / g.conversions : 0,
      ctr: g.impressions > 0 ? (g.clicks / g.impressions) * 100 : 0,
      cpm: g.impressions > 0 ? (g.spend / g.impressions) * 1000 : 0,
    }));
  }

  private monthDiff(start: Date, end: Date) {
    return (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  }
}