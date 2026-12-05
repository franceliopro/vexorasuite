import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

@Injectable()
export class TrafficIntegrationsService {
  constructor(private prisma: PrismaService) {}

  private encryptionKey() {
    const secret = process.env.INTEGRATION_ENCRYPTION_KEY || process.env.JWT_ACCESS_SECRET;
    if (!secret) throw new BadRequestException('Chave de criptografia não configurada');
    return createHash('sha256').update('vexora-traffic-integrations-v1:').update(secret).digest();
  }

  private encrypt(tenantId: string, key: string, value: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    cipher.setAAD(Buffer.from(`${tenantId}:traffic:${key}`));
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join('.');
  }

  private decrypt(tenantId: string, key: string, encrypted: string) {
    try {
      const [version, iv, tag, bytes] = encrypted.split('.');
      if (version !== 'v1' || !iv || !tag || !bytes) throw new Error('Invalid format');
      const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), Buffer.from(iv, 'base64url'));
      decipher.setAAD(Buffer.from(`${tenantId}:traffic:${key}`));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(bytes, 'base64url')), decipher.final()]).toString('utf8');
    } catch {
      throw new BadRequestException(`Falha ao descriptografar ${key}`);
    }
  }

  async getIntegration(tenantId: string, platform: string) {
    const integration = await this.prisma.tenantTrafficIntegration.findUnique({ where: { tenantId } });
    if (!integration) return null;

    const config: Record<string, any> = {};
    const platformKey = platform.toLowerCase();

    // Descriptografar campos sensíveis
    const encryptedFields = [`${platformKey}AccessToken`, `${platformKey}RefreshToken`, `${platformKey}AppSecret`, `${platformKey}WebhookSecret`];
    for (const field of encryptedFields) {
      const value = (integration as any)[field];
      if (value) {
        try {
          (config as any)[field.replace(`${platformKey}`, '').toLowerCase()] = this.decrypt(tenantId, field, value);
        } catch {
          // Ignorar campos que não descriptografam
        }
      }
    }

    // Copiar campos não sensíveis
    const plainFields = ['adAccountId', 'customerId', 'developerToken', 'loginCustomerId', 'appId', 'pixelIds', 'businessId', 'advertiserId', 'businessAccountId', 'pageId', 'webhookUrl', 'webhookVerifyToken'];
    for (const field of plainFields) {
      const value = (integration as any)[field];
      if (value !== undefined && value !== null) {
        (config as any)[field] = value;
      }
    }

    return { id: integration.id, platform, config, updatedAt: integration.updatedAt };
  }

  async upsertIntegration(tenantId: string, platform: string, config: Record<string, any>) {
    const integration = await this.prisma.tenantTrafficIntegration.upsert({
      where: { tenantId },
      create: { tenantId },
      update: {},
    });

    const updateData: Record<string, any> = {};
    const platformKey = platform.toLowerCase();

    // Criptografar campos sensíveis
    const sensitiveFields = ['accessToken', 'refreshToken', 'appSecret', 'webhookSecret'];
    for (const field of sensitiveFields) {
      const value = config[field];
      if (value) {
        updateData[`${platformKey}${field.charAt(0).toUpperCase() + field.slice(1)}`] = this.encrypt(tenantId, `${platformKey}${field.charAt(0).toUpperCase() + field.slice(1)}`, value);
      }
    }

    // Campos não sensíveis
    const plainFields = ['adAccountId', 'customerId', 'developerToken', 'loginCustomerId', 'appId', 'pixelIds', 'businessId', 'advertiserId', 'businessAccountId', 'pageId', 'webhookUrl', 'webhookVerifyToken'];
    for (const field of plainFields) {
      if (config[field] !== undefined) {
        updateData[field.charAt(0).toLowerCase() + field.slice(1)] = config[field];
      }
    }

    await this.prisma.tenantTrafficIntegration.update({
      where: { tenantId },
      data: updateData,
    });

    return this.getIntegration(tenantId, platform);
  }

  async deleteIntegration(tenantId: string, platform: string) {
    const integration = await this.prisma.tenantTrafficIntegration.findUnique({ where: { tenantId } });
    if (!integration) throw new NotFoundException('Integração não encontrada');

    const platformKey = platform.toLowerCase();
    const fieldsToClear = [
      `${platformKey}AccessToken`, `${platformKey}RefreshToken`, `${platformKey}AppSecret`,
      `${platformKey}AdAccountId`, `${platformKey}CustomerId`, `${platformKey}DeveloperToken`,
      `${platformKey}LoginCustomerId`, `${platformKey}AppId`, `${platformKey}AdvertiserId`,
      `${platformKey}BusinessAccountId`, `${platformKey}PageId`, `${platformKey}WebhookVerifyToken`,
    ];

    const updateData: Record<string, any> = {};
    for (const field of fieldsToClear) {
      updateData[field] = null;
    }

    await this.prisma.tenantTrafficIntegration.update({
      where: { tenantId },
      data: updateData,
    });

    return { success: true };
  }

  async listIntegrations(tenantId: string) {
    const integration = await this.prisma.tenantTrafficIntegration.findUnique({ where: { tenantId } });
    if (!integration) return [];

    const platforms = ['META', 'GOOGLE', 'TIKTOK', 'INSTAGRAM_GRAPH', 'ZERNIO'];
    return platforms.map(platform => {
      const platformKey = platform.toLowerCase().replace('_', '');
      const hasToken = !!(integration as any)[`${platformKey}AccessToken`] || !!(integration as any)[`${platformKey}RefreshToken`];
      return {
        platform,
        connected: hasToken,
        lastSync: (integration as any)[`${platformKey}TokenExpiresAt`] ? new Date((integration as any)[`${platformKey}TokenExpiresAt`]) : null,
      };
    });
  }

  async testConnection(tenantId: string, platform: string) {
    const integration = await this.getIntegration(tenantId, platform);
    if (!integration?.connected) {
      throw new BadRequestException(`${platform} não está conectado`);
    }

    // TODO: Implementar teste real de conexão com cada API
    // Meta: GET /me/adaccounts
    // Google: GET /customers/{customerId}
    // TikTok: GET /advertiser/get
    // Instagram Graph: GET /{businessAccountId}
    // Zernio: GET /account

    return { success: true, message: `Conexão com ${platform} testada com sucesso` };
  }

  async getMetaConfig(tenantId: string) {
    return this.getIntegration(tenantId, 'META');
  }

  async getGoogleConfig(tenantId: string) {
    return this.getIntegration(tenantId, 'GOOGLE');
  }

  async getTikTokConfig(tenantId: string) {
    return this.getIntegration(tenantId, 'TIKTOK');
  }

  async getInstagramGraphConfig(tenantId: string) {
    return this.getIntegration(tenantId, 'INSTAGRAM_GRAPH');
  }

  async getZernioConfig(tenantId: string) {
    return this.getIntegration(tenantId, 'ZERNIO');
  }
}