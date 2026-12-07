'use client';

import { useState, useEffect } from 'react';
import { trafficApi } from '@/lib/api';
import {
  Calendar,
  Filter,
  Download,
  ExternalLink,
  TrendingUp,
  TrendingDown,
  Target,
  DollarSign,
  Users,
  Activity,
  Zap,
  BarChart3,
  LineChart as LineChartIcon,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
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
  ScatterChart,
  Scatter,
} from 'recharts';
import { format, subDays, startOfMonth, endOfMonth, eachDayOfInterval, subMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface AnalyticsDataPoint {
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
  platform: string;
}

interface PlatformComparison {
  platform: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  roas: number;
  cpa: number;
  ctr: number;
  color: string;
}

const COLORS = ['#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#ef4444', '#06b6d4', '#84cc16'];

export function AnalyticsView({ tenantId }: { tenantId?: string }) {
  const [dateRange, setDateRange] = useState<'7d' | '30d' | '90d' | '12m' | 'custom'>('30d');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['Meta', 'Google', 'TikTok', 'Instagram']);
  const [chartMetric, setChartMetric] = useState<'spend' | 'impressions' | 'clicks' | 'conversions' | 'roas' | 'cpa' | 'ctr'>('spend');
  const [attributionModel, setAttributionModel] = useState<'last_click' | 'first_click' | 'linear' | 'time_decay' | 'data_driven'>('data_driven');
  const [isLoading, setIsLoading] = useState(false);

  const [timeSeriesData, setTimeSeriesData] = useState<AnalyticsDataPoint[]>([]);
  const [platformComparison, setPlatformComparison] = useState<PlatformComparison[]>([]);
  const [funnelData, setFunnelData] = useState<{ stage: string; value: number; rate: number }[]>([]);
  const [cohortData, setCohortData] = useState<any[]>([]);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const days = dateRange === '7d' ? 7 : dateRange === '30d' ? 30 : dateRange === '90d' ? 90 : 365;
        const endDate = new Date();
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - days + 1);

        const dateStr = (d: Date) => d.toISOString().slice(0, 10);

        // Timeseries for the time series chart (real data)
        try {
          const timeseriesRes = await trafficApi.insights.timeseries({
            startDate: dateStr(startDate),
            endDate: dateStr(endDate),
            granularity: 'day',
          });
          const timeseries = Array.isArray(timeseriesRes) ? timeseriesRes : (timeseriesRes?.data || timeseriesRes?.timeseries || timeseriesRes || []);
          if (Array.isArray(timeseries)) {
            setTimeSeriesData(timeseries.map((t: any) => ({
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
          }
        } catch (e) {
          console.warn('Analytics timeseries unavailable', e);
        }

        // Platform comparison for the comparison card and KPIs
        try {
          const platformRes = await trafficApi.insights.platformComparison(dateStr(startDate), dateStr(endDate));
          const platforms = Array.isArray(platformRes) ? platformRes : (platformRes?.data || platformRes?.platforms || platformRes || []);
          if (Array.isArray(platforms)) {
            setPlatformComparison(platforms.map((p: any) => ({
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
          }
        } catch (e) {
          console.warn('Analytics platform comparison unavailable', e);
        }

        // Funnel from real data
        try {
          const funnelRes = await trafficApi.insights.funnel(dateStr(startDate), dateStr(endDate));
          const funnelRaw = Array.isArray(funnelRes) ? funnelRes : (funnelRes?.data || funnelRes || []);
          if (Array.isArray(funnelRaw) && funnelRaw.length > 0) {
            setFunnelData(
              funnelRaw.map((f: any, i: number) => ({
                stage: f.stage || `Etapa ${i + 1}`,
                value: Number(f.value ?? f.count ?? 0),
                rate: f.rate !== undefined ? Number(f.rate) : (funnelRaw.length > 1 ? 100 - ((i / (funnelRaw.length - 1)) * 100) : 100),
              }))
            );
          }
        } catch (e) {
          console.warn('Analytics funnel unavailable', e);
        }

        // Cohort from real data
        try {
          const cohortRes = await trafficApi.insights.cohort(12);
          const cohortRaw = Array.isArray(cohortRes) ? cohortRes : (cohortRes?.data || cohortRes || []);
          if (Array.isArray(cohortRaw) && cohortRaw.length > 0) {
            setCohortData(
              cohortRaw.map((c: any, i: number) => ({
                month: c.month || c.name || ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][i],
                newCustomers: Number(c.newCustomers ?? c.new ?? 0),
                retainedMonth1: Number(c.retainedMonth1 ?? c.month1 ?? c.retained_1 ?? 0),
                retainedMonth2: Number(c.retainedMonth2 ?? c.month2 ?? c.retained_2 ?? 0),
                retainedMonth3: Number(c.retainedMonth3 ?? c.month3 ?? c.retained_3 ?? 0),
                ltv: Number(c.ltv ?? c.lifetimeValue ?? 0),
              }))
            );
          }
        } catch (e) {
          console.warn('Analytics cohort unavailable', e);
        }
      } catch (e) {
        console.warn('Analytics fetch failed', e);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [dateRange, selectedPlatforms]);

  const aggregatedData = timeSeriesData.reduce((acc, point) => {
    const existing = acc.find(d => d.date === point.date);
    if (existing) {
      existing.spend += point.spend;
      existing.impressions += point.impressions;
      existing.clicks += point.clicks;
      existing.conversions += point.conversions;
      existing.roas = existing.spend > 0 ? (existing.conversions * 150) / existing.spend : 0;
      existing.cpa = existing.conversions > 0 ? existing.spend / existing.conversions : 0;
      existing.ctr = existing.impressions > 0 ? (existing.clicks / existing.impressions) * 100 : 0;
      existing.cpm = existing.impressions > 0 ? (existing.spend / existing.impressions) * 1000 : 0;
    } else {
      acc.push({ ...point, platform: 'Total' });
    }
    return acc;
  }, [] as AnalyticsDataPoint[]);

  const formatValue = (value: number, metric: string) => {
    if (metric === 'spend') return `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
    if (['impressions', 'clicks', 'conversions'].includes(metric)) return value.toLocaleString('pt-BR');
    if (metric === 'roas') return `${value.toFixed(2)}x`;
    if (metric === 'cpa') return `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
    if (['ctr', 'cpm'].includes(metric)) return `${value.toFixed(2)}%`;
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

  const currentData = aggregatedData[aggregatedData.length - 1];
  const previousData = aggregatedData[aggregatedData.length - 2];
  const metricChange = currentData && previousData && previousData[chartMetric] > 0
    ? ((currentData[chartMetric] - previousData[chartMetric]) / previousData[chartMetric] * 100)
    : 0;

  const totalSpend = platformComparison.reduce((sum, p) => sum + p.spend, 0);
  const totalConversions = platformComparison.reduce((sum, p) => sum + p.conversions, 0);
  const avgRoas = platformComparison.reduce((sum, p) => sum + p.roas, 0) / platformComparison.length;
  const avgCpa = platformComparison.reduce((sum, p) => sum + p.cpa, 0) / platformComparison.length;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Analytics Avançado</h2>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Análise profunda de performance, atribuição e funil de conversão
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 bg-gray-100 dark:bg-gray-800 rounded-xl px-4 py-2">
            <Calendar className="w-4 h-4 text-gray-400" />
            <select value={dateRange} onChange={(e) => setDateRange(e.target.value as typeof dateRange)} className="bg-transparent border-none text-sm font-medium text-gray-700 dark:text-gray-300 focus:outline-none cursor-pointer">
              <option value="7d">Últimos 7 dias</option>
              <option value="30d">Últimos 30 dias</option>
              <option value="90d">Últimos 90 dias</option>
              <option value="12m">Últimos 12 meses</option>
              <option value="custom">Personalizado</option>
            </select>
          </div>
          <button className="btn btn-outline btn-sm">
            <Filter className="w-4 h-4" />
            Filtros
          </button>
          <button className="btn btn-outline btn-sm">
            <Download className="w-4 h-4" />
            Exportar
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Gasto Total', value: formatValue(totalSpend, 'spend'), icon: DollarSign, color: 'text-blue-600', bg: 'bg-blue-100 dark:bg-blue-900/30', change: '+12.5%', trend: 'up' },
          { label: 'Conversões', value: totalConversions.toLocaleString('pt-BR'), icon: Target, color: 'text-green-600', bg: 'bg-green-100 dark:bg-green-900/30', change: '+8.2%', trend: 'up' },
          { label: 'ROAS Médio', value: avgRoas.toFixed(2) + 'x', icon: TrendingUp, color: 'text-purple-600', bg: 'bg-purple-100 dark:bg-purple-900/30', change: '+5.1%', trend: 'up' },
          { label: 'CPA Médio', value: formatValue(avgCpa, 'cpa'), icon: DollarSign, color: 'text-orange-600', bg: 'bg-orange-100 dark:bg-orange-900/30', change: '-3.2%', trend: 'down' },
        ].map((stat, i) => (
          <div key={i} className="card p-4 card-hover-lift">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">{stat.label}</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{stat.value}</p>
                <div className={`flex items-center gap-1 mt-1 ${stat.trend === 'up' ? 'text-green-600' : 'text-red-600'}`}>
                  {stat.trend === 'up' ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                  <span className="text-sm font-medium">{stat.change}</span>
                  <span className="text-xs text-gray-500">vs período anterior</span>
                </div>
              </div>
              <div className={`p-3 rounded-xl ${stat.bg}`}>
                <stat.icon className="w-5 h-5" style={{ color: stat.color.replace('text-', '') }} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Platform Filter Tabs */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-gray-500 mr-2">Plataformas:</span>
          {['Meta', 'Google', 'TikTok', 'Instagram'].map(platform => (
            <button
              key={platform}
              onClick={() => setSelectedPlatforms(prev =>
                prev.includes(platform) ? prev.filter(p => p !== platform) : [...prev, platform]
              )}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                selectedPlatforms.includes(platform)
                  ? `text-white shadow-sm ${platform === 'Meta' ? 'bg-blue-600' : platform === 'Google' ? 'bg-blue-500' : platform === 'TikTok' ? 'bg-gray-900' : 'bg-pink-600'}`
                  : 'text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              {platform}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <span className="text-sm text-gray-500">Atribuição:</span>
            <select value={attributionModel} onChange={(e) => setAttributionModel(e.target.value as typeof attributionModel)} className="input w-auto text-sm py-1.5">
              <option value="data_driven">Data Driven (ML)</option>
              <option value="last_click">Último Clique</option>
              <option value="first_click">Primeiro Clique</option>
              <option value="linear">Linear</option>
              <option value="time_decay">Decaimento Temporal</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Time Series Chart */}
        <div className="card p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Evolução Temporal - {metricLabels[chartMetric]}</h3>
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

          <div className="chart-container" style={{ height: 350 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={aggregatedData}>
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
                    if (['impressions', 'clicks'].includes(chartMetric)) return value >= 1000 ? `${(value/1000).toFixed(0)}k` : value;
                    if (chartMetric === 'conversions') return value;
                    if (chartMetric === 'roas') return `${value.toFixed(1)}x`;
                    if (chartMetric === 'cpa') return `R$ ${value.toFixed(0)}`;
                    if (chartMetric === 'ctr') return `${value.toFixed(1)}%`;
                    return value;
                  }}
                />
                <Tooltip
                  contentStyle={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-primary)',
                    borderRadius: 'var(--radius-lg)',
                    boxShadow: 'var(--shadow-xl)',
                  }}
                  labelStyle={{ color: 'var(--text-primary)', fontWeight: 600 }}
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
                <Legend wrapperStyle={{ paddingTop: 20 }} />

                {chartMetric === 'spend' && (
                  <Area yAxisId="left" type="monotone" dataKey="spend" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.1} strokeWidth={2} name="spend" />
                )}
                {chartMetric === 'impressions' && (
                  <Area yAxisId="left" type="monotone" dataKey="impressions" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.1} strokeWidth={2} name="impressions" />
                )}
                {chartMetric === 'clicks' && (
                  <Line yAxisId="left" type="monotone" dataKey="clicks" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} name="clicks" />
                )}
                {chartMetric === 'conversions' && (
                  <Bar yAxisId="left" dataKey="conversions" fill="#f59e0b" radius={[4, 4, 0, 0] as any} name="conversions" maxBarSize={30} />
                )}
                {chartMetric === 'roas' && (
                  <Line yAxisId="right" type="monotone" dataKey="roas" stroke="#ec4899" strokeWidth={3} dot={{ r: 4, fill: '#ec4899' }} activeDot={{ r: 6 }} name="roas" />
                )}
                {chartMetric === 'cpa' && (
                  <Line yAxisId="left" type="monotone" dataKey="cpa" stroke="#ef4444" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 3 }} name="cpa" />
                )}
                {chartMetric === 'ctr' && (
                  <Area yAxisId="left" type="monotone" dataKey="ctr" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.1} strokeWidth={2} name="ctr" />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Platform Comparison */}
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Comparativo por Plataforma</h3>
            </div>
          </div>

          <div className="space-y-3">
            {platformComparison.map((platform, index) => (
              <div key={platform.platform} className="flex items-center gap-4 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors animate-slideUp" style={{ animationDelay: `${index * 80}ms` }}>
                <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold" style={{ background: platform.color }}>
                  {platform.platform.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 dark:text-white">{platform.platform} Ads</p>
                  <div className="flex flex-wrap gap-4 mt-1 text-sm text-gray-500">
                    <span>Gasto: <span className="font-medium text-gray-900 dark:text-white">R$ ${platform.spend.toLocaleString('pt-BR')}</span></span>
                    <span>Conv: <span className="font-medium text-gray-900 dark:text-white">{platform.conversions}</span></span>
                    <span>CTR: <span className="font-medium text-gray-900 dark:text-white">{platform.ctr.toFixed(2)}%</span></span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 text-right">
                  <div className="w-24 h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-1000" style={{ width: `${Math.min((platform.roas / 6) * 100, 100)}%`, background: platform.color }} />
                  </div>
                  <span className="text-lg font-bold" style={{ color: platform.color }}>{platform.roas.toFixed(1)}x</span>
                  <span className="text-xs text-gray-500">ROAS</span>
                </div>
              </div>
            ))}
          </div>

          {/* Pie Chart */}
          <div className="mt-6">
            <div className="chart-container" style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={platformComparison}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={90}
                    paddingAngle={3}
                    dataKey="spend"
                    nameKey="platform"
                    label={({ platform, percent }) => `${platform} ${(percent * 100).toFixed(0)}%`}
                    labelLine={false}
                  >
                    {platformComparison.map((_, i) => <Cell key={i} fill={COLORS[i]} />)}
                  </Pie>
                  <Tooltip formatter={(value: number) => [`R$ ${value.toLocaleString('pt-BR')}`, 'Gasto']} contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-lg)' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <p className="text-center text-sm text-gray-500 mt-2">Distribuição de Gasto por Plataforma</p>
          </div>
        </div>
      </div>

      {/* Second Row: Funnel + Scatter + Cohort */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Conversion Funnel */}
        <div className="card p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-green-600 dark:text-green-400" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Funil de Conversão Completo</h3>
            </div>
            <select className="input w-auto px-3 py-1.5 text-sm bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700">
              <option value="all">Todas Plataformas</option>
              <option value="meta">Meta</option>
              <option value="google">Google</option>
              <option value="tiktok">TikTok</option>
            </select>
          </div>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            {funnelData.map((step, index) => (
              <div key={step.stage} className="flex flex-col items-center">
                <div className="relative">
                  <div className="w-24 h-24 rounded-full flex items-center justify-center text-white font-bold text-xl" style={{ background: `conic-gradient(${COLORS[index % COLORS.length]} ${step.rate * 3.6}deg, var(--bg-tertiary) 0deg)` }}>
                    <div className="w-20 h-20 rounded-full bg-white dark:bg-gray-900 flex items-center justify-center">
                      <span className="text-2xl font-bold text-gray-900 dark:text-white">{step.rate.toFixed(1)}%</span>
                    </div>
                  </div>
                </div>
                <p className="mt-2 font-medium text-gray-900 dark:text-white text-center">{step.stage}</p>
                <p className="text-sm text-gray-500">{step.value.toLocaleString('pt-BR')}</p>
                {index < funnelData.length - 1 && (
                  <div className="w-10 h-1 bg-gray-200 dark:bg-gray-700 mt-2 relative">
                    <div className="h-full absolute top-0 left-0 rounded" style={{ width: `${funnelData[index + 1]?.rate ?? 0}%`, background: `linear-gradient(90deg, ${COLORS[index % COLORS.length]}, ${COLORS[(index + 1) % COLORS.length]})` }} />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Funnel Bar Chart */}
          <div className="mt-8">
            <div className="chart-container" style={{ height: 250 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnelData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={v => v.toLocaleString('pt-BR')} />
                  <YAxis dataKey="stage" type="category" tick={{ fill: '#64748b', fontSize: 12 }} width={100} />
                  <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-lg)' }} formatter={(value: number) => [value.toLocaleString('pt-BR'), 'Volume']} />
                  <Bar dataKey="value" fill="#3b82f6" radius={[0, 4, 4, 0] as any} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* CPA vs ROAS Scatter */}
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <LineChartIcon className="w-5 h-5 text-orange-600 dark:text-orange-400" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">CPA vs ROAS por Campanha</h3>
            </div>
          </div>

          <div className="chart-container" style={{ height: 350 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="cpa" name="CPA (R$)" tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={v => `R$ ${v}`} />
                <YAxis dataKey="roas" name="ROAS" tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={v => `${v}x`} />
                <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-lg)' }} formatter={(value: number, name: string) => name === 'cpa' ? [`R$ ${value.toFixed(2)}`, 'CPA'] : [`${value.toFixed(2)}x`, 'ROAS']} />
                <Legend wrapperStyle={{ paddingTop: 10 }} />
                {platformComparison.map((platform, i) => (
                  <Scatter
                    key={platform.platform}
                    name={platform.platform}
                    data={[{ cpa: platform.cpa, roas: platform.roas, spend: platform.spend }]}
                    fill={platform.color}
                    shape="circle"
                  >
                    <Cell fill={platform.color} r={Math.max(8, Math.min(platform.spend / 1000, 20))} />
                  </Scatter>
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <p className="text-center text-xs text-gray-500 mt-2">Tamanho da bolha = Gasto | Ideal: CPA baixo + ROAS alto (canto superior esquerdo)</p>
        </div>
      </div>

      {/* Cohort Analysis */}
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Análise de Coorte - Retenção de Clientes</h3>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="font-semibold text-gray-900 dark:text-white">Mês</th>
                <th className="text-center font-semibold text-gray-900 dark:text-white">Novos Clientes</th>
                <th className="text-center font-semibold text-gray-900 dark:text-white">Mês 1</th>
                <th className="text-center font-semibold text-gray-900 dark:text-white">Mês 2</th>
                <th className="text-center font-semibold text-gray-900 dark:text-white">Mês 3</th>
                <th className="text-center font-semibold text-gray-900 dark:text-white">LTV Médio</th>
              </tr>
            </thead>
            <tbody>
              {cohortData.map((cohort, i) => (
                <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <td className="font-medium text-gray-900 dark:text-white">{cohort.month}</td>
                  <td className="text-center text-gray-900 dark:text-white">{cohort.newCustomers}</td>
                  <td className="text-center">
                    <span className="font-medium text-green-600 dark:text-green-400">{cohort.retainedMonth1}</span>
                    <span className="text-gray-500 ml-1">({((cohort.retainedMonth1 / cohort.newCustomers) * 100).toFixed(0)}%)</span>
                  </td>
                  <td className="text-center">
                    <span className="font-medium text-blue-600 dark:text-blue-400">{cohort.retainedMonth2}</span>
                    <span className="text-gray-500 ml-1">({((cohort.retainedMonth2 / cohort.newCustomers) * 100).toFixed(0)}%)</span>
                  </td>
                  <td className="text-center">
                    <span className="font-medium text-purple-600 dark:text-purple-400">{cohort.retainedMonth3}</span>
                    <span className="text-gray-500 ml-1">({((cohort.retainedMonth3 / cohort.newCustomers) * 100).toFixed(0)}%)</span>
                  </td>
                  <td className="text-center font-bold text-gray-900 dark:text-white">R$ ${cohort.ltv.toLocaleString('pt-BR')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Automation Performance */}
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-pink-600 dark:text-pink-400" />
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Performance das Automações Instagram</h3>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Automação</th>
                <th className="text-center">Gatilho</th>
                <th className="text-center">Disparos</th>
                <th className="text-center">Execuções</th>
                <th className="text-center">Taxa Sucesso</th>
                <th className="text-center">Leads</th>
                <th className="text-center">Vendas</th>
                <th className="text-center">Receita Est.</th>
                <th className="text-center">Última Exec.</th>
              </tr>
            </thead>
            <tbody>
              {[
                { name: 'Auto-resposta Reels - Produto X', trigger: 'Comentário Reels', triggers: 1247, executions: 1198, success: 96.1, leads: 156, sales: 34, revenue: 17000, last: '2 min atrás' },
                { name: 'Boas-vindas + Cupom 10%', trigger: 'Novo Seguidor', triggers: 342, executions: 338, success: 98.8, leads: 89, sales: 12, revenue: 4800, last: '15 min atrás' },
                { name: 'Live Black Friday', trigger: 'Comentário Live', triggers: 567, executions: 534, success: 94.2, leads: 67, sales: 23, revenue: 11500, last: '5 dias atrás' },
                { name: 'Autoatendimento FAQ', trigger: 'DM Recebida', triggers: 892, executions: 856, success: 96.0, leads: 45, sales: 8, revenue: 3200, last: '5 min atrás' },
                { name: 'Follow-to-Unlock Ebook', trigger: 'Comentário Post', triggers: 0, executions: 0, success: 0, leads: 0, sales: 0, revenue: 0, last: 'Nunca' },
              ].map((auto, i) => (
                <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <td className="font-medium text-gray-900 dark:text-white">{auto.name}</td>
                  <td className="text-center text-gray-500">{auto.trigger}</td>
                  <td className="text-center text-gray-900 dark:text-white">{auto.triggers.toLocaleString('pt-BR')}</td>
                  <td className="text-center text-blue-600 dark:text-blue-400 font-medium">{auto.executions.toLocaleString('pt-BR')}</td>
                  <td className="text-center">
                    <span className={`badge ${auto.success > 95 ? 'badge-success' : auto.success > 90 ? 'badge-warning' : 'badge-danger'}`}>
                      {auto.success.toFixed(1)}%
                    </span>
                  </td>
                  <td className="text-center font-medium text-green-600 dark:text-green-400">{auto.leads}</td>
                  <td className="text-center font-medium text-purple-600 dark:text-purple-400">{auto.sales}</td>
                  <td className="text-center font-medium text-gray-900 dark:text-white">R$ ${auto.revenue.toLocaleString('pt-BR')}</td>
                  <td className="text-center text-gray-500">{auto.last}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}