import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthModule } from "../../auth/auth.module";
import { OperationsModule } from "../../operations/operations.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { SchoolEnrollmentsModule } from "../school-enrollments/school-enrollments.module";
import { SchoolLibraryController } from "./school-library.controller";
import { SchoolLibraryService } from "./school-library.service";
import { StudentDriveService } from "./student-drive.service";

/** Rotas /api/school-library exigem SCHOOL pela política de rotas. */
@Module({
  imports: [AuthModule, JwtModule.register({}), PrismaModule, OperationsModule, SchoolEnrollmentsModule],
  controllers: [SchoolLibraryController],
  providers: [SchoolLibraryService, StudentDriveService],
})
export class SchoolLibraryModule {}
