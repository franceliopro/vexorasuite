import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { VexoraStudioController } from "./vexora-studio.controller";

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [VexoraStudioController],
})
export class VexoraStudioModule {}
