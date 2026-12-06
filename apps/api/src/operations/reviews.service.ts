import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WahaService } from './waha.service';

type SubmitReviewInput = {
  rating: number;
  comment?: string;
  contactId?: string;
  conversationId?: string;
  contactName?: string;
  contactPhone?: string;
  origin?: string;
};

/**
 * Fluxo compliant de feedback de estrelas:
 * coleta interna -> auditoria da empresa (aprovar/rejeitar) -> convite ao Google (link).
 * Não publica avaliações no Google: o Google não permite criação de reviews via API,
 * e filtrar/gating viola a política de avaliações.
 */
@Injectable()
export class ReviewsService {
  constructor(private prisma: PrismaService, private waha: WahaService) {}

  async submit(tenantId: string, input: SubmitReviewInput) {
    const rating = Number(input.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new BadRequestException('A nota deve ser um inteiro entre 1 e 5.');
    }
    return this.prisma.reviewAudit.create({
      data: {
        tenantId,
        rating,
        comment: input.comment ? String(input.comment).slice(0, 2000) : null,
        contactId: input.contactId || null,
        conversationId: input.conversationId || null,
        contactName: input.contactName || null,
        contactPhone: input.contactPhone || null,
        origin: input.origin || 'WHATSAPP',
      },
    });
  }

  async list(tenantId: string, filters?: { status?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(filters?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters?.limit) || 20));
    const where: Record<string, unknown> = { tenantId };
    if (filters?.status && filters.status !== 'all') where.status = filters.status;
    const [items, total] = await Promise.all([
      this.prisma.reviewAudit.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.reviewAudit.count({ where }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async approve(tenantId: string, id: string, reviewerId?: string) {
    await this.assertExists(tenantId, id);
    return this.prisma.reviewAudit.update({
      where: { id },
      data: { status: 'APPROVED', reviewerId: reviewerId || null, reviewedAt: new Date(), rejectionReason: null },
    });
  }

  async reject(tenantId: string, id: string, reviewerId?: string, reason?: string) {
    await this.assertExists(tenantId, id);
    return this.prisma.reviewAudit.update({
      where: { id },
      data: { status: 'REJECTED', reviewerId: reviewerId || null, reviewedAt: new Date(), rejectionReason: reason ? String(reason).slice(0, 500) : null },
    });
  }

  async inviteGoogle(tenantId: string, id: string) {
    const review = await this.assertExists(tenantId, id);
    const url = process.env.GOOGLE_REVIEW_URL;
    if (!url) throw new BadRequestException('Link de avaliação do Google não configurado (GOOGLE_REVIEW_URL).');
    const phone = String(review.contactPhone || '').replace(/\D/g, '');
    if (!phone) throw new BadRequestException('Contato sem telefone para enviar o convite.');
    const channel = await this.prisma.channelConnection.findFirst({
      where: { tenantId, provider: 'WAHA', isActive: true, status: 'CONNECTED' },
      orderBy: { createdAt: 'desc' },
    });
    if (!channel) throw new BadRequestException('Nenhum canal WhatsApp (WAHA) conectado e ativo.');
    const message = `Obrigado pela sua avaliação! Se quiser, deixe sua nota no Google (leva menos de 1 min): ${url}`;
    await this.waha.sendText(channel as never, `${phone}@c.us`, message);
    return this.prisma.reviewAudit.update({ where: { id }, data: { status: 'INVITED', googleInvitedAt: new Date() } });
  }

  private async assertExists(tenantId: string, id: string) {
    const found = await this.prisma.reviewAudit.findFirst({ where: { id, tenantId } });
    if (!found) throw new NotFoundException('Avaliação não encontrada.');
    return found;
  }
}