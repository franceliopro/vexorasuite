import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AiModule } from "../../ai/ai.module";
import { AuthModule } from "../../auth/auth.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { VexoraStudioController } from "./vexora-studio.controller";
import { VexoraStudioProductionController } from "./vexora-studio-production.controller";
import { SitesModule } from "../sites/sites.module";
import { AutopostController } from "./autopost.controller";
import { AutopostService } from "./autopost.service";
import { PublishController } from "./publish.controller";
import { PublishService } from "./publish.service";
import { ZernioService } from "../../operations/zernio.service";

@Module({
  imports: [AuthModule, JwtModule.register({}), PrismaModule, AiModule, SitesModule],
  controllers: [VexoraStudioController, VexoraStudioProductionController, AutopostController, PublishController],
  providers: [AutopostService, PublishService, ZernioService],
})
export class VexoraStudioModule {}
