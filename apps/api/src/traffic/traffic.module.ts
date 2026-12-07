import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TrafficCampaignsController } from './traffic-campaigns.controller';
import { TrafficCampaignsService } from './traffic-campaigns.service';
import { TrafficInsightsController } from './traffic-insights.controller';
import { TrafficInsightsService } from './traffic-insights.service';
import { TrafficIntegrationsController } from './traffic-integrations.controller';
import { TrafficIntegrationsService } from './traffic-integrations.service';
import { InstagramAutomationController } from './instagram-automation.controller';
import { InstagramAutomationService } from './instagram-automation.service';
import { InstagramContactsController } from './instagram-contacts.controller';
import { InstagramContactsService } from './instagram-contacts.service';
import { InstagramGraphService } from './instagram-graph.service';
import { TrafficWebhookController } from './traffic-webhook.controller';
import { CreativesController } from './creatives.controller';
import { CreativesService } from './creatives.service';
import { PrismaModule } from '../prisma/prisma.module';
import { OperationsModule } from '../operations/operations.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, OperationsModule, AuthModule, JwtModule.register({})],
  controllers: [
    TrafficCampaignsController,
    TrafficInsightsController,
    TrafficIntegrationsController,
    InstagramAutomationController,
    InstagramContactsController,
    TrafficWebhookController,
    CreativesController,
  ],
  providers: [
    TrafficCampaignsService,
    TrafficInsightsService,
    TrafficIntegrationsService,
    InstagramAutomationService,
    InstagramContactsService,
    InstagramGraphService,
    CreativesService,
  ],
  exports: [
    TrafficCampaignsService,
    TrafficInsightsService,
    TrafficIntegrationsService,
    InstagramAutomationService,
    InstagramContactsService,
    InstagramGraphService,
    CreativesService,
  ],
})
export class TrafficModule {}