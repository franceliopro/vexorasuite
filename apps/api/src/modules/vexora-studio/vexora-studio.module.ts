import { Module } from "@nestjs/common";
import { AiModule } from "../../ai/ai.module";
import { AuthModule } from "../../auth/auth.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { VexoraStudioController } from "./vexora-studio.controller";

@Module({
  imports: [AuthModule, PrismaModule, AiModule],
  controllers: [VexoraStudioController],
})
export class VexoraStudioModule {}
