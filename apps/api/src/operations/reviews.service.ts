import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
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

  // ---------- Página pública (token assinado) ----------

  private tokenSecret() {
    const secret = process.env.REVIEW_TOKEN_SECRET || process.env.JWT_ACCESS_SECRET;
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new BadRequestException('Segredo de token não configurado.');
    }
    return secret;
  }

  private sign(data: string) {
    return createHmac('sha256', this.tokenSecret()).update(data).digest('base64url');
  }

  createInviteToken(tenantId: string, conversationId: string, contactId?: string) {
    const payload = Buffer.from(
      JSON.stringify({ tenantId, conversationId, contactId: contactId || null, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 }),
    ).toString('base64url');
    return `${payload}.${this.sign(payload)}`;
  }

  private verifyToken(token: string): { tenantId: string; conversationId: string; contactId?: string } {
    const [payload, sig] = String(token || '').split('.');
    if (!payload || !sig) throw new BadRequestException('Token inválido.');
    const expected = this.sign(payload);
    if (sig.length !== expected.length || sig !== expected) throw new BadRequestException('Token inválido.');
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      throw new BadRequestException('Token inválido.');
    }
    if (!data?.tenantId || !data?.conversationId) throw new BadRequestException('Token inválido.');
    if (typeof data.exp === 'number' && Date.now() > data.exp) throw new BadRequestException('Token expirado.');
    return data as never;
  }

  async submitPublic(token: string, input: { rating: number; comment?: string }) {
    const data = this.verifyToken(token);
    return this.submit(data.tenantId, {
      rating: input.rating,
      comment: input.comment,
      contactId: data.contactId || undefined,
      conversationId: data.conversationId,
      origin: 'PUBLIC_PAGE',
    });
  }

  // ---------- Gatilho automático ao encerrar conversa ----------

  async triggerAfterConversation(tenantId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
      select: {
        id: true,
        contactId: true,
        contact: { select: { name: true, externalId: true } },
        channelConnection: { select: { id: true, provider: true, isActive: true, status: true, name: true, sessionName: true, settings: true } },
      },
    });
    if (!conversation) return { sent: false, reason: 'not_found' };

    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { integrations: true } });
    const settings = (tenant?.integrations || {}) as Record<string, unknown>;
    if (settings.reviewAutomationEnabled === false) return { sent: false, reason: 'disabled' };

    const channel = conversation.channelConnection;
    if (!channel || channel.provider !== 'WAHA' || !channel.isActive || channel.status !== 'CONNECTED') {
      return { sent: false, reason: 'no_whatsapp' };
    }
    const phone = String(conversation.contact?.externalId || '').replace(/\D/g, '');
    if (!phone) return { sent: false, reason: 'no_phone' };

    const base = (process.env.WEB_PUBLIC_URL || process.env.PUBLIC_APP_URL || 'https://app.vexorasuite.com.br').replace(/\/$/, '');
    const token = this.createInviteToken(tenantId, conversationId, conversation.contactId || undefined);
    const link = `${base}/avaliar/${token}`;
    const message = `Obrigado por falar com a gente! Como foi seu atendimento? Dê uma nota de 1 a 5 (rápido): ${link}`;
    await this.waha.sendText(channel as never, `${phone}@c.us`, message);
    return { sent: true };
  }

  private async assertExists(tenantId: string, id: string) {
    const found = await this.prisma.reviewAudit.findFirst({ where: { id, tenantId } });
    if (!found) throw new NotFoundException('Avaliação não encontrada.');
    return found;
  }
}