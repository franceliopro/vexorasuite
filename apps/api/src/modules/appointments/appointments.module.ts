import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthModule } from "../../auth/auth.module";
import { JobLeaseService } from "../../common/job-lease.service";
import { PrismaModule } from "../../prisma/prisma.module";
import { AppointmentsController } from "./appointments.controller";
import { AppointmentsScheduler } from "./appointments.scheduler";
import { AppointmentsService } from "./appointments.service";

@Module({
  imports: [AuthModule, JwtModule.register({}), PrismaModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService, AppointmentsScheduler, JobLeaseService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
