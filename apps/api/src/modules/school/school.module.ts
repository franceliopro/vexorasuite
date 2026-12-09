import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthModule } from "../../auth/auth.module";
import { OperationsModule } from "../../operations/operations.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { SchoolController } from "./school.controller";
import { FaeterOpsController } from "./faeter-ops.controller";
import { SchoolImageController } from "./school-image.controller";
import { SchoolReadService } from "./school-read.service";
import { SchoolService } from "./school.service";
import { SchoolTuitionBillingService } from "./school-tuition-billing.service";
import { SchoolTuitionBillingScheduler } from "./school-tuition-billing.scheduler";
import { MusicSchoolRemindersScheduler } from "./music-school-reminders.scheduler";
import { MusicSchoolRemindersService } from "./music-school-reminders.service";

/** Rotas /api/school* exigem SCHOOL pela política de rotas. */
@Module({
  imports: [AuthModule, JwtModule.register({}), PrismaModule, OperationsModule],
  controllers: [SchoolController, SchoolImageController, FaeterOpsController],
  providers: [SchoolService, SchoolReadService, SchoolTuitionBillingService, SchoolTuitionBillingScheduler, MusicSchoolRemindersService, MusicSchoolRemindersScheduler],
})
export class SchoolModule {}
