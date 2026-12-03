import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/auth.guard";
import { AuthenticatedRequest } from "../../auth/auth.types";
import { SchoolRegistryService } from "./school-registry.service";

@UseGuards(AuthGuard)
@Controller("school-registry")
export class SchoolRegistryController {
  constructor(private readonly service: SchoolRegistryService) {}

  @Get("students")
  listStudents(@Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.service.listStudents(req.user.tenantId, query);
  }

  @Post("students")
  createStudent(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.createStudent(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Patch("students/:id")
  updateStudent(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.service.updateStudent(id, body, req.user.tenantId, req.user.role);
  }

  @Delete("students/:id")
  deleteStudent(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.deleteStudent(id, req.user.tenantId, req.user.role);
  }

  @Get("courses")
  listCourses(@Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.service.listCourses(req.user.tenantId, query);
  }

  @Post("courses")
  createCourse(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.createCourse(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Patch("courses/:id")
  updateCourse(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.service.updateCourse(id, body, req.user.tenantId, req.user.role);
  }

  @Delete("courses/:id")
  deleteCourse(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.deleteCourse(id, req.user.tenantId, req.user.role);
  }

  @Get("teachers")
  listTeachers(@Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.service.listTeachers(req.user.tenantId, query);
  }

  @Post("teachers")
  createTeacher(@Req() req: AuthenticatedRequest, @Body() body: Record<string, unknown>) {
    return this.service.createTeacher(body, req.user.tenantId, req.user.role, req.user.sub);
  }

  @Patch("teachers/:id")
  updateTeacher(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body() body: Record<string, unknown>) {
    return this.service.updateTeacher(id, body, req.user.tenantId, req.user.role);
  }

  @Delete("teachers/:id")
  deleteTeacher(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.service.deleteTeacher(id, req.user.tenantId, req.user.role);
  }
}
