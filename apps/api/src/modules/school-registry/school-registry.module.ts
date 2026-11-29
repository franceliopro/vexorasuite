import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthModule } from "../../auth/auth.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { SchoolRegistryController } from "./school-registry.controller";
import { SchoolRegistryService } from "./school-registry.service";

@Module({
  imports: [AuthModule, JwtModule.register({}), PrismaModule],
  controllers: [SchoolRegistryController],
  providers: [SchoolRegistryService],
})
export class SchoolRegistryModule {}
