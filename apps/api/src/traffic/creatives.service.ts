import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Acervo de criativos compartilhado entre Studio (cria) e Traffic (usa). */
@Injectable()
export class CreativesService {
  constructor(private prisma: PrismaService) {}

  create(tenantId: string, input: Record<string, unknown>) {
    const storageUrl = typeof input.storageUrl === 'string' ? input.storageUrl : '';
    if (!storageUrl) {
      throw new Error('storageUrl é obrigatório');
    }
    return this.prisma.creative.create({
      data: {
        tenantId,
        type: typeof input.type === 'string' ? input.type : 'IMAGE',
        format: typeof input.format === 'string' ? input.format : null,
        storageUrl,
        thumbnailUrl: typeof input.thumbnailUrl === 'string' ? input.thumbnailUrl : null,
        tags: Array.isArray(input.tags) ? (input.tags as string[]) : [],
        source: typeof input.source === 'string' ? input.source : 'studio',
        metadata: (input.metadata as never) ?? undefined,
      },
    });
  }

  list(tenantId: string, type?: string) {
    return this.prisma.creative.findMany({
      where: { tenantId, ...(type ? { type } : {}) },
      orderBy: { createdAt: 'desc' },
    });
  }

  async remove(tenantId: string, id: string) {
    const found = await this.prisma.creative.findFirst({ where: { id, tenantId }, select: { id: true } });
    if (!found) throw new Error('Criativo não encontrado');
    await this.prisma.creative.delete({ where: { id } });
    return { success: true };
  }
}