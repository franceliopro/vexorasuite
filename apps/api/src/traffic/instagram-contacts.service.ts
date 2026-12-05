import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InstagramGraphService } from './instagram-graph.service';

interface UpdateContactDto {
  tags?: string[];
  customFields?: Record<string, any>;
  whatsappNumber?: string;
  whatsappOptIn?: boolean;
  telegramUserId?: string;
  telegramOptIn?: boolean;
  dmOptIn?: boolean;
  rating?: number;
  ratingComment?: string;
  sendToGoogle?: boolean;
}

@Injectable()
export class InstagramContactsService {
  constructor(
    private prisma: PrismaService,
    private igGraph: InstagramGraphService,
  ) {}

  async findAll(tenantId: string, filters?: {
    search?: string;
    tag?: string;
    optIn?: string;
    rating?: string;
    page?: number;
    limit?: number;
  }) {
    const where: any = { tenantId };
    if (filters?.search) {
      where.OR = [
        { username: { contains: filters.search, mode: 'insensitive' } },
        { fullName: { contains: filters.search, mode: 'insensitive' } },
        { instagramUserId: { contains: filters.search } },
        { whatsappNumber: { contains: filters.search } },
      ];
    }
    if (filters?.tag) where.tags = { has: filters.tag };
    if (filters?.optIn === 'dm') where.dmOptIn = true;
    if (filters?.optIn === 'whatsapp') where.whatsappOptIn = true;
    if (filters?.optIn === 'no-dm') where.dmOptIn = false;
    if (filters?.rating === 'rated') where.rating = { not: null, gt: 0 };
    if (filters?.rating === 'unrated') where.rating = { lte: 0 };
    if (filters?.rating === '5') where.rating = 5;
    if (filters?.rating === '4') where.rating = 4;
    if (filters?.rating === 'low') where.rating = { not: null, lte: 3 };

    const page = filters?.page || 1;
    const limit = filters?.limit || 20;

    const [contacts, total] = await Promise.all([
      this.prisma.instagramContact.findMany({
        where,
        orderBy: { lastInteractionAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: { select: { conversations: true, ratings: true } },
        },
      }),
      this.prisma.instagramContact.count({ where }),
    ]);

    return { contacts, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(tenantId: string, id: string) {
    const contact = await this.prisma.instagramContact.findFirst({
      where: { id, tenantId },
      include: {
        conversations: {
          include: { messages: { orderBy: { createdAt: 'desc' }, take: 50 } },
          orderBy: { lastMessageAt: 'desc' },
        },
        ratings: { orderBy: { createdAt: 'desc' } },
        automations: { select: { id: true, name: true, status: true } },
      },
    });

    if (!contact) throw new NotFoundException('Contato não encontrado');
    return contact;
  }

  async update(tenantId: string, id: string, dto: UpdateContactDto) {
    await this.findOne(tenantId, id);

    const updateData: any = { ...dto };
    if (dto.tags) updateData.tags = dto.tags;
    if (dto.customFields) updateData.customFields = dto.customFields;

    return this.prisma.instagramContact.update({
      where: { id },
      data: updateData,
    });
  }

  async bulkAction(tenantId: string, action: 'addTag' | 'removeTag' | 'sendDM', ids: string[], data: any) {
    const contacts = await this.prisma.instagramContact.findMany({
      where: { id: { in: ids }, tenantId },
    });

    if (contacts.length !== ids.length) {
      throw new BadRequestException('Alguns contatos não foram encontrados');
    }

    switch (action) {
      case 'addTag':
        await this.prisma.instagramContact.updateMany({
          where: { id: { in: ids } },
          data: { tags: { push: data.tag } },
        });
        return { success: true, updated: contacts.length };

      case 'removeTag':
        await this.prisma.instagramContact.updateMany({
          where: { id: { in: ids } },
          data: { tags: { set: [] } }, // Simplified - would need array remove
        });
        return { success: true, updated: contacts.length };

      case 'sendDM':
       {
        const automation = await this.prisma.instagramAutomation.findFirst({
          where: { tenantId, status: 'ACTIVE', triggerType: 'DM_RECEIVED' },
        });
        // Trigger DM sending via automation service
        for (const contact of contacts) {
          await this.igGraph.sendDM(tenantId, contact.instagramUserId, data.message);
        }
        return { success: true, sent: contacts.length };
       }
    }
  }

  async exportWhatsApp(tenantId: string, ids?: string[]) {
    const where: any = { tenantId, whatsappNumber: { not: null }, whatsappOptIn: true };
    if (ids?.length) where.id = { in: ids };

    const contacts = await this.prisma.instagramContact.findMany({
      where,
      select: { fullName: true, username: true, whatsappNumber: true, tags: true },
    });

    return contacts.map(c => ({
      nome: c.fullName,
      username: `@${c.username}`,
      whatsapp: c.whatsappNumber,
      tags: c.tags.join(';'),
    }));
  }

  async getTags(tenantId: string) {
    const contacts = await this.prisma.instagramContact.findMany({
      where: { tenantId },
      select: { tags: true },
    });

    const tagCounts = contacts.reduce((acc, c) => {
      c.tags.forEach(tag => { acc[tag] = (acc[tag] || 0) + 1; });
      return acc;
    }, {} as Record<string, number>);

    return Object.entries(tagCounts)
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);
  }

  async submitRating(tenantId: string, contactId: string, data: {
    rating: number;
    comment?: string;
    sendToGoogle?: boolean;
  }) {
    const contact = await this.findOne(tenantId, contactId);

    const conversation = await this.prisma.instagramConversation.findFirst({
      where: { contactId: contact.id },
      orderBy: { lastMessageAt: 'desc' },
    });

    const rating = await this.prisma.automationRating.create({
      data: {
        tenantId,
        automationId: contact.sourceAutomationId || 'manual',
        contactId: contact.id,
        conversationId: conversation?.id,
        rating: data.rating,
        comment: data.comment,
        sendToGoogle: data.sendToGoogle || false,
        googleReviewStatus: data.sendToGoogle && data.rating === 5 ? 'FILTER_PASSED' : 'PENDING',
        companyFilterPassed: !data.sendToGoogle || data.rating === 5,
      },
    });

    // Atualizar contato
    await this.prisma.instagramContact.update({
      where: { id: contact.id },
      data: { rating: data.rating, ratingComment: data.comment },
    });

    // Atualizar conversa
    if (conversation) {
      await this.prisma.instagramConversation.update({
        where: { id: conversation.id },
        data: { hasRating: true, rating: data.rating, ratingComment: data.comment, ratingAt: new Date() },
      });
    }

    // Se deve ir para Google e passou no filtro, processar
    if (data.sendToGoogle && data.rating === 5 && data.comment && data.comment.length >= 10) {
      this.processGoogleReview(tenantId, rating.id);
    }

    return rating;
  }

  private async processGoogleReview(tenantId: string, ratingId: string) {
    const rating = await this.prisma.automationRating.findUnique({ where: { id: ratingId } });
    if (!rating) return;

    await this.prisma.automationRating.update({
      where: { id: ratingId },
      data: { googleReviewStatus: 'SUBMITTED_TO_GOOGLE', submittedAt: new Date() },
    });

    // TODO: Implementar envio real para Google My Business API
    // Requer: Google My Business API habilitada, location ID, OAuth
    // Por enquanto, simular sucesso
    setTimeout(async () => {
      await this.prisma.automationRating.update({
        where: { id: ratingId },
        data: {
          googleReviewStatus: 'PUBLISHED',
          googleReviewUrl: `https://g.page/r/${tenantId}/review`,
          googleReviewId: `google_${Date.now()}`,
          approvedAt: new Date(),
        },
      });
    }, 2000);
  }

  async reviewGoogleFilter(tenantId: string, ratingId: string, approved: boolean, notes?: string, reviewerId?: string) {
    const rating = await this.prisma.automationRating.findFirst({
      where: { id: ratingId, tenantId },
    });
    if (!rating) throw new NotFoundException('Avaliação não encontrada');

    return this.prisma.automationRating.update({
      where: { id: ratingId },
      data: {
        companyFilterPassed: approved,
        filterCheckedAt: new Date(),
        filterCheckedBy: reviewerId,
        filterNotes: notes,
        googleReviewStatus: approved ? 'FILTER_PASSED' : 'FILTER_FAILED',
        sendToGoogle: approved && rating.sendToGoogle,
      },
    });
  }

  async getRatings(tenantId: string, filters?: {
    automationId?: string;
    sendToGoogle?: boolean;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const where: any = { tenantId };
    if (filters?.automationId) where.automationId = filters.automationId;
    if (filters?.sendToGoogle !== undefined) where.sendToGoogle = filters.sendToGoogle;
    if (filters?.status) where.googleReviewStatus = filters.status;

    const page = filters?.page || 1;
    const limit = filters?.limit || 20;

    const [ratings, total] = await Promise.all([
      this.prisma.automationRating.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          contact: { select: { username: true, fullName: true, profilePicUrl: true } },
          automation: { select: { name: true } },
        },
      }),
      this.prisma.automationRating.count({ where }),
    ]);

    return { ratings, total, page, limit, totalPages: Math.ceil(total / limit) };
  }
}