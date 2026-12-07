// API Client for Traffic Manager
// Communicates with the NestJS API backend

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'https://api.vexorasuite.com.br';

class ApiError extends Error {
  constructor(public status: number, public data: any) {
    super(data?.message || 'API Error');
    this.name = 'ApiError';
  }
}

async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  // Get auth token from localStorage or cookies
  const token = typeof window !== 'undefined' ? localStorage.getItem('vexora_token') : null;
  if (token) {
    (headers as any).Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError(response.status, data);
  }

  return data;
}

export const trafficApi = {
  // Campaigns
  campaigns: {
    list: (params?: {
      platform?: string;
      status?: string;
      search?: string;
      page?: number;
      limit?: number;
    }) => {
      const searchParams = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined) searchParams.append(key, String(value));
        });
      }
      return request(`/api/traffic/campaigns?${searchParams.toString()}`);
    },

    get: (id: string) => request(`/api/traffic/campaigns/${id}`),

    create: (data: any) => request('/api/traffic/campaigns', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

    update: (id: string, data: any) => request(`/api/traffic/campaigns/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

    toggleStatus: (id: string, status: 'ACTIVE' | 'PAUSED') => request(`/api/traffic/campaigns/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),

    sync: (id: string) => request(`/api/traffic/campaigns/${id}/sync`, {
      method: 'POST',
    }),

    delete: (id: string) => request(`/api/traffic/campaigns/${id}`, {
      method: 'DELETE',
    }),

    dashboard: (params?: { startDate?: string; endDate?: string }) => {
      const searchParams = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value) searchParams.append(key, String(value));
        });
      }
      return request(`/api/traffic/campaigns/dashboard?${searchParams.toString()}`);
    },
  },

  // Creatives (acervo compartilhado Studio <-> Traffic)
  creatives: {
    list: (type?: string) => request(`/api/creatives${type ? `?type=${type}` : ''}`),
  },

  // Insights/Analytics
  insights: {
    timeseries: (params: {
      startDate: string;
      endDate: string;
      platform?: string;
      metric?: string;
      granularity?: 'day' | 'week' | 'month';
    }) => {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value) searchParams.append(key, value);
      });
      return request(`/api/traffic/insights/timeseries?${searchParams.toString()}`);
    },

    platformComparison: (startDate: string, endDate: string) => request(
      `/api/traffic/insights/platform-comparison?startDate=${startDate}&endDate=${endDate}`
    ),

    funnel: (startDate: string, endDate: string, platform?: string) => request(
      `/api/traffic/insights/funnel?startDate=${startDate}&endDate=${endDate}${platform ? `&platform=${platform}` : ''}`
    ),

    cohort: (months = 12) => request(`/api/traffic/insights/cohort?months=${months}`),

    attribution: (model: string, startDate: string, endDate: string) => request(
      `/api/traffic/insights/attribution?model=${model}&startDate=${startDate}&endDate=${endDate}`
    ),

    automations: (startDate: string, endDate: string) => request(
      `/api/traffic/insights/automations?startDate=${startDate}&endDate=${endDate}`
    ),
  },

  // Integrations
  integrations: {
    list: () => request('/api/traffic/integrations'),

    get: (platform: string) => request(`/api/traffic/integrations/${platform}`),

    upsert: (platform: string, config: any) => request(`/api/traffic/integrations/${platform}`, {
      method: 'PUT',
      body: JSON.stringify(config),
    }),

    test: (platform: string) => request(`/api/traffic/integrations/${platform}/test`, {
      method: 'POST',
    }),

    delete: (platform: string) => request(`/api/traffic/integrations/${platform}`, {
      method: 'DELETE',
    }),

    // Convenience methods
    setMeta: (config: any) => request('/api/traffic/integrations/meta', {
      method: 'POST',
      body: JSON.stringify(config),
    }),

    setGoogle: (config: any) => request('/api/traffic/integrations/google', {
      method: 'POST',
      body: JSON.stringify(config),
    }),

    setTikTok: (config: any) => request('/api/traffic/integrations/tiktok', {
      method: 'POST',
      body: JSON.stringify(config),
    }),

    setInstagramGraph: (config: any) => request('/api/traffic/integrations/instagram-graph', {
      method: 'POST',
      body: JSON.stringify(config),
    }),

    setZernio: (config: any) => request('/api/traffic/integrations/zernio', {
      method: 'POST',
      body: JSON.stringify(config),
    }),
  },

  // Instagram Automations
  automations: {
    list: (params?: { status?: string; campaignId?: string }) => {
      const searchParams = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value) searchParams.append(key, String(value));
        });
      }
      return request(`/api/instagram/automations?${searchParams.toString()}`);
    },

    get: (id: string) => request(`/api/instagram/automations/${id}`),

    create: (data: any) => request('/api/instagram/automations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

    update: (id: string, data: any) => request(`/api/instagram/automations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

    toggleStatus: (id: string, status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED') => request(`/api/instagram/automations/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),

    duplicate: (id: string) => request(`/api/instagram/automations/${id}/duplicate`, {
      method: 'POST',
    }),

    delete: (id: string) => request(`/api/instagram/automations/${id}`, {
      method: 'DELETE',
    }),

    stats: (automationId?: string) => {
      const searchParams = new URLSearchParams();
      if (automationId) searchParams.append('automationId', automationId);
      return request(`/api/instagram/automations/stats?${searchParams.toString()}`);
    },
  },

  // Contacts/Leads
  contacts: {
    list: (params?: {
      search?: string;
      tag?: string;
      optIn?: string;
      rating?: string;
      page?: number;
      limit?: number;
    }) => {
      const searchParams = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value) searchParams.append(key, String(value));
        });
      }
      return request(`/api/instagram/contacts?${searchParams.toString()}`);
    },

    get: (id: string) => request(`/api/instagram/contacts/${id}`),

    update: (id: string, data: any) => request(`/api/instagram/contacts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

    bulkAction: (action: 'addTag' | 'removeTag' | 'sendDM', ids: string[], data: any) => request('/api/instagram/contacts/bulk', {
      method: 'POST',
      body: JSON.stringify({ action, ids, data }),
    }),

    exportWhatsApp: (ids?: string[]) => request('/api/instagram/contacts/export/whatsapp', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

    submitRating: (id: string, data: { rating: number; comment?: string; sendToGoogle?: boolean }) => request(
      `/api/instagram/contacts/${id}/rating`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),
  },

  // Aparência por empresa (identidade visual, tema e sidebar).
  brand: {
    get: () => request('/api/contacts/brand-settings'),
    update: (data: any) => request('/api/contacts/brand-settings', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  },
};

export { ApiError };
export default trafficApi;