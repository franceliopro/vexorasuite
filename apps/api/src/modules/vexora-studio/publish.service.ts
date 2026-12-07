import { BadGatewayException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ZernioService } from '../../operations/zernio.service';

/**
 * Publica criativos reais usando a MESMA conexão Zernio da Véxora
 * (chave BYO da empresa em tenant.integrations ou a compartilhada do servidor),
 * em vez de uma tabela separada (TenantTrafficIntegration).
 */
@Injectable()
export class PublishService {
  constructor(private prisma: PrismaService, private zernio: ZernioService) {}

  async publish(tenantId: string, creativeId: string, networks: string[]) {
    const creative = await this.prisma.creative.findFirst({ where: { id: creativeId, tenantId } });
    if (!creative) throw new NotFoundException('Criativo não encontrado.');

    // Reusa a conexão Zernio já configurada na Véxora (lança 503 se não houver).
    await this.zernio.assertConfigured(tenantId);

    const meta = (creative.metadata || {}) as Record<string, unknown>;
    const path = process.env.ZERNIO_PUBLISH_PATH || '/social/posts';
    const results: Array<Record<string, unknown>> = [];
    for (const net of networks) {
      try {
        const json = await this.zernio.request<Record<string, unknown>>(
          path,
          {
            method: 'POST',
            body: { network: String(net).toLowerCase(), caption: meta.caption, mediaUrl: creative.storageUrl, tags: creative.tags },
          },
          tenantId,
        );
        results.push({ net, ok: true, id: json?.id });
      } catch (error) {
        const message =
          error instanceof BadGatewayException
            ? String((error.getResponse() as { message?: unknown })?.message || 'Falha na Zernio.')
            : error instanceof Error
              ? error.message
              : 'erro';
        results.push({ net, ok: false, error: message });
      }
    }

    await this.prisma.creative.update({
      where: { id: creativeId },
      data: { metadata: { ...meta, publishedAt: new Date().toISOString(), publishResults: results } as any },
    });
    return results;
  }
}