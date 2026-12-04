import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AiModule } from "../../ai/ai.module";
import { AuthModule } from "../../auth/auth.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { VexoraStudioController } from "./vexora-studio.controller";
import { VexoraStudioProductionController } from "./vexora-studio-production.controller";
import { SitesModule } from "../sites/sites.module";

@Module({
  imports: [AuthModule, JwtModule.register({}), PrismaModule, AiModule, SitesModule],
  controllers: [VexoraStudioController, VexoraStudioProductionController],
})
export class VexoraStudioModule {}
