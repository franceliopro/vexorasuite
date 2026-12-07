// Contratos reais do Studio (ver apps/api/src/modules/vexora-studio e sites).
export const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';

export type Project = {
  id: string;
  title: string;
  objective: string;
  deliverable: string;
  channelFormat: string;
  destination: string;
  destinationDetails?: string | null;
  status: string;
  createdAt: string;
};

export type Creative = {
  id: number;
  caption: string;
  day: string;
  time: string;
  networks: string[];
  color: string;
  storageUrl?: string;
  remoteId?: string;
  publishState?: 'idle' | 'publishing' | 'published' | 'error';
  publishError?: string;
};

export type Network = { id: string; label: string; color: string };
export const NETWORKS: Network[] = [
  { id: 'instagram', label: 'Instagram', color: '#e4405f' },
  { id: 'facebook', label: 'Facebook', color: '#1877f2' },
  { id: 'tiktok', label: 'TikTok', color: '#111111' },
  { id: 'whatsapp', label: 'WhatsApp', color: '#25d366' },
  { id: 'linkedin', label: 'LinkedIn', color: '#0a66c2' },
  { id: 'youtube', label: 'YouTube', color: '#ff0000' },
];

export const THUMBS = ['#7c9cff', '#8d64ff', '#ff8791', '#e9bd60', '#64d9aa', '#06b6d4'];

function authToken() {
  return typeof window !== 'undefined' ? localStorage.getItem('vexora_token') : null;
}

/** Chamada à API com o prefixo /api. Lança Error com a mensagem real do servidor. */
export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const token = authToken();
  const res = await fetch(`${API_BASE}/api${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { message?: string } | null)?.message || `HTTP ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}

export async function listProjects(): Promise<Project[]> {
  return api<Project[]>('/studio/projects');
}

export async function createProjectFromPrompt(prompt: string): Promise<Project> {
  const text = prompt.trim();
  const deadline = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return api<Project>('/studio/projects', {
    method: 'POST',
    body: JSON.stringify({
      title: text.slice(0, 120),
      objective: text.slice(0, 2000),
      deliverable: 'Site + redes sociais',
      channelFormat: 'Instagram · Facebook · Site',
      destination: 'PUBLIC_SITE',
      destinationDetails: '',
      approvedSource: text.slice(0, 4000),
      approver: 'Responsável',
      deadline,
      conversation: [{ role: 'user', text: text.slice(0, 2000) }],
    }),
  });
}

export async function createLanding(projectId: string): Promise<{ site: { id: string; name: string }; editorPath: string }> {
  return api(`/studio/projects/${projectId}/stage`, {
    method: 'POST',
    body: JSON.stringify({ stage: 'landing' }),
  });
}

export async function createSitePreview(siteId: string): Promise<{ path: string }> {
  return api(`/sites/${siteId}/document/preview`, { method: 'POST' });
}

type RawCreative = {
  id: number;
  storageUrl?: string;
  metadata?: {
    theme?: string;
    niche?: string;
    caption?: string;
    day?: string;
    time?: string;
    networks?: string[];
  };
};

/** Autopost: gera 6 criativos com base em tema/nicho e retorna mapeados para o tipo Creative */
export async function autopostCreative({ theme, niche }: { theme: string; niche: string }): Promise<Creative[]> {
  const res = await api<{ creatives: RawCreative[] }>('/studio/autopost', {
    method: 'POST',
    body: JSON.stringify({ theme, niche }),
  });
  return res.creatives.map((c) => ({
    id: c.id,
    caption: c.metadata && c.metadata.caption ? c.metadata.caption : `${theme} — ${niche || 'novidade'} (versão ${c.id})`,
    day: c.metadata && c.metadata.day ? c.metadata.day : '',
    time: c.metadata && c.metadata.time ? c.metadata.time : '09:00',
    networks: c.metadata && c.metadata.networks ? c.metadata.networks : ['instagram', 'facebook'],
    color: THUMBS[(c.id - 1) % THUMBS.length] ?? '#7c9cff',
    storageUrl: c.storageUrl,
    remoteId: String(c.id),
    publishState: 'idle',
    publishError: undefined,
  }));
}

/** Publica criativo nas redes */
export async function publishCreative({ creativeId, networks }: { creativeId: string; networks: string[] }): Promise<void> {
  await api('/studio/publish', {
    method: 'POST',
    body: JSON.stringify({ creativeId, networks }),
  });
}