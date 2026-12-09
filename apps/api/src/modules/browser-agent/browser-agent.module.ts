import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthModule } from "../../auth/auth.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { BrowserTasksController } from "./browser-tasks.controller";
import { BrowserTasksService } from "./browser-tasks.service";

@Module({
  imports: [AuthModule, JwtModule.register({}), PrismaModule],
  controllers: [BrowserTasksController],
  providers: [BrowserTasksService],
})
export class BrowserAgentModule {}
