import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Autopost real: tema -> referências do Instagram -> 6 artes persistidas. */
@Injectable()
export class AutopostService {
  constructor(private prisma: PrismaService) {}

  async generate(tenantId: string, theme: string, niche: string) {
    // 1) Referências reais do Instagram (se a conta estiver conectada via Zernio/Meta).
    let refs: { url: string; caption?: string }[] = [];
    const integ = await this.prisma.tenantTrafficIntegration.findUnique({ where: { tenantId } });
    if (integ?.instagramPageAccessToken && integ.instagramBusinessAccountId) {
      try {
        const url = `https://graph.facebook.com/v20.0/${integ.instagramBusinessAccountId}/media?fields=id,caption,media_url,media_type&limit=10`;
        const res = await fetch(url, { headers: { Authorization: `Bearer ${integ.instagramPageAccessToken}` } });
        const json = (await res.json().catch(() => ({}))) as { data?: Array<{ media_url?: string; caption?: string }> };
        refs = (json.data || []).filter((p) => p.media_url).map((p) => ({ url: p.media_url as string, caption: p.caption }));
      } catch {
        /* sem referências */
      }
    }

    // 2) Gera 6 artes (legenda determinística + imagem das referências).
    const base = new Date();
    const rows = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return {
        tenantId,
        type: 'IMAGE',
        format: 'FEED',
        storageUrl: refs[i % Math.max(1, refs.length)]?.url || '',
        tags: [niche || 'geral', 'autopost'],
        source: 'autopost',
        metadata: {
          theme,
          niche,
          caption: `${theme} — ${niche || 'novidade'} (versão ${i + 1})`,
          day: ymd(d),
          time: i % 2 === 0 ? '09:00' : '18:00',
          networks: ['instagram', 'facebook'],
        },
      };
    });

    await this.prisma.creative.createMany({ data: rows });
    return this.prisma.creative.findMany({
      where: { tenantId, source: 'autopost' },
      orderBy: { createdAt: 'desc' },
      take: 6,
    });
  }
}