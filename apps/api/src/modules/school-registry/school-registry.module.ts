import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthModule } from "../../auth/auth.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { OperationsModule } from "../../operations/operations.module";
import { SchoolRegistryController } from "./school-registry.controller";
import { SchoolRegistryService } from "./school-registry.service";
import { TeacherPanelController } from "./teacher-panel.controller";

@Module({
  imports: [AuthModule, JwtModule.register({}), PrismaModule, OperationsModule],
  controllers: [SchoolRegistryController, TeacherPanelController],
  providers: [SchoolRegistryService],
})
export class SchoolRegistryModule {}
