import { ProviderConnectionsController } from "./provider-connections.controller";
import { MarketingController } from "./marketing.controller";
import { DriveManagerController } from "./drive-manager.controller";
import { CatalogImageController } from "./catalog-image.controller";
import { DriveManagerService } from "./drive-manager.service";
import { MarketingLibraryService } from "./marketing-library.service";
import { VoiceService } from "./voice.service";
import { VoiceController } from "./voice.controller";
import { CreativeReferencesService } from "./creative-references.service";
import { CreativeReferencesController } from "./creative-references.controller";
import { GoogleAccessService } from "../operations/google-access.service";
import { ZernioService } from "../operations/zernio.service";
import { AssistantAutomationService } from "./assistant-automation.service";
import { AssistantAutomationController } from "./assistant-automation.controller";
import { ReportsController } from "../operations/reports.controller";
import { FinanceController } from "../operations/finance.controller";
import { PaymentRecordsService } from "../operations/payment-records.service";
import { AsaasService } from "../operations/asaas.service";
import { FinanceProvidersService } from "../operations/finance-providers.service";
import { InfinitePayService } from "../operations/infinitepay.service";
import { InfinitePayFinanceService } from "../operations/infinite-pay-finance.service";
import { StripeService } from "../operations/stripe.service";
import { ReportExportService } from "./report-export.service";
import { ReportExportController } from "./report-export.controller";
import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PrismaModule } from "../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { AiService } from "./ai.service";
import { AuthorizedContactsController } from "./authorized-contacts.controller";
import { AssistantController } from "./assistant.controller";
import { ChatbotDraftController } from "./chatbot-draft.controller";
import { ChatbotAsaasPreviewController } from "./chatbot-asaas-preview.controller";
import { ChatbotTriggerPreviewController } from "./chatbot-trigger-preview.controller";
import { DesignApprovalsController } from "./design-approvals.controller";
import { PublicDesignApprovalsController } from "./public-design-approvals.controller";
import { GoogleCalendarController } from "../operations/google-calendar.controller";
import { WahaService } from "../operations/waha.service";
import { AiActionProposalsController } from "./ai-action-proposals.controller";
import { AiActionProposalsService } from "./ai-action-proposals.service";

@Module({ imports: [PrismaModule, AuthModule, JwtModule.register({})], controllers: [ProviderConnectionsController, DriveManagerController, CatalogImageController, MarketingController, VoiceController, CreativeReferencesController, AssistantAutomationController, ReportExportController, AssistantController, AuthorizedContactsController, ChatbotDraftController, ChatbotTriggerPreviewController, ChatbotAsaasPreviewController, DesignApprovalsController, PublicDesignApprovalsController, AiActionProposalsController], providers: [DriveManagerService, MarketingLibraryService, VoiceService, CreativeReferencesService, GoogleAccessService, ZernioService, AssistantAutomationService, ReportsController, FinanceController, AsaasService, PaymentRecordsService, ReportExportService, AiService, GoogleCalendarController, WahaService, FinanceProvidersService, StripeService, InfinitePayService, InfinitePayFinanceService, AiActionProposalsService], exports: [AiService] })
export class AiModule {}

