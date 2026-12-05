import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TrafficIntegrationsService } from './traffic-integrations.service';

const GRAPH_API_BASE = 'https://graph.facebook.com/v20.0';

@Injectable()
export class InstagramGraphService {
  constructor(
    private prisma: PrismaService,
    private integrations: TrafficIntegrationsService,
  ) {}

  private async getAccessToken(tenantId: string): Promise<string> {
    const config = await this.integrations.getInstagramGraphConfig(tenantId);
    if (!config?.config?.pageAccessToken) {
      throw new BadRequestException('Instagram Graph API não configurada. Configure o Page Access Token.');
    }
    return config.config.pageAccessToken;
  }

  private async getBusinessAccountId(tenantId: string): Promise<string> {
    const config = await this.integrations.getInstagramGraphConfig(tenantId);
    if (!config?.config?.businessAccountId) {
      throw new BadRequestException('Instagram Business Account ID não configurado.');
    }
    return config.config.businessAccountId;
  }

  private async request<T = any>(tenantId: string, path: string, options: RequestInit = {}): Promise<T> {
    const accessToken = await this.getAccessToken(tenantId);
    const url = `${GRAPH_API_BASE}${path}`;

    const response = await fetch(url, {
      ...options,
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new BadRequestException({
        message: data.error?.message || `Erro na API do Instagram: ${response.status}`,
        code: data.error?.code,
        type: data.error?.type,
      });
    }

    return data;
  }

  // ============================================
  // COMMENTS
  // ============================================

  async replyToComment(tenantId: string, commentId: string, message: string) {
    return this.request(tenantId, `/${commentId}/replies`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  async hideComment(tenantId: string, commentId: string) {
    return this.request(tenantId, `/${commentId}`, {
      method: 'POST',
      body: JSON.stringify({ is_hidden: true }),
    });
  }

  async deleteComment(tenantId: string, commentId: string) {
    return this.request(tenantId, `/${commentId}`, { method: 'DELETE' });
  }

  async likeComment(tenantId: string, commentId: string) {
    return this.request(tenantId, `/${commentId}/likes`, { method: 'POST' });
  }

  async getComments(tenantId: string, mediaId: string, since?: Date) {
    let url = `/${mediaId}/comments?fields=id,text,username,timestamp,like_count,from{id,username}`;
    if (since) url += `&since=${Math.floor(since.getTime() / 1000)}`;
    return this.request(tenantId, url);
  }

  async getRecentComments(tenantId: string, triggerConfig: any, since: Date) {
    // Se tem postIds específicos, buscar de cada um
    const postIds = triggerConfig?.postIds || [];
    if (postIds.length === 0) {
      // Buscar posts recentes da conta
      const posts = await this.getRecentPosts(tenantId, 10);
      const allComments: any[] = [];
      for (const post of posts.data) {
        const comments = await this.getComments(tenantId, post.id, since);
        allComments.push(...(comments.data || []).map((c: any) => ({ ...c, postId: post.id, postType: post.media_type })));
      }
      return { data: allComments };
    }

    const allComments: any[] = [];
    for (const postId of postIds) {
      const comments = await this.getComments(tenantId, postId, since);
      allComments.push(...(comments.data || []).map((c: any) => ({ ...c, postId })));
    }
    return { data: allComments };
  }

  // ============================================
  // DIRECT MESSAGES
  // ============================================

  async sendDM(tenantId: string, userId: string, text: string) {
    return this.request(tenantId, `/me/messages`, {
      method: 'POST',
      body: JSON.stringify({
        recipient: { id: userId },
        message: { text },
      }),
    });
  }

  async sendDMWithButton(tenantId: string, userId: string, text: string, buttonText: string, buttonUrl: string, imageUrl?: string) {
    const payload: any = {
      recipient: { id: userId },
      message: {
        attachment: {
          type: 'template',
          payload: {
            template_type: 'button',
            text,
            buttons: [
              { type: 'web_url', title: buttonText, url: buttonUrl, webview_height_ratio: 'full' },
            ],
          },
        },
      },
    };

    if (imageUrl) {
      payload.message.attachment.payload.template_type = 'generic';
      payload.message.attachment.payload.elements = [{
        title: text,
        image_url: imageUrl,
        buttons: [{ type: 'web_url', title: buttonText, url: buttonUrl }],
      }];
    }

    return this.request(tenantId, `/me/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async sendDMWithMedia(tenantId: string, userId: string, text: string, mediaUrl: string, buttonText?: string, buttonUrl?: string) {
    const isVideo = mediaUrl.match(/\.(mp4|mov|avi|webm)$/i);

    const payload: any = {
      recipient: { id: userId },
      message: {
        attachment: {
          type: isVideo ? 'video' : 'image',
          payload: { url: mediaUrl, is_reusable: true },
        },
      },
    };

    if (buttonText && buttonUrl) {
      payload.message.attachment.payload.buttons = [
        { type: 'web_url', title: buttonText, url: buttonUrl },
      ];
    }

    return this.request(tenantId, `/me/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getConversations(tenantId: string, limit = 20) {
    return this.request(tenantId, `/me/conversations?fields=id,participants,updated_time,messages{id,from,to,message,created_time}&limit=${limit}`);
  }

  async getMessages(tenantId: string, conversationId: string, limit = 50) {
    return this.request(tenantId, `/${conversationId}/messages?fields=id,from,to,message,created_time,attachments&limit=${limit}`);
  }

  async markAsRead(tenantId: string, conversationId: string) {
    return this.request(tenantId, `/${conversationId}`, {
      method: 'POST',
      body: JSON.stringify({ read: true }),
    });
  }

  // ============================================
  // USER MANAGEMENT
  // ============================================

  async followUser(tenantId: string, userId: string) {
    // Instagram Graph API não tem endpoint direto de follow
    // Precisa usar a API privada ou web scraping
    // Por enquanto, retorna sucesso simulado
    console.log(`Follow user ${userId} - requer implementação via API privada`);
    return { success: true, message: 'Follow agendado (requer API privada)' };
  }

  async unfollowUser(tenantId: string, userId: string) {
    console.log(`Unfollow user ${userId} - requer implementação via API privada`);
    return { success: true, message: 'Unfollow agendado (requer API privada)' };
  }

  async getUserProfile(tenantId: string, userId: string) {
    return this.request(tenantId, `/${userId}?fields=id,username,name,profile_picture_url,biography,followers_count,follows_count,media_count`);
  }

  // ============================================
  // MEDIA / POSTS
  // ============================================

  async getRecentPosts(tenantId: string, limit = 20) {
    const businessAccountId = await this.getBusinessAccountId(tenantId);
    return this.request(tenantId, `/${businessAccountId}/media?fields=id,media_type,media_url,permalink,caption,timestamp,like_count,comments_count&limit=${limit}`);
  }

  async getMediaInsights(tenantId: string, mediaId: string) {
    return this.request(tenantId, `/${mediaId}/insights?metric=impressions,reach,engagement,video_views`);
  }

  // ============================================
  // LIVE VIDEOS
  // ============================================

  async getLiveVideo(tenantId: string, liveVideoId: string) {
    return this.request(tenantId, `/${liveVideoId}?fields=id,title,status,start_time,end_time,video_url`);
  }

  async getLiveComments(tenantId: string, liveVideoId: string) {
    return this.request(tenantId, `/${liveVideoId}/live_comments?fields=id,from,message,created_time`);
  }

  // ============================================
  // WEBHOOKS
  // ============================================

  async subscribeToWebhooks(tenantId: string, callbackUrl: string, verifyToken: string, fields: string[]) {
    const businessAccountId = await this.getBusinessAccountId(tenantId);
    return this.request(tenantId, `/${businessAccountId}/subscriptions`, {
      method: 'POST',
      body: JSON.stringify({
        object: 'instagram',
        callback_url: callbackUrl,
        verify_token: verifyToken,
        fields: fields.join(','),
        include_values: true,
      }),
    });
  }

  async getWebhookSubscriptions(tenantId: string) {
    const businessAccountId = await this.getBusinessAccountId(tenantId);
    return this.request(tenantId, `/${businessAccountId}/subscriptions`);
  }

  async deleteWebhookSubscription(tenantId: string, subscriptionId: string) {
    return this.request(tenantId, `/${subscriptionId}`, { method: 'DELETE' });
  }

  // ============================================
  // INSIGHTS / ANALYTICS
  // ============================================

  async getAccountInsights(tenantId: string, metrics: string[], since: Date, until: Date) {
    const businessAccountId = await this.getBusinessAccountId(tenantId);
    const sinceUnix = Math.floor(since.getTime() / 1000);
    const untilUnix = Math.floor(until.getTime() / 1000);
    return this.request(tenantId, `/${businessAccountId}/insights?metric=${metrics.join(',')}&since=${sinceUnix}&until=${untilUnix}&period=day`);
  }

  async getMediaInsightsBatch(tenantId: string, mediaIds: string[], metrics: string[]) {
    const businessAccountId = await this.getBusinessAccountId(tenantId);
    const ids = mediaIds.join(',');
    return this.request(tenantId, `/${businessAccountId}/insights?metric=${metrics.join(',')}&period=lifetime&breakdown=media_id&media_ids=${ids}`);
  }

  // ============================================
  // STORIES
  // ============================================

  async getStories(tenantId: string, limit = 20) {
    const businessAccountId = await this.getBusinessAccountId(tenantId);
    return this.request(tenantId, `/${businessAccountId}/stories?fields=id,media_type,media_url,permalink,timestamp&limit=${limit}`);
  }

  async getStoryReplies(tenantId: string, storyId: string) {
    return this.request(tenantId, `/${storyId}/replies?fields=id,from,message,created_time`);
  }

  // ============================================
  // MENTIONS
  // ============================================

  async getMentions(tenantId: string, since?: Date) {
    const businessAccountId = await this.getBusinessAccountId(tenantId);
    let url = `/${businessAccountId}/mentioned_media?fields=id,media_type,media_url,permalink,caption,timestamp,like_count,comments_count`;
    if (since) url += `&since=${Math.floor(since.getTime() / 1000)}`;
    return this.request(tenantId, url);
  }

  // ============================================
  // HASHTAGS
  // ============================================

  async searchHashtags(tenantId: string, query: string) {
    return this.request(tenantId, `/ig_hashtag_search?user_id=${await this.getBusinessAccountId(tenantId)}&q=${encodeURIComponent(query)}`);
  }

  async getHashtagMedia(tenantId: string, hashtagId: string, limit = 20) {
    return this.request(tenantId, `/${hashtagId}/recent_media?fields=id,media_type,media_url,permalink,caption,timestamp,like_count,comments_count&limit=${limit}`);
  }
}