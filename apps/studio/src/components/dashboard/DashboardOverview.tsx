'use client';

import { useState, useEffect } from 'react';
import {
  Target,
  DollarSign,
  Users,
  TrendingUp,
  TrendingDown,
  Activity,
  Instagram,
  Chrome,
  Music,
  ShoppingBag,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  RefreshCw,
  Calendar,
  Filter,
  Download,
  ExternalLink,
} from 'lucide-react';
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ComposedChart,
} from 'recharts';
import { format, subDays, startOfMonth, endOfMonth, eachDayOfInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { trafficApi } from '@/lib/api';

interface KPIData {
  label: string;
  value: string | number;
  change: number;
  changeLabel: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  color: string;
  trend: 'up' | 'down' | 'neutral';
}

interface ChartDataPoint {
  date: string;
  fullDate: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  roas: number;
  cpa: number;
  ctr: number;
  cpm: number;
}

interface PlatformData {
  platform: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  roas: number;
  color: string;
}

const icons = {
  Target,
  DollarSign,
  Users,
  TrendingUp,
  Activity,
  Instagram,
  Chrome,
  Music,
  ShoppingBag,
  Zap,
};

// Vexora tokens (from apps/studio/src/app/globals.css)
const VEXORA_TOKENS = {
  primary: '#4F46E5',
  bgPrimary: '#020617',
  bgSecondary: '#1E293B',
  bgTertiary: '#334155',
  bgCard: '#0F172A',
  bgHover: '#1E293B',
  bgActive: '#334155',
  textPrimary: '#F8FAFC',
  textSecondary: '#E2E8F0',
  textTertiary: '#94A3B8',
  textMuted: '#64748B',
  textInverse: '#020617',
  borderPrimary: '#1E293B',
  borderSecondary: '#475569',
  borderFocus: '#4F46E5',
  accentBlue: '#60a5fa',
  accentPurple: '#a78bfa',
  accentGreen: '#34d399',
  accentOrange: '#fbbf24',
  accentRed: '#f87171',
  accentPink: '#f472b6',
};

function mapVexoraColor(colorHex: string, fallback: string): string {
  return (VEXORA_TOKENS as Record<string, string>)[colorHex] || fallback;
}

interface KPIData { label: string; value: string | number; change: number; changeLabel: string; icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>; color: string; trend: 'up' | 'down' | 'neutral'; }
interface ChartDataPoint { date: string; fullDate: string; spend: number; impressions: number; clicks: number; conversions: number; roas: number; cpa: number; ctr: number; cpm: number; platform: string; }
interface PlatformData { platform: string; spend: number; impressions: number; clicks: number; conversions: number; roas: number; cpa: number; ctr: number; color: string; }

function generateMockData(days: number): ChartDataPoint[] {
  const data: ChartDataPoint[] = [];
  const endDate = new Date();
  const startDate = subDays(endDate, days - 1);

  eachDayOfInterval({ start: startDate, end: endDate }).forEach((date, i) => {
    const baseSpend = 500 + Math.sin(i * 0.3) * 200 + Math.random() * 100;
    const baseImpressions = 10000 + Math.sin(i * 0.2) * 3000 + Math.random() * 2000;
    const baseClicks = baseImpressions * (0.015 + Math.random() * 0.01);
    const baseConversions = baseClicks * (0.03 + Math.random() * 0.02);

    data.push({
      date: format(date, 'dd/MM'),
      fullDate: format(date, 'yyyy-MM-dd'),
      platform: 'Meta',
      spend: Math.round(baseSpend * 100) / 100,
      impressions: Math.round(baseImpressions),
      clicks: Math.round(baseClicks),
      conversions: Math.round(baseConversions),
      roas: Math.round((baseConversions * 150) / baseSpend * 100) / 100,
      cpa: Math.round(baseSpend / Math.max(1, baseConversions) * 100) / 100,
      ctr: Math.round((baseClicks / baseImpressions) * 10000) / 100,
      cpm: Math.round((baseSpend / baseImpressions) * 1000 * 100) / 100,
    });
  });

  return data;
}

function generatePlatformData(): PlatformData[] {
  return [
    { platform: 'Meta', spend: 12450, impressions: 245000, clicks: 3675, conversions: 124, roas: 3.2, cpa: 67.16, ctr: 1.68, color: '#1877f2' },
    { platform: 'Google', spend: 8900, impressions: 156000, clicks: 4680, conversions: 156, roas: 4.1, cpa: 45.56, ctr: 3.0, color: '#4285f4' },
    { platform: 'TikTok', spend: 4300, impressions: 189000, clicks: 2835, conversions: 67, roas: 2.8, cpa: 64.19, ctr: 1.5, color: '#000000' },
    { platform: 'Instagram', spend: 6700, impressions: 134000, clicks: 2010, conversions: 89, roas: 3.5, cpa: 75.31, ctr: 1.5, color: '#e4405f' },
  ];
}

const mockKPIs: KPIData[] = [
  {
    label: 'Gasto Total',
    value: 'R$ 32.350',
    change: 12.5,
    changeLabel: 'vs mês anterior',
    icon: DollarSign,
    color: '#3b82f6',
    trend: 'up',
  },
  {
    label: 'Impressões',
    value: '724.000',
    change: 8.2,
    changeLabel: 'vs mês anterior',
    icon: Activity,
    color: '#8b5cf6',
    trend: 'up',
  },
  {
    label: 'Conversões',
    value: 436,
    change: -3.1,
    changeLabel: 'vs mês anterior',
    icon: Target,
    color: '#10b981',
    trend: 'down',
  },
  {
    label: 'ROAS Médio',
    value: '3.42x',
    change: 5.7,
    changeLabel: 'vs mês anterior',
    icon: TrendingUp,
    color: '#f59e0b',
    trend: 'up',
  },
  {
    label: 'CPA Médio',
    value: 'R$ 74,20',
    change: -2.3,
    changeLabel: 'vs mês anterior',
    icon: DollarSign,
    color: '#ec4899',
    trend: 'down',
  },
  {
    label: 'CTR Médio',
    value: '2.34%',
    change: 1.8,
    changeLabel: 'vs mês anterior',
    icon: Activity,
    color: '#06b6d4',
    trend: 'up',
  },
];

const platformData = generatePlatformData();
const chartData30d = generateMockData(30);
const chartData7d = generateMockData(7);

/* Real API data fetched from trafficApi - replaced mockKPIs, generateMockData, generatePlatformData */
export function DashboardOverview({ tenantId }: { tenantId?: string }) {
  const [dateRange, setDateRange] = useState<'7d' | '30d' | '90d' | 'custom'>('30d');
  const [chartMetric, setChartMetric] = useState<'spend' | 'impressions' | 'clicks' | 'conversions' | 'roas' | 'cpa' | 'ctr'>('spend');
  const [chartData, setChartData] = useState<ChartDataPoint[]>([]);
  const [platformData, setPlatformData] = useState<PlatformData[]>([]);
  const [kpiData, setKpiData] = useState<KPIData[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const endDate = new Date();
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - (dateRange === '7d' ? 7 : dateRange === '90d' ? 90 : 30));

        const params = new URLSearchParams();
        params.append('startDate', startDate.toISOString().slice(0, 10));
        params.append('endDate', endDate.toISOString().slice(0, 10));
        params.append('granularity', 'day');

        const [timeseriesRes, platformRes] = await Promise.all([
          trafficApi.insights.timeseries({
            startDate: startDate.toISOString().slice(0, 10),
            endDate: endDate.toISOString().slice(0, 10),
            granularity: 'day',
          }) as any,
          trafficApi.insights.platformComparison(
            startDate.toISOString().slice(0, 10),
            endDate.toISOString().slice(0, 10)
          ) as any,
        ]);

        const timeseries = Array.isArray(timeseriesRes) ? timeseriesRes : timeseriesRes?.data || timeseriesRes?.timeseries || [];
        const platforms = Array.isArray(platformRes) ? platformRes : platformRes?.data || platformRes?.platforms || [];

        setChartData(timeseries.map((t: any) => ({
          date: t.date || t.startDate || t.period || '',
          fullDate: t.date || t.startDate || t.period || '',
          platform: t.platform || 'Meta',
          spend: Number(t.spend || t.gasto || 0),
          impressions: Number(t.impressions || 0),
          clicks: Number(t.clicks || 0),
          conversions: Number(t.conversions || t.conv || 0),
          roas: Number(t.roas || 0),
          cpa: Number(t.cpa || 0),
          ctr: Number(t.ctr || 0),
          cpm: Number(t.cpm || 0),
        })));

        setPlatformData(platforms.map((p: any) => ({
          platform: p.platform || p.name || 'Meta',
          spend: Number(p.spend || 0),
          impressions: Number(p.impressions || 0),
          clicks: Number(p.clicks || 0),
          conversions: Number(p.conversions || 0),
          roas: Number(p.roas || 0),
          cpa: Number(p.cpa || 0),
          ctr: Number(p.ctr || 0),
          color: p.color || '#4F46E5',
        })));

        // Compute KPIs from real data
        const totalSpend = timeseries.reduce((sum: number, t: { spend: number; gasto?: number }) => sum + (Number(t.spend || t.gasto || 0)), 0);
        const totalImpressions = timeseries.reduce((sum: number, t: { impressions?: number }) => sum + (Number(t.impressions || 0)), 0);
        const totalClicks = timeseries.reduce((sum: number, t: { clicks?: number }) => sum + (Number(t.clicks || 0)), 0);
        const totalConversions = timeseries.reduce((sum: number, t: { conversions?: number; conv?: number }) => sum + (Number(t.conversions || t.conv || 0)), 0);
        const totalClicksCount = totalClicks;
        const totalImpressionsCount = totalImpressions;
        const overallCTR = totalImpressionsCount > 0 ? (totalClicksCount / totalImpressionsCount) * 100 : 0;
        const avgCPM = totalImpressionsCount > 0 ? (totalSpend / totalImpressionsCount) * 1000 : 0;
        const avgROAS = totalClicksCount > 0 ? timeseries.reduce((sum: number, t: { roas?: number; clicks?: number }) => sum + (Number(t.roas || 0) * Number(t.clicks || 0)), 0) / (totalClicksCount * 1) : 0;

setKpiData([
          {
            label: 'Gasto Total',
            value: totalSpend.toLocaleString('pt-BR', { minimumFractionDigits: 2 }),
            change: 0,
            changeLabel: 'vs mês anterior',
            icon: DollarSign,
            color: '#3b82f6',
            trend: 'up',
          },
          {
            label: 'Impressões',
            value: totalImpressions.toLocaleString('pt-BR'),
            change: 0,
            changeLabel: 'vs mês anterior',
            icon: Users,
            color: '#10b981',
            trend: 'up',
          },
          {
            label: 'Cliques',
            value: totalClicks.toLocaleString('pt-BR'),
            change: 0,
            changeLabel: 'vs mês anterior',
            icon: Target,
            color: '#fbbf24',
            trend: 'up',
          },
          {
            label: 'Conversões',
            value: totalConversions.toLocaleString('pt-BR'),
            change: 0,
            changeLabel: 'vs mês anterior',
            icon: TrendingUp,
            color: '#f59e0b',
            trend: 'up',
          },
          {
            label: 'ROAS Médio',
            value: avgROAS.toFixed(2) + 'x',
            change: 0,
            changeLabel: 'vs mês anterior',
            icon: TrendingUp,
            color: '#f59e0b',
            trend: 'up',
          },
          {
            label: 'CPA Médio',
            value: totalConversions > 0 ? (totalSpend / totalConversions).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : 'R$ 0,00',
            change: 0,
            changeLabel: 'vs mês anterior',
            icon: DollarSign,
            color: '#ef4444',
            trend: 'down',
          },
          {
            label: 'CTR Médio',
            value: overallCTR.toFixed(2) + '%',
            change: 0,
            changeLabel: 'vs mês anterior',
            icon: Activity,
            color: '#06b6d4',
            trend: 'up',
          },
          {
            label: 'CPM Médio',
            value: avgCPM.toFixed(2) + 'R$',
            change: 0,
            changeLabel: 'vs mês anterior',
            icon: Target,
            color: '#8b5cf6',
            trend: 'up',
          },
        ]);
      } catch (error) {
        console.error('Falha ao carregar dados do dashboard', error);
        setChartData([]);
        setPlatformData([]);
        setKpiData([]);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [dateRange]);

  const formatValue = (value: number, metric: string) => {
    if (metric === 'spend') return `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
    if (metric === 'impressions' || metric === 'clicks' || metric === 'conversions') return value.toLocaleString('pt-BR');
    if (metric === 'roas') return `${value.toFixed(2)}x`;
    if (metric === 'cpa') return `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
    if (metric === 'ctr' || metric === 'cpm') return `${value.toFixed(2)}%`;
    return value.toString();
  };

  const metricLabels: Record<string, string> = {
    spend: 'Gasto (R$)',
    impressions: 'Impressões',
    clicks: 'Cliques',
    conversions: 'Conversões',
    roas: 'ROAS',
    cpa: 'CPA (R$)',
    ctr: 'CTR (%)',
  };

  const currentData = chartData[chartData.length - 1];
  const previousData = chartData[chartData.length - 2];
  const metricChange = currentData && previousData
    ? ((currentData[chartMetric] - previousData[chartMetric]) / previousData[chartMetric] * 100)
    : 0;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header with Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Visão Geral do Tráfego</h2>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Acompanhe performance de todas as suas campanhas Meta, Google e TikTok em tempo real
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 bg-gray-100 dark:bg-gray-800 rounded-xl px-4 py-2">
            <Calendar className="w-4 h-4 text-gray-400" />
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as typeof dateRange)}
              className="bg-transparent border-none text-sm font-medium text-gray-700 dark:text-gray-300 focus:outline-none cursor-pointer"
              aria-label="Período"
            >
              <option value="7d">Últimos 7 dias</option>
              <option value="30d">Últimos 30 dias</option>
              <option value="90d">Últimos 90 dias</option>
              <option value="custom">Personalizado</option>
            </select>
          </div>
          <button className="btn btn-outline btn-sm hidden sm:flex">
            <Filter className="w-4 h-4" />
            Filtros
          </button>
          <button className="btn btn-outline btn-sm">
            <Download className="w-4 h-4" />
            Exportar
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiData.map((kpi, index) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="kpi-card card-hover-lift animate-slideUp"
              style={{ animationDelay: `${index * 50}ms` }}
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="kpi-label">{kpi.label}</p>
                  <p className="kpi-value mt-1">{kpi.value}</p>
                  <div className={`kpi-change ${kpi.trend === 'up' ? 'positive' : kpi.trend === 'down' ? 'negative' : 'neutral'}`}>
                    {kpi.trend === 'up' ? <TrendingUp className="w-3.5 h-3.5" /> : kpi.trend === 'down' ? <TrendingDown className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                    <span>{Math.abs(kpi.change).toFixed(1)}%</span>
                    <span className="text-gray-500 dark:text-gray-400">{kpi.changeLabel}</span>
                  </div>
                </div>
                <div className={`p-3 rounded-xl ${kpi.color} bg-opacity-10`}>
                  <Icon className="w-6 h-6" style={{ color: kpi.color }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Spend & Performance Chart */}
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Gasto & Performance</h3>
            </div>
            <div className="flex items-center gap-1 tabs">
              {(['spend', 'impressions', 'clicks', 'conversions', 'roas', 'cpa', 'ctr'] as const).map((metric) => (
                <button
                  key={metric}
                  onClick={() => setChartMetric(metric)}
                  className={`tab ${chartMetric === metric ? 'active' : ''} text-xs`}
                >
                  {metricLabels[metric]}
                </button>
              ))}
            </div>
          </div>

          <div className="chart-container" style={{ height: 320 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                  dy={10}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value) => {
                    if (chartMetric === 'spend') return `R$ ${(value/1000).toFixed(0)}k`;
                    if (chartMetric === 'impressions' || chartMetric === 'clicks') return value >= 1000 ? `${(value/1000).toFixed(0)}k` : value;
                    if (chartMetric === 'conversions') return value;
                    if (chartMetric === 'roas') return `${value.toFixed(1)}x`;
                    if (chartMetric === 'cpa') return `R$ ${value.toFixed(0)}`;
                    if (chartMetric === 'ctr') return `${value.toFixed(1)}%`;
                    return value;
                  }}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value) => value}
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  contentStyle={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-primary)',
                    borderRadius: 'var(--radius-lg)',
                    boxShadow: 'var(--shadow-xl)',
                  }}
                  labelStyle={{ color: 'var(--text-primary)', fontWeight: 600 }}
                  itemStyle={{ fontSize: '12px' }}
                  formatter={(value: number, name: string) => {
                    if (name === 'spend') return [`R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, 'Gasto'];
                    if (name === 'impressions') return [value.toLocaleString('pt-BR'), 'Impressões'];
                    if (name === 'clicks') return [value.toLocaleString('pt-BR'), 'Cliques'];
                    if (name === 'conversions') return [value.toLocaleString('pt-BR'), 'Conversões'];
                    if (name === 'roas') return [`${value.toFixed(2)}x`, 'ROAS'];
                    if (name === 'cpa') return [`R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, 'CPA'];
                    if (name === 'ctr') return [`${value.toFixed(2)}%`, 'CTR'];
                    return [value, name];
                  }}
                />
                <Legend
                  wrapperStyle={{ paddingTop: 20 }}
                  formatter={(value) => metricLabels[value as string] || value}
                />

                {chartMetric === 'spend' && (
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="spend"
                    stroke="#3b82f6"
                    fill="#3b82f6"
                    fillOpacity={0.1}
                    strokeWidth={2}
                    name="spend"
                  />
                )}
                {chartMetric === 'impressions' && (
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="impressions"
                    stroke="#8b5cf6"
                    fill="#8b5cf6"
                    fillOpacity={0.1}
                    strokeWidth={2}
                    name="impressions"
                  />
                )}
                {chartMetric === 'clicks' && (
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="clicks"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ r: 3, strokeWidth: 2 }}
                    activeDot={{ r: 5, strokeWidth: 2 }}
                    name="clicks"
                  />
                )}
                {chartMetric === 'conversions' && (
                  <Bar
                    yAxisId="left"
                    dataKey="conversions"
                    fill="#f59e0b"
                    radius={[4, 4, 0, 0] as [number, number, number, number]}
                    name="conversions"
                    maxBarSize={40}
                  />
                )}
                {chartMetric === 'roas' && (
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="roas"
                    stroke="#ec4899"
                    strokeWidth={3}
                    dot={{ r: 4, strokeWidth: 2, fill: '#ec4899' }}
                    activeDot={{ r: 6, strokeWidth: 2 }}
                    name="roas"
                  />
                )}
                {chartMetric === 'cpa' && (
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="cpa"
                    stroke="#ef4444"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={{ r: 3, strokeWidth: 2 }}
                    name="cpa"
                  />
                )}
                {chartMetric === 'ctr' && (
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="ctr"
                    stroke="#06b6d4"
                    fill="#06b6d4"
                    fillOpacity={0.1}
                    strokeWidth={2}
                    name="ctr"
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Current Value Summary */}
          <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200 dark:border-gray-800">
            <div className="flex items-center gap-4">
              <span className="text-sm text-gray-500">Valor atual:</span>
              <span className="text-xl font-bold text-gray-900 dark:text-white">
                {formatValue(currentData?.[chartMetric] || 0, chartMetric)}
              </span>
            </div>
            <div className={`flex items-center gap-1 ${metricChange >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {metricChange >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
              <span className="text-sm font-medium">{Math.abs(metricChange).toFixed(1)}%</span>
              <span className="text-sm text-gray-500">vs dia anterior</span>
            </div>
          </div>
        </div>

        {/* Platform Comparison */}
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Comparativo por Plataforma</h3>
            </div>
            <select
              className="input input-sm w-auto px-3 py-1.5 text-sm bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700"
              defaultValue="roas"
              onChange={(e) => {}}
            >
              <option value="roas">ROAS</option>
              <option value="spend">Gasto</option>
              <option value="conversions">Conversões</option>
              <option value="cpa">CPA</option>
              <option value="ctr">CTR</option>
            </select>
          </div>

          <div className="space-y-4">
            {platformData.map((platform, index) => (
              <div
                key={platform.platform}
                className="flex items-center gap-4 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors animate-slideUp"
                style={{ animationDelay: `${index * 80}ms` }}
              >
                <div className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold" style={{ background: platform.color }}>
                  {platform.platform.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 dark:text-white">{platform.platform} Ads</p>
                  <div className="flex items-center gap-4 mt-1 text-sm text-gray-500">
                    <span>Gasto: <span className="font-medium text-gray-900 dark:text-white">R$ ${platform.spend.toLocaleString('pt-BR')}</span></span>
                    <span>Conv: <span className="font-medium text-gray-900 dark:text-white">{platform.conversions}</span></span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <div className="w-32 h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-1000"
                      style={{
                        width: `${Math.min((platform.roas / 5) * 100, 100)}%`,
                        background: platform.color,
                      }}
                    />
                  </div>
                  <span className="text-lg font-bold" style={{ color: platform.color }}>{platform.roas.toFixed(1)}x</span>
                  <span className="text-xs text-gray-500">ROAS</span>
                </div>
              </div>
            ))}

            {/* Pie Chart for Spend Distribution */}
            <div className="mt-4">
              <div className="chart-container" style={{ height: 200 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={platformData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={2}
                      dataKey="spend"
                      nameKey="platform"
                      label={({ platform, percent }) => `${platform} ${(percent * 100).toFixed(0)}%`}
                      labelLine={false}
                    >
                      {platformData.map((p, i) => (
                        <Cell key={i} fill={p.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number) => [`R$ ${value.toLocaleString('pt-BR')}`, 'Gasto']}
                      contentStyle={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-primary)',
                        borderRadius: 'var(--radius-lg)',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Secondary Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Funnel Chart */}
        <div className="card p-6 xl:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-green-600 dark:text-green-400" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Funil de Conversão Consolidado</h3>
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <RefreshCw className="w-4 h-4" />
              Atualizado há 5 min
            </div>
          </div>

          <div className="flex items-center justify-center gap-4 flex-wrap">
            {[
              { label: 'Impressões', value: 724000, color: '#3b82f6', icon: Activity },
              { label: 'Cliques', value: 13200, color: '#8b5cf6', icon: Zap },
              { label: 'Leads', value: 856, color: '#10b981', icon: Users },
              { label: 'Vendas', value: 436, color: '#f59e0b', icon: ShoppingBag },
            ].map((step, index) => (
              <div key={step.label} className="flex flex-col items-center">
                <div className="relative">
                  <div
                    className="w-24 h-24 rounded-full flex items-center justify-center text-white font-bold text-xl"
                    style={{
                      background: `conic-gradient(${step.color} ${(step.value / 724000) * 360}deg, var(--bg-tertiary) 0deg)`,
                    }}
                  >
                    <div className="w-20 h-20 rounded-full bg-white dark:bg-gray-900 flex items-center justify-center">
                      <span className="text-2xl font-bold text-gray-900 dark:text-white">
                        {((step.value / 724000) * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <step.icon className="absolute -top-2 -right-2 w-5 h-5" style={{ color: step.color }} />
                </div>
                <p className="mt-2 font-medium text-gray-900 dark:text-white">{step.label}</p>
                <p className="text-sm text-gray-500">{step.value.toLocaleString('pt-BR')}</p>
                {index < 3 && (
                  <div className="w-16 h-1 bg-gray-200 dark:bg-gray-700 mt-2 relative">
                    <div
                      className="h-full absolute top-0 left-0 rounded"
                      style={{
                        width: `${(([13200, 856, 436][index] || 1) / ([724000, 13200, 856][index] || 1)) * 100}%`,
                        background: `linear-gradient(90deg, ${step.color}, ${['#8b5cf6', '#10b981', '#f59e0b'][index]})`,
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Top Campaigns */}
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-orange-600 dark:text-orange-400" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Top Campanhas</h3>
            </div>
            <button className="btn btn-ghost btn-sm">
              Ver todas
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {[
              { name: 'Black Friday 2024 - Prospecting', platform: 'Meta', spend: 4500, roas: 4.2, conversions: 67, status: 'active' },
              { name: 'Google Search - Marca', platform: 'Google', spend: 3200, roas: 5.8, conversions: 89, status: 'active' },
              { name: 'TikTok Spark Ads - Produto', platform: 'TikTok', spend: 2100, roas: 3.1, conversions: 34, status: 'active' },
              { name: 'Instagram Reels - Retargeting', platform: 'Instagram', spend: 1800, roas: 4.5, conversions: 42, status: 'paused' },
              { name: 'Meta Advantage+ Shopping', platform: 'Meta', spend: 5600, roas: 3.8, conversions: 112, status: 'active' },
            ].map((campaign, index) => (
              <div
                key={index}
                className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs font-bold" style={{ background: campaign.platform === 'Meta' ? '#1877f2' : campaign.platform === 'Google' ? '#4285f4' : campaign.platform === 'TikTok' ? '#000' : '#e4405f' }}>
                  {campaign.platform.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm text-gray-900 dark:text-white truncate">{campaign.name}</p>
                  <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                    <span>R$ ${campaign.spend.toLocaleString('pt-BR')}</span>
                    <span className="font-medium" style={{ color: campaign.platform === 'Meta' ? '#1877f2' : campaign.platform === 'Google' ? '#4285f4' : campaign.platform === 'TikTok' ? '#000' : '#e4405f' }}>
                      {campaign.roas}x ROAS
                    </span>
                    <span>{campaign.conversions} conv</span>
                  </div>
                </div>
                <span className={`badge ${campaign.status === 'active' ? 'badge-success' : 'badge-gray'}`}>
                  {campaign.status === 'active' ? 'Ativa' : 'Pausada'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Instagram Automation Quick Stats */}
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Instagram className="w-5 h-5 text-pink-600 dark:text-pink-400" />
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Automação Instagram (Últimas 24h)</h3>
          </div>
          <button className="btn btn-primary btn-sm">
            <Zap className="w-3.5 h-3.5" />
            Ver Automações
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
          {[
            { label: 'Comentários Respondidos', value: '1.247', icon: 'MessageSquare', color: '#3b82f6', change: '+12%' },
            { label: 'DMs Enviadas', value: '892', icon: 'Send', color: '#8b5cf6', change: '+8%' },
            { label: 'Novos Leads', value: '156', icon: 'UserPlus', color: '#10b981', change: '+23%' },
            { label: 'Vendas via DM', value: '34', icon: 'ShoppingBag', color: '#f59e0b', change: '+5%' },
            { label: 'Taxa Resposta', value: '98.2%', icon: 'CheckCircle', color: '#ec4899', change: '+0.3%' },
            { label: 'Tempo Médio Resp.', value: '12s', icon: 'Clock', color: '#06b6d4', change: '-2s' },
            { label: 'Follow-to-Unlock', value: '89', icon: 'UserCheck', color: '#8b5cf6', change: '+15%' },
            { label: 'Avaliações 5★', value: '23', icon: 'Star', color: '#f59e0b', change: '+7' },
          ].map((stat, index) => (
            <div key={index} className="text-center p-4 bg-gradient-to-br from-gray-50 to-transparent dark:from-gray-800/50 rounded-xl">
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{stat.value}</p>
              <p className="text-xs text-gray-500 mt-1">{stat.label}</p>
              <p className="text-xs text-green-600 dark:text-green-400 font-medium mt-1">{stat.change}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}