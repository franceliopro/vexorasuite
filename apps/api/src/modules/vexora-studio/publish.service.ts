import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/** Publica criativos reais via Zernio (endpoint configurável). */
@Injectable()
export class PublishService {
  constructor(private prisma: PrismaService) {}

  async publish(tenantId: string, creativeId: string, networks: string[]) {
    const creative = await this.prisma.creative.findFirst({ where: { id: creativeId, tenantId } });
    if (!creative) throw new NotFoundException('Criativo não encontrado.');
    const integ = await this.prisma.tenantTrafficIntegration.findUnique({ where: { tenantId } });
    const apiKey = integ?.zernioApiKey;
    if (!apiKey) throw new BadRequestException('Zernio não configurado para esta empresa.');
    const meta = (creative.metadata || {}) as Record<string, unknown>;
    const base = (process.env.ZERNIO_API_URL || 'https://zernio.com/api/v1').replace(/\/$/, '');
    const path = process.env.ZERNIO_PUBLISH_PATH || '/social/posts';
    const results: Array<Record<string, unknown>> = [];
    for (const net of networks) {
      try {
        const res = await fetch(`${base}${path}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ network: String(net).toLowerCase(), caption: meta.caption, mediaUrl: creative.storageUrl, tags: creative.tags }),
        });
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        results.push({ net, ok: res.ok, id: json?.id, error: res.ok ? undefined : json?.message });
      } catch (error) {
        results.push({ net, ok: false, error: (error as Error).message });
      }
    }
    await this.prisma.creative.update({
      where: { id: creativeId },
      data: { metadata: { ...meta, publishedAt: new Date().toISOString(), publishResults: results } as any },
    });
    return results;
  }
}