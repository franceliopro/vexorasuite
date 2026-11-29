import { AuditCovered } from "../common/audit/audit.decorator";
import {attendantName,knownByValue} from "./attendant-name";
import { MODULES,moduleSelection,effectiveModules,patternModules } from "../auth/module-policy";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Optional,
  Get,
  Post,
  Patch, Delete, Param, ParseUUIDPipe,
  Req,
  UseGuards,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { hash } from "bcryptjs";
import { generateTemporaryPassword } from "../auth/password-policy";
import sharp from "sharp";
import { isUUID } from "class-validator";
import { AuthGuard } from "../auth/auth.guard";
import { AuthenticatedRequest } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { EventsService } from "./events.service";
import { MailService } from "../mail/mail.service";
import { allowedModulesOf } from "../auth/entitlements";
import { teamPasswordMessage } from "./team-password-message";
import { assertPasswordResetTargetAllowed } from "../auth/password-reset-policy";
import { mutateTenantSetting } from "../prisma/tenant-settings";
import { sanitizeTransferScope, readTransferScopeFromIntegrations } from "./transfer-policy";
import { assertTenantScopedUserMutation } from "../auth/user-tenant-scope";
@AuditCovered()
@Controller("team")
@UseGuards(AuthGuard)
export class TeamController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    @Optional() private readonly mail?: MailService,
  ) {}
  private async sendTemporaryPassword(input: Parameters<typeof teamPasswordMessage>[0]) {
    // Log transport prints email bodies and must never receive credentials.
    if (!this.mail?.configured) return "unavailable" as const;
    try {
      return (await this.mail.send(teamPasswordMessage(input))).delivered ? "accepted" as const : "failed" as const;
    } catch {
      return "failed" as const;
    }
  }

  private admin(req: AuthenticatedRequest) {
    if (!["OWNER", "ADMIN"].includes(req.user.role))
      throw new ForbiddenException(
        "Somente administradores podem cadastrar atendentes.",
      );
  }
  @Post("claim") async claim(@Req() req: AuthenticatedRequest, @Body() input: any) {
    this.admin(req);
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    if (!/^[-\w.+]+@[\w.-]+\.[a-z]{2,}$/i.test(email)) throw new BadRequestException("Informe o e-mail.");
    const knownBy = knownByValue(input.knownBy || "");
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hash(temporaryPassword, 12);
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { email }, select: { id: true, name: true, isActive: true, isPlatformAdmin: true } });
      if (!user) throw new BadRequestException("Não existe conta com este e-mail.");
      if (user.isActive) throw new ForbiddenException("Esta conta está ativa em outra empresa da Véxora. Peça ao administrador da plataforma para transferir a conta para esta empresa.");
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id}::uuid FOR UPDATE`;
      await assertTenantScopedUserMutation(tx, req.user, user.id);
      const existing = await tx.membership.findFirst({ where: { tenantId: req.user.tenantId, userId: user.id }, select: { id: true } });
      if (existing) throw new BadRequestException("Esta conta já está vinculada a esta empresa. Use o botão Reativar na lista.");
      await tx.user.update({ where: { id: user.id }, data: { isActive: true, mustChangePassword: true, passwordHash } });
      await tx.membership.create({ data: { tenantId: req.user.tenantId, userId: user.id, role: "AGENT", modules: [], deniedModules: [], knownBy } });
      return { temporaryPassword, name: user.name, email };
    });
    return { ok: true, temporaryPassword: result.temporaryPassword, name: result.name, email: result.email };
  }

  @Get() async list(@Req() req: AuthenticatedRequest) {
    this.admin(req);
    const rows = await this.prisma.membership.findMany({
      where: { tenantId: req.user.tenantId },
      select: {
        knownBy: true,
        role: true,
        modules: true,
        deniedModules:true,
        user: { select: { id: true, name: true, email: true, avatarUrl:true, isActive: true,mustChangePassword:true,isPlatformAdmin:true } },
      },
      orderBy: { user: { name: "asc" } },
    });
    const members = await this.prisma.departmentMember.findMany({
      where: { tenantId: req.user.tenantId },
      select: { departmentId: true, userId: true,department:{select:{modules:true,isActive:true}} },
    });
    const tenant=await this.prisma.tenant.findUniqueOrThrow({where:{id:req.user.tenantId},select:{integrations:true,kind:true,entitlements:true}});
    const allowed = allowedModulesOf(tenant.kind, tenant.entitlements);
    return rows.map((r) => ({
      ...r.user,
      fullName:r.user.name,knownBy:r.knownBy,name:attendantName({name:r.user.name,knownBy:r.knownBy}),
      role: r.role,
      modules: effectiveModules(r.role,r.modules,members.filter(m=>m.userId===r.user.id).map(m=>m.department),patternModules(tenant.integrations,r.user.id,members.filter(m=>m.userId===r.user.id).map(m=>m.departmentId)),r.deniedModules),
      effectiveAccessModules: r.user.isActive ? effectiveModules(
        r.role, r.modules, members.filter(m => m.userId === r.user.id).map(m => m.department),
        patternModules(tenant.integrations, r.user.id, members.filter(m => m.userId === r.user.id && m.department.isActive).map(m => m.departmentId)),
        r.deniedModules,
      ).filter(module => allowed.includes(module)) : [],
      canResetPassword: req.user.isPlatformAdmin === true || !r.user.isPlatformAdmin,
      deniedModules:r.deniedModules,
      canEditAccess:req.user.isPlatformAdmin===true||req.user.role==="OWNER"||r.role==="AGENT",
      departmentIds: members
        .filter((m) => m.userId === r.user.id)
        .map((m) => m.departmentId),
      transferScope: readTransferScopeFromIntegrations(tenant.integrations, r.user.id),
    }));
  }
  @Post() async create(@Req() req: AuthenticatedRequest, @Body() input: any) {
    this.admin(req);
    const knownBy=knownByValue(input.knownBy);
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const email =
      typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const password=generateTemporaryPassword();
    const requestedRole = typeof input.role === "string" ? input.role.trim().toUpperCase() : "";
    if (requestedRole && !["OWNER", "ADMIN", "AGENT"].includes(requestedRole))
      throw new BadRequestException("Escolha Atendente, Administrador ou Proprietário.");
    const platformElevated = req.user.isPlatformAdmin === true;
    const role =
      requestedRole === "OWNER" && platformElevated
        ? "OWNER"
        : requestedRole === "ADMIN" && (platformElevated || req.user.role === "OWNER")
          ? "ADMIN"
          : "AGENT";
    if (requestedRole && requestedRole !== role)
      throw new ForbiddenException(
        req.user.role === "OWNER"
          ? "Como proprietário, você só pode cadastrar Atendentes ou Administradores."
          : "Somente a administração da Véxora cadastra proprietários.",
      );
    if (
      name.length < 2 ||
      name.length > 160 ||
      !/^[-\w.+]+@[\w.-]+\.[a-z]{2,}$/i.test(email) ||
      email.length > 254
    )
      throw new BadRequestException(
        "Informe nome e e-mail válidos.",
      );
    const ids = Array.isArray(input.departmentIds)
      ? ([...new Set(input.departmentIds)] as string[])
      : [];
    if (
      ids.length > 50 ||
      ids.some((id) => typeof id !== "string" || !isUUID(id))
    )
      throw new BadRequestException("Selecione os setores válidos.");
    if (
      await this.prisma.user.findUnique({
        where: { email },
        select: { id: true },
      })
    )
      throw new BadRequestException(
        "Este e-mail já possui uma conta. Se ela foi desativada, use o botão Reativar na lista de atendentes para habilitá-la com uma nova senha temporária.",
      );
    let modules: string[],deniedModules:string[];
    try {
      modules = moduleSelection(input.modules || []);
      deniedModules=moduleSelection(input.deniedModules||[]);
    } catch {
      throw new BadRequestException("Módulos inválidos.");
    }
    if(!req.user.isPlatformAdmin){const allowed=req.user.allowedModules||[];if(modules.some(m=>!allowed.includes(m)))throw new ForbiddenException("Você não pode conceder módulos que não possui.");deniedModules=[...new Set([...deniedModules,...MODULES.filter(m=>!allowed.includes(m))])];}
    const passwordHash = await hash(password, 12);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const departments = await tx.department.count({
          where: {
            id: { in: ids },
            tenantId: req.user.tenantId,
            isActive: true,
          },
        });
        if (departments !== ids.length)
          throw new BadRequestException(
            "Um setor não está ativo nesta empresa.",
          );
        const user = await tx.user.create({
          data: { name, email, passwordHash,mustChangePassword:true },
          select: { id: true, name: true, email: true },
        });
        await tx.membership.create({
          data: {
            tenantId: req.user.tenantId,
            userId: user.id,
            role,
            modules,deniedModules,knownBy,
          },
        });
        if (ids.length)
          await tx.departmentMember.createMany({
            data: ids.map((departmentId) => ({
              tenantId: req.user.tenantId,
              departmentId,
              userId: user.id,
            })),
          });
        await tx.auditLog.create({
          data: {
            tenantId: req.user.tenantId,
            userId: req.user.sub,
            action: "team.agent.created",
            entityType: "user",
            entityId: user.id,
            details: { departmentIds: ids },
          },
        });
        return user;
      });
      this.events.publish(req.user.tenantId, "team.updated", { id: user.id });
      const passwordEmail = await this.sendTemporaryPassword({
        name: attendantName({ name: user.name, knownBy }), email: user.email, company: req.user.tenantSlug, password, reason: "create",
      });
      return { ...user, temporaryPassword: password, mustChangePassword: true, passwordEmail };
    } catch (e) {
      if ((e as any).code === "P2002")
        throw new BadRequestException("Este e-mail já possui uma conta.");
      throw e;
    }
  }
 @Patch(':id/access') async access(@Req() req:AuthenticatedRequest,@Param('id',ParseUUIDPipe) id:string,@Body() input:any){this.admin(req);const knownBy=input.knownBy===undefined?undefined:knownByValue(input.knownBy);let modules:string[],deniedModules:string[];try{modules=moduleSelection(input.modules||[]);deniedModules=moduleSelection(input.deniedModules||[])}catch{throw new BadRequestException('Módulos inválidos.');}const ids=Array.isArray(input.departmentIds)?[...new Set(input.departmentIds)] as string[]:[];if(ids.length>50||ids.some(x=>!isUUID(x)))throw new BadRequestException('Setores inválidos.');await this.prisma.$transaction(async tx=>{await tx.$queryRaw`SELECT id FROM tenants WHERE id=${req.user.tenantId}::uuid FOR UPDATE`;const member=await tx.membership.findFirst({where:{tenantId:req.user.tenantId,userId:id},include:{user:{select:{isPlatformAdmin:true}}}});if(member?.user.isPlatformAdmin&&!req.user.isPlatformAdmin)throw new ForbiddenException('O acesso da administração Véxora não pode ser alterado por uma empresa.');if(member&&!req.user.isPlatformAdmin){if(req.user.role!=="OWNER"&&member.role!=="AGENT")throw new ForbiddenException('Somente a administração da Véxora altera acessos administrativos.');if(req.user.role!=="OWNER"){const allowed=req.user.allowedModules||[];if(modules.some(m=>!allowed.includes(m)))throw new ForbiddenException('Você não pode conceder módulos que não possui.');deniedModules=[...new Set([...member.deniedModules,...deniedModules,...MODULES.filter(m=>!allowed.includes(m))])];}else if(member.role==="OWNER"){modules=[...MODULES];deniedModules=[];}}if(!member||await tx.department.count({where:{tenantId:req.user.tenantId,id:{in:ids},isActive:true}})!==ids.length)throw new BadRequestException('Atendente ou setor não pertence à empresa.');await tx.membership.update({where:{id:member.id},data:{modules,deniedModules,...(knownBy===undefined?{}:{knownBy})}});await tx.departmentMember.deleteMany({where:{tenantId:req.user.tenantId,userId:id}});if(ids.length)await tx.departmentMember.createMany({data:ids.map(departmentId=>({tenantId:req.user.tenantId,departmentId,userId:id}))});await tx.auditLog.create({data:{tenantId:req.user.tenantId,userId:req.user.sub,action:'team.access.updated',entityType:'user',entityId:id,details:{modules,deniedModules,departmentIds:ids}}});});this.events.publish(req.user.tenantId,'team.updated',{id});return {updated:true};}

 @Patch(':id/role') async setRole(@Req() req:AuthenticatedRequest,@Param('id',ParseUUIDPipe) id:string,@Body() input:any){
    if (!req.user.isPlatformAdmin && req.user.role !== "OWNER")
      throw new ForbiddenException("Somente a administração da Véxora ou o proprietário pode alterar o nível de acesso.");
    const role = typeof input?.role === "string" ? input.role.trim().toUpperCase() : "";
    if (!["ADMIN", "AGENT"].includes(role)) throw new BadRequestException("Escolha Atendente ou Administrador.");
    await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM tenants WHERE id=${req.user.tenantId}::uuid FOR UPDATE`;
      const member = await tx.membership.findFirst({ where: { tenantId: req.user.tenantId, userId: id }, include: { user: { select: { isPlatformAdmin: true } } } });
      if (!member) throw new BadRequestException("Atendente não pertence a esta empresa.");
      if (member.user.isPlatformAdmin) throw new ForbiddenException("A administração Véxora não pode ser alterada pela empresa.");
      if (member.role === "OWNER") throw new ForbiddenException("O proprietário não pode ser rebaixado.");
      await tx.membership.update({ where: { id: member.id }, data: { role } });
      await tx.auditLog.create({ data: { tenantId: req.user.tenantId, userId: req.user.sub, action: "team.role.updated", entityType: "user", entityId: id, details: { role } } });
    });
    this.events.publish(req.user.tenantId, "team.updated", { id });
    return { updated: true, role };
  }

  @Patch(':id/transfer-scope') async setTransferScope(@Req() req:AuthenticatedRequest,@Param('id',ParseUUIDPipe) id:string,@Body() input:any){
  this.admin(req);
  if(!isUUID(id))throw new BadRequestException('Atendente inválido.');
  const scope=sanitizeTransferScope(input);
  if(!scope)throw new BadRequestException('Permissões de transferência inválidas.');
  const member=await this.prisma.membership.findFirst({where:{tenantId:req.user.tenantId,userId:id},select:{id:true}});
  if(!member)throw new BadRequestException('Atendente ou setor não pertence à empresa.');
  await mutateTenantSetting(this.prisma,req.user.tenantId,'teamTransferScope',(current)=>{
    const map=current&&typeof current==='object'&&!Array.isArray(current)?(current as Record<string,unknown>):{};
    return {...map,[id]:scope} as Record<string,unknown> as any;
  });
  await this.prisma.auditLog.create({data:{tenantId:req.user.tenantId,userId:req.user.sub,action:'team.transfer_scope_updated',entityType:'user',entityId:id,details:scope}});
  this.events.publish(req.user.tenantId,'team.updated',{id});
  return {updated:true,transferScope:scope};
 }

 @Patch(':id/profile') async profile(@Req() req:AuthenticatedRequest,@Param('id',ParseUUIDPipe) id:string,@Body() input:any){
  this.admin(req);
  const name=typeof input?.name==='string'?input.name.trim():'';
  const email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
  if(name.length<2||name.length>160||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new BadRequestException('Informe nome e e-mail válidos.');
  await this.prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id=${id}::uuid FOR UPDATE`;
    const member=await tx.membership.findFirst({where:{tenantId:req.user.tenantId,userId:id},include:{user:{select:{isPlatformAdmin:true}}}});
    if(!member)throw new BadRequestException('Usuário não encontrado nesta empresa.');
    if(member.user.isPlatformAdmin&&!req.user.isPlatformAdmin)throw new ForbiddenException('Os dados da administração Véxora não podem ser alterados pela empresa.');
    await assertTenantScopedUserMutation(tx, req.user, id);
    const conflict=await tx.user.findFirst({where:{email,id:{not:id}},select:{id:true}});
    if(conflict)throw new BadRequestException('Este e-mail já pertence a outro usuário.');
    await tx.user.update({where:{id},data:{name,email}});
    await tx.membership.update({where:{id:member.id},data:{knownBy:typeof input.knownBy==='string'?input.knownBy.trim():member.knownBy}});
    await tx.auditLog.create({data:{tenantId:req.user.tenantId,userId:req.user.sub,action:'team.profile.updated',entityType:'user',entityId:id,details:{name,email}}});
  });
  this.events.publish(req.user.tenantId,'team.updated',{id});return {updated:true};
 }
 @Delete(':id') async remove(@Req() req:AuthenticatedRequest,@Param('id',ParseUUIDPipe) id:string){
  this.admin(req);
  if(id===req.user.sub)throw new BadRequestException('Você não pode desativar o próprio acesso.');
  await this.prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id=${id}::uuid FOR UPDATE`;
    const member=await tx.membership.findFirst({where:{tenantId:req.user.tenantId,userId:id},include:{user:{select:{isPlatformAdmin:true}}}});
    if(!member)throw new BadRequestException('Usuário não encontrado nesta empresa.');
    if(member.user.isPlatformAdmin&&!req.user.isPlatformAdmin)throw new ForbiddenException('A administração Véxora não pode ser desativada pela empresa.');
    await assertTenantScopedUserMutation(tx, req.user, id);
    await tx.user.update({where:{id},data:{isActive:false,authVersion:{increment:1}}});
    await tx.auditLog.create({data:{tenantId:req.user.tenantId,userId:req.user.sub,action:'team.user.deactivated',entityType:'user',entityId:id}});
  });
  this.events.publish(req.user.tenantId,'team.updated',{id});return {deactivated:true};
 }

  @Delete(':id/permanent') async permanentRemove(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    this.admin(req);
    if (id === req.user.sub) throw new BadRequestException('Você não pode excluir o próprio acesso.');
    try {
      const remaining = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
        const member = await tx.membership.findFirst({ where: { tenantId: req.user.tenantId, userId: id }, include: { user: { select: { isPlatformAdmin: true, isActive: true } } } });
        if (!member) throw new BadRequestException('Usuário não encontrado nesta empresa.');
        if (member.user.isPlatformAdmin && !req.user.isPlatformAdmin) throw new ForbiddenException('A administração Véxora não pode ser excluída pela empresa.');
        await tx.departmentMember.deleteMany({ where: { tenantId: req.user.tenantId, userId: id } });
        try { await tx.calendarAssignment.deleteMany({ where: { tenantId: req.user.tenantId, userId: id } }); } catch { /* agenda opcional */ }
        await tx.pushSubscription.deleteMany({ where: { tenantId: req.user.tenantId, userId: id } });
        await tx.refreshToken.deleteMany({ where: { tenantId: req.user.tenantId, userId: id } });
        await tx.membership.deleteMany({ where: { tenantId: req.user.tenantId, userId: id } });
        const left = await tx.membership.count({ where: { userId: id } });
        if (left === 0) {
          await tx.passwordResetToken.deleteMany({ where: { userId: id } });
          await tx.user.delete({ where: { id } });
        }
        await tx.auditLog.create({ data: { tenantId: req.user.tenantId, userId: req.user.sub, action: 'team.user.deleted', entityType: 'user', entityId: id } });
        return left;
      });
      this.events.publish(req.user.tenantId, 'team.updated', { id });
      return { deleted: true, emailFreed: remaining === 0 };
    } catch (e) {
      const code = (e as any)?.code as string | undefined;
      if (code === 'P2003' || code === 'P2014') throw new ConflictException('Este atendente tem registros vinculados (ex.: tarefas criadas por ele) e não pode ser excluído definitivamente. Ele foi mantido apenas desativado.');
      throw e;
    }
  }
  @Patch(':id/reactivate') async reactivate(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    this.admin(req);
    const password = generateTemporaryPassword();
    const passwordHash = await hash(password, 12);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
      const member = await this.prisma.membership.findFirst({ where: { tenantId: req.user.tenantId, userId: id }, include: { user: { select: { isPlatformAdmin: true, isActive: true } } } });
      if (!member) throw new BadRequestException('Usuário não encontrado nesta empresa.');
      if (member.user.isPlatformAdmin && !req.user.isPlatformAdmin) throw new ForbiddenException('A administração Véxora não pode ser reativada pela empresa.');
      if (member.user.isActive) throw new BadRequestException('Este atendente já está ativo.');
      await assertTenantScopedUserMutation(tx, req.user, id);
      await tx.user.update({ where: { id }, data: { isActive: true, passwordHash, mustChangePassword: true, authVersion: { increment: 1 } } });
      await tx.auditLog.create({ data: { tenantId: req.user.tenantId, userId: req.user.sub, action: 'team.user.reactivated', entityType: 'user', entityId: id } });
    });
    this.events.publish(req.user.tenantId, 'team.updated', { id });
    return { reactivated: true, temporaryPassword: password };
  }

 @Post(':id/photo')
 @UseInterceptors(FileInterceptor('file',{limits:{fileSize:2*1024*1024,files:1,fields:0}}))
 async photo(@Req() req:AuthenticatedRequest,@Param('id',ParseUUIDPipe) id:string,@UploadedFile() file?:{buffer:Buffer}){
  this.admin(req);
  if(!file?.buffer?.length)throw new BadRequestException('Envie uma imagem de até 2 MB.');
  let buffer:Buffer;
  try{buffer=await sharp(file.buffer,{limitInputPixels:16000000}).rotate().resize(160,160,{fit:'cover'}).webp({quality:85}).toBuffer();}
  catch{throw new BadRequestException('Imagem inválida.');}
  await this.prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM users WHERE id=${id}::uuid FOR UPDATE`;
    const member=await tx.membership.findFirst({where:{tenantId:req.user.tenantId,userId:id},include:{user:{select:{isPlatformAdmin:true}}}});
    if(!member)throw new BadRequestException('Usuário não encontrado nesta empresa.');
    if(member.user.isPlatformAdmin&&!req.user.isPlatformAdmin)throw new ForbiddenException('A foto da administração Véxora não pode ser alterada pela empresa.');
    await assertTenantScopedUserMutation(tx, req.user, id);
    await tx.user.update({where:{id},data:{avatarUrl:'data:image/webp;base64,'+buffer.toString('base64'),avatarSource:'UPLOAD',avatarCheckedAt:new Date()}});
  });
  this.events.publish(req.user.tenantId,'team.updated',{id});
  return {updated:true};
 }
 @Patch(':id/identity') async identity(@Req() req:AuthenticatedRequest,@Param('id',ParseUUIDPipe) id:string,@Body() input:{knownBy?:unknown}){
  this.admin(req);const knownBy=knownByValue(input.knownBy);
  await this.prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM tenants WHERE id=${req.user.tenantId}::uuid FOR UPDATE`;
   const member=await tx.membership.findFirst({where:{tenantId:req.user.tenantId,userId:id},include:{user:{select:{isPlatformAdmin:true}}}});
   if(!member)throw new BadRequestException("Atendente não encontrado nesta empresa.");
   if(member.user.isPlatformAdmin&&!req.user.isPlatformAdmin)throw new ForbiddenException("A identidade da administração Véxora não pode ser alterada por outra empresa.");
   await tx.membership.update({where:{id:member.id},data:{knownBy}});
   await tx.auditLog.create({data:{tenantId:req.user.tenantId,userId:req.user.sub,action:"team.identity.updated",entityType:"user",entityId:id,details:{knownBy}}});
  });this.events.publish(req.user.tenantId,"team.updated",{id});return {updated:true};
 }
 @Post(':id/reset-password') async resetPassword(@Req() req:AuthenticatedRequest,@Param('id',ParseUUIDPipe) id:string){
  if(!req.user.isPlatformAdmin&&!['OWNER','ADMIN'].includes(req.user.role))throw new ForbiddenException('Somente administradores podem redefinir senhas.');
  const password=generateTemporaryPassword();
  const passwordHash=await hash(password,12);
  const recipient = await this.prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM users WHERE id=${id}::uuid FOR UPDATE`;
   const member=await tx.membership.findFirst({where:{tenantId:req.user.tenantId,userId:id},select:{id:true,knownBy:true,user:{select:{isPlatformAdmin:true,name:true,email:true}}}});
   if(!member)throw new BadRequestException('Usuário não pertence a esta empresa.');
   assertPasswordResetTargetAllowed(req.user.isPlatformAdmin,member.user?.isPlatformAdmin);
   await assertTenantScopedUserMutation(tx, req.user, id);
   await tx.user.update({where:{id},data:{passwordHash,mustChangePassword:true,authVersion:{increment:1}}});
   await tx.pushSubscription.deleteMany({where:{tenantId:req.user.tenantId,userId:id}});
   await tx.auditLog.create({data:{tenantId:req.user.tenantId,userId:req.user.sub,action:'user.password.reset',entityType:'user',entityId:id}});
   return { name: attendantName({ name: member.user.name, knownBy: member.knownBy }), email: member.user.email };
  });
  this.events.publish(req.user.tenantId,'team.updated',{id});
  const passwordEmail = await this.sendTemporaryPassword({ ...recipient, company: req.user.tenantSlug, password, reason: "reset" });
  return {reset:true,mustChangePassword:true,temporaryPassword:password,passwordEmail};
 }

}

