import { AuthThrottle } from "./auth-throttle";

import {BadRequestException,ForbiddenException,Optional} from '@nestjs/common';
import {isUUID} from 'class-validator';
import {SEGMENTS} from '../operations/business-templates';
import {provisionCompany} from './company-blueprint';
import {entitlementsForSegment,entitlementsForModules,sanitizeModules} from './entitlements';
import {modulesForSegment} from '../operations/business-templates';
import { ConflictException, Injectable, InternalServerErrorException, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { MembershipRole } from "../generated/prisma/client";
import { compare, hash } from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { AuthPayload } from "./auth.types";
import { MailService } from "../mail/mail.service";
import { RefreshSessionService, SessionReuseError } from "./refresh-session.service";
import { renderEmail } from "../mail/mail.template";
import { assertPasswordResetTargetAllowed } from "./password-reset-policy";
import { generateTemporaryPassword, newPasswordProblem } from "./password-policy";
import { assertTenantScopedUserMutation } from "./user-tenant-scope";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    // Optional so existing unit tests and scripted callers keep working.
    private readonly throttle: AuthThrottle = new AuthThrottle(),
    @Optional() private readonly mail?: MailService,
    @Optional() private readonly sessions?: RefreshSessionService,
  ) {}

  /**
   * Access token lifetime. Short on purpose: the refresh token keeps the session alive, so a leaked
   * access token is worth minutes instead of hours.
   */
  get accessTtlSeconds(): number {
    const configured = Number(process.env.AUTH_ACCESS_TTL_SECONDS || 1800);
    return Number.isFinite(configured) && configured >= 300 ? Math.min(28800, Math.floor(configured)) : 1800;
  }

  /** Refresh token fields, omitted when the session service is not wired (unit tests). */
  private async refreshFields(userId: string, tenantId: string, sessionVersion: number, userAgent?: string) {
    if (!this.sessions) return {};
    const issued = await this.sessions.issue({ userId, tenantId, sessionVersion, userAgent });
    return {
      refreshToken: issued.token,
      refreshExpiresIn: Math.max(1, Math.floor((issued.expiresAt.getTime() - Date.now()) / 1000)),
    };
  }

  /** Link lifetime; short enough that a leaked mailbox does not stay useful. */
  private get resetTtlMinutes(): number {
    const configured = Number(process.env.PASSWORD_RESET_TTL_MINUTES || 30);
    return Number.isFinite(configured) && configured >= 5 ? Math.min(120, configured) : 30;
  }

  /**
   * Starts a password reset.
   *
   * The answer is always the same, whether or not the address exists: the endpoint cannot be used
   * to discover which e-mails have an account. Delivery problems are logged by MailService and
   * never reported here.
   */
  async requestPasswordReset(input: { email: string; tenantSlug?: string }, sourceAddress = "unknown"): Promise<{ accepted: true }> {
    this.secret();
    const email = input.email.trim().toLowerCase();
    // Enforce both dimensions: an attacker cannot invalidate a user's mailbox recovery flow by
    // rotating IPs, and one origin cannot flood every account. The response stays anonymous-safe.
    const throttleKeys = [`reset:email:${email}`, `reset:ip:${sourceAddress.slice(0, 120)}`];
    for (const key of throttleKeys) await this.throttle.assertAllowed(key);
    for (const key of throttleKeys) await this.throttle.recordFailure(key);

    const slug = input.tenantSlug?.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        email,
        isActive: true,
        ...(slug
          ? { memberships: { some: { isActive: true, tenant: { slug, status: "ACTIVE" } } } }
          : { memberships: { some: { isActive: true, tenant: { status: "ACTIVE" } } } }),
      },
      select: {
        id: true,
        email: true,
        name: true,
        memberships: {
          where: { isActive: true, tenant: { status: "ACTIVE", ...(slug ? { slug } : {}) } },
          select: { tenantId: true },
          take: 2,
        },
      },
    });
    if (!user) return { accepted: true };

    // A password is global, so a reset link must be bound to one unambiguous company context.
    // Accounts that belong to several companies need the company slug; the public response stays anonymous.
    const tenantId = user.memberships.length === 1 ? user.memberships[0]?.tenantId : undefined;
    if (!tenantId) return { accepted: true };

    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const expiresAt = new Date(Date.now() + this.resetTtlMinutes * 60_000);
    await this.prisma.$transaction(async (tx) => {
      // Do not invalidate a still-valid link merely because another request was made. This keeps
      // a legitimate e-mail usable even if someone repeatedly knows the address. Expired links
      // are harmless and are marked consumed here to keep the token table bounded.
      await tx.passwordResetToken.updateMany({ where: { userId: user.id, tenantId, usedAt: null, expiresAt: { lte: new Date() } }, data: { usedAt: new Date() } });
      await tx.passwordResetToken.create({ data: { userId: user.id, tenantId, tokenHash, expiresAt } });
    });

    const origin = (process.env.PUBLIC_APP_URL || process.env.WEB_PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "");
    const link = `${origin}/?reset=${encodeURIComponent(token)}`;
    const { html, text } = renderEmail({
      title: "Redefinir sua senha",
      intro: `Olá, ${user.name}. Recebemos um pedido para redefinir a senha da sua conta na Véxora Suite.`,
      action: { label: "Criar nova senha", url: link },
      footnote: `O link expira em ${this.resetTtlMinutes} minutos e só pode ser usado uma vez. Se não foi você, ignore esta mensagem: sua senha continua a mesma.`,
    });
    await this.mail?.send({ to: user.email, subject: "Véxora Suite — redefinição de senha", text, html });
    return { accepted: true };
  }

  /**
   * Completes a reset with a single-use token.
   *
   * The token is consumed inside the same transaction that writes the new password, and every
   * session is invalidated through `authVersion`, so a stolen session cannot outlive the reset.
   */
  async resetPassword(input: { token: string; password: string }): Promise<{ reset: true }> {
    this.secret();
    const invalid = new BadRequestException("Este link de redefinição expirou ou já foi usado. Solicite outro.");
    const tokenHash = createHash("sha256").update(input.token, "utf8").digest("hex");
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, tenantId: true, usedAt: true, expiresAt: true, user: { select: { id: true, isActive: true } } },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now() || !record.user.isActive) throw invalid;

    const passwordProblem = newPasswordProblem(input.password);
    if (passwordProblem) throw new BadRequestException(passwordProblem);
    const passwordHash = await hash(input.password, 12);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      // Losing the race means another request already consumed this token.
      if (claimed.count !== 1) throw invalid;

      const activeMemberships = await tx.membership.findMany({
        where: { userId: record.userId, isActive: true, tenant: { status: "ACTIVE" } },
        select: { tenantId: true, user: { select: { isPlatformAdmin: true } } },
        take: 2,
      });
      if (record.tenantId) {
        if (!activeMemberships.some((row) => row.tenantId === record.tenantId)) throw invalid;
        if (activeMemberships.length > 1 || activeMemberships[0]?.user.isPlatformAdmin) throw invalid;
      } else {
        // Legacy token: only a single-company account may consume it.
        if (activeMemberships.length !== 1 || activeMemberships[0]?.user.isPlatformAdmin) throw invalid;
      }

      await tx.passwordResetToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt: new Date() } });
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash, mustChangePassword: false, authVersion: { increment: 1 } },
      });
    });
    return { reset: true };
  }

  private secret(): string {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
      throw new InternalServerErrorException("Autenticação indisponível: configure JWT_ACCESS_SECRET com pelo menos 32 bytes.");
    }
    return secret;
  }

  private async issueToken(payload: AuthPayload): Promise<string> {
    return this.jwt.signAsync(payload, { secret: this.secret(), expiresIn: this.accessTtlSeconds });
  }

  async register(input: RegisterDto, userAgent?: string) {
    this.secret();
    const email = input.email.trim().toLowerCase();
    const throttleKey = `register:${email}`;
    await this.throttle.assertAllowed(throttleKey);
    await this.throttle.recordFailure(throttleKey);
    const passwordProblem = newPasswordProblem(input.password);
    if (passwordProblem) throw new BadRequestException(passwordProblem);
    const passwordHash = await hash(input.password, 12);
    const baseSlug = input.tenantName
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "empresa";
    const slug = `${baseSlug}-${randomBytes(3).toString("hex")}`;

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(73910482)`;
        if(await tx.tenant.count()!==0)throw new ForbiddenException("O cadastro de empresas é feito pela administração da Véxora.");
        const tenant = await tx.tenant.create({
          data: { name: "Véxora Suite", slug, kind:"PLATFORM" },
        });
        const user = await tx.user.create({
          data: { name: input.name.trim(), email, passwordHash, isPlatformAdmin:true },
        });
        const membership = await tx.membership.create({
          data: { tenantId: tenant.id, userId: user.id, role: MembershipRole.OWNER },
        });
        return { tenant, user, membership };
      });

      const accessToken = await this.issueToken({
        sub: result.user.id,
        tenantId: result.tenant.id,
        tenantSlug: result.tenant.slug,
        role: result.membership.role,
        sessionVersion:result.user.authVersion + result.membership.authVersion,
      });
      return {
        accessToken,
        tokenType: "Bearer",
        expiresIn: this.accessTtlSeconds,
        ...(await this.refreshFields(result.user.id, result.tenant.id, result.user.authVersion + result.membership.authVersion, userAgent)),
        user: { id: result.user.id, name: result.user.name, email: result.user.email,isPlatformAdmin:result.user.isPlatformAdmin,mustChangePassword:result.user.mustChangePassword },
        tenant: { id: result.tenant.id, name: result.tenant.name, slug: result.tenant.slug,kind:result.tenant.kind },
        role: result.membership.role,
      };
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException("Já existe uma conta com este e-mail.");
      }
      throw error;
    }
  }

  async login(input: LoginDto, userAgent?: string) {
    this.secret();
    const email = input.email.trim().toLowerCase();
    const throttleKey = `login:${input.tenantSlug.trim().toLowerCase()}:${email}`;
    await this.throttle.assertAllowed(throttleKey);
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { isActive: true, tenant: { is: { status: "ACTIVE" } } },
          include: { tenant: true },
        },
      },
    });

    if (!user || !user.isActive || !(await compare(input.password, user.passwordHash))) {
      await this.throttle.recordFailure(throttleKey);
      throw new UnauthorizedException("E-mail ou senha inválidos.");
    }

    const requestedSlug = input.tenantSlug.trim().toLowerCase();
    const exactMatches = user.memberships.filter((item) => item.tenant.slug === requestedSlug);
    const prefixMatches = user.memberships.filter((item) => item.tenant.slug.startsWith(`${requestedSlug}-`));
    const matches = exactMatches.length ? exactMatches : prefixMatches;
    if (matches.length !== 1) {
      await this.throttle.recordFailure(throttleKey);
      throw new UnauthorizedException(
        matches.length > 1
          ? "Há mais de uma empresa com esse início de identificador. Informe o identificador completo."
          : "E-mail, senha ou identificador da empresa inválidos.",
      );
    }
    const membership = matches[0];
    if (!membership || membership.tenant.status !== "ACTIVE") {
      await this.throttle.recordFailure(throttleKey);
      throw new UnauthorizedException("E-mail, senha ou identificador da empresa inválidos.");
    }
    await this.throttle.clear(throttleKey);

    const accessToken = await this.issueToken({
      sub: user.id,
      tenantId: membership.tenantId,
      tenantSlug: membership.tenant.slug,
      role: membership.role,
      sessionVersion:user.authVersion + membership.authVersion,
    });

    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn: this.accessTtlSeconds,
      ...(await this.refreshFields(user.id, membership.tenantId, user.authVersion + membership.authVersion, userAgent)),
      user: { id: user.id, name: membership.knownBy?.trim()||user.name, email: user.email,isPlatformAdmin:user.isPlatformAdmin,mustChangePassword:user.mustChangePassword },
      tenant: { id: membership.tenant.id, name: membership.tenant.name, slug: membership.tenant.slug,kind:membership.tenant.kind },
      role: membership.role,
    };
  }


  /**
   * Invalida todas as sessões da conta. Usado apenas por operações globais legítimas
   * (troca ou redefinição de senha), nunca por "sair" de uma empresa específica.
   */
  async logout(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { authVersion: { increment: 1 } },
    });
    await this.sessions?.revokeAll(userId);
    return { ok: true };
  }

  /** Encerra apenas a sessão desta empresa, preservando as demais memberships. */
  async logoutTenant(userId: string, tenantId: string) {
    await this.prisma.membership.updateMany({
      where: { userId, tenantId },
      data: { authVersion: { increment: 1 } },
    });
    await this.sessions?.revokeAllForTenant(userId, tenantId);
    return { ok: true };
  }

  /**
   * Ends the session identified by the presented credential.
   *
   * The refresh token is tried first because it is the durable one — the access token is often
   * already expired when someone clicks "sair" after a while. An unknown credential still returns
   * `{ ok: true }`, so the endpoint cannot be used to probe which tokens exist.
   */
  async logoutFrom(input: { refreshToken?: string; accessToken?: string }) {
    let userId: string | undefined;
    if (input.refreshToken && this.sessions) {
      const owner = await this.sessions.ownerOf(input.refreshToken);
      if (owner) {
        userId = owner.userId;
        await this.sessions.revokeFamily(owner.familyId);
        return this.logoutTenant(owner.userId, owner.tenantId);
      }
    }
    if (!userId && input.accessToken) {
      try {
        const payload = await this.jwt.verifyAsync<AuthPayload>(input.accessToken, { secret: this.secret() });
        userId = payload.sub;
        if (payload.tenantId) return this.logoutTenant(payload.sub, payload.tenantId);
      } catch {
        // Expired or invalid: there is nothing to end, and the caller still gets a clean logout.
      }
    }
    if (!userId) return { ok: true };
    return this.logout(userId);
  }

  /**
   * Exchanges a refresh token for a new session.
   *
   * The tenancy is re-read from the database on every exchange: a user removed from the company, a
   * deactivated account or a platform tenant without a platform administrator must not be able to
   * extend a session that the access token still describes.
   */
  async refresh(refreshToken: string, userAgent?: string) {
    this.secret();
    const sessions = this.sessions;
    if (!sessions) throw new UnauthorizedException("Atualização de sessão indisponível.");

    let rotated: Awaited<ReturnType<RefreshSessionService["rotate"]>>;
    try {
      rotated = await sessions.rotate(refreshToken, { userAgent });
    } catch (error) {
      if (error instanceof SessionReuseError) {
        throw new UnauthorizedException("Sessão encerrada por segurança. Entre novamente.");
      }
      throw new UnauthorizedException("Sua sessão expirou. Entre novamente.");
    }

    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: rotated.userId,
        tenantId: rotated.tenantId,
        tenant: { status: "ACTIVE" },
        isActive: true, user: { isActive: true },
      },
      include: {
        user: { select: { id: true, name: true, email: true, isPlatformAdmin: true, mustChangePassword: true, authVersion: true } },
        tenant: { select: { id: true, name: true, slug: true, kind: true } },
      },
    });
    if (!membership) {
      await sessions.revokeAllForTenant(rotated.userId, rotated.tenantId);
      throw new UnauthorizedException("Acesso à empresa revogado.");
    }
    // Membros não-admin do workspace PLATFORM (staff interno da Véxora) renovam a sessão normalmente;
    // as rotas administrativas continuam protegidas individualmente por isPlatformAdmin.

    const { authVersion, ...user } = membership.user;
    const sessionVersion = (authVersion ?? 0) + (membership.authVersion ?? 0);
    const accessToken = await this.issueToken({
      sub: rotated.userId,
      tenantId: membership.tenant.id,
      tenantSlug: membership.tenant.slug,
      role: membership.role,
      sessionVersion,
    });
    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn: this.accessTtlSeconds,
      refreshToken: rotated.refreshToken,
      refreshExpiresIn: Math.max(1, Math.floor((rotated.refreshExpiresAt.getTime() - Date.now()) / 1000)),
      user: { ...user, name: membership.knownBy?.trim() || user.name },
      tenant: membership.tenant,
      role: membership.role,
    };
  }

  async companies(userId:string){
    return this.prisma.membership.findMany({where:{userId,role:'OWNER',isActive:true,user:{isActive:true},tenant:{status:'ACTIVE'}},select:{tenant:{select:{id:true,name:true,slug:true,kind:true}}},orderBy:{tenant:{name:'asc'}}});
  }
  async companySession(userId:string,tenantId:unknown,userAgent?:string){return this.memberSession(userId,tenantId,true,userAgent);}
  private async memberSession(userId:string,tenantId:unknown,ownerOnly:boolean,userAgent?:string){
    if(typeof tenantId!=='string'||!isUUID(tenantId))throw new BadRequestException('Selecione uma empresa válida.');
    const member=await this.prisma.membership.findFirst({where:{userId,tenantId,...(ownerOnly?{role:'OWNER' as const}:{}),isActive:true,user:{isActive:true},tenant:{status:'ACTIVE'}},include:{user:{select:{id:true,name:true,email:true,isPlatformAdmin:true,mustChangePassword:true,authVersion:true}},tenant:{select:{id:true,name:true,slug:true,kind:true}}}});
    // Troca de senha (ownerOnly=false) funciona para qualquer membro ativo — inclusive staff interno não-admin
    // do workspace PLATFORM. O bloqueio de PLATFORM só vale para o "switch de empresa" (ownerOnly=true).
    if(!member||ownerOnly&&member.tenant.kind==='PLATFORM'&&!member.user?.isPlatformAdmin)throw new ForbiddenException('Esta empresa não está vinculada à sua conta proprietária.');
    const {authVersion,...user}=member.user;
    const sessionVersion=(authVersion??0)+(member.authVersion??0);
    return {accessToken:await this.issueToken({sub:userId,tenantId:member.tenant.id,tenantSlug:member.tenant.slug,role:member.role,sessionVersion}),tokenType:'Bearer',expiresIn:this.accessTtlSeconds,...(await this.refreshFields(userId,member.tenant.id,sessionVersion,userAgent)),user:{...user,name:member.knownBy?.trim()||user.name},tenant:member.tenant,role:member.role};
  }
  async changePassword(userId:string,tenantId:string,input:any){
    if (typeof input?.currentPassword !== "string") throw new BadRequestException("Informe a senha atual.");
    const passwordProblem = newPasswordProblem(input.newPassword);
    if (passwordProblem) throw new BadRequestException(passwordProblem);
    if (input.newPassword === input.currentPassword) throw new BadRequestException("Escolha uma senha diferente da atual.");
    const nextHash=await hash(input.newPassword,12);
    await this.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId}::uuid FOR UPDATE`;
      const user=await tx.user.findUnique({where:{id:userId}});
      if(!user?.isActive||!await compare(input.currentPassword,user.passwordHash))throw new UnauthorizedException('A senha atual não confere.');
      await tx.user.update({where:{id:userId},data:{passwordHash:nextHash,mustChangePassword:false,authVersion:{increment:1}}});
      await tx.pushSubscription.deleteMany({where:{tenantId,userId}});
      await tx.auditLog.create({data:{tenantId,userId,action:'user.password.changed',entityType:'user',entityId:userId}});
    });
    return this.memberSession(userId,tenantId,false);
  }
  private assertUserAdministration(role:string,isPlatformAdmin?:boolean){if(!isPlatformAdmin&&!["OWNER","ADMIN"].includes(role))throw new ForbiddenException("Somente Administradores podem gerenciar usuários.");}
  async listUsers(tenantId:string,role:string,isPlatformAdmin?:boolean){
    this.assertUserAdministration(role,isPlatformAdmin);
    const rows=await this.prisma.membership.findMany({where:{tenantId},orderBy:{user:{name:"asc"}},select:{role:true,knownBy:true,isActive:true,user:{select:{id:true,name:true,email:true,avatarUrl:true,isActive:true,mustChangePassword:true,createdAt:true}}}});
    return rows.map(row=>({...row.user,isActive:row.isActive&&row.user.isActive,membershipActive:row.isActive,displayName:row.knownBy.trim()||row.user.name,role:row.role}));
  }
  async createUser(tenantId:string,role:string,isPlatformAdmin:boolean|undefined,input:any){
    this.assertUserAdministration(role,isPlatformAdmin);
    const name=typeof input?.name==="string"?input.name.trim():"";
    const email=typeof input?.email==="string"?input.email.trim().toLowerCase():"";
    const memberRole=["ADMIN","MANAGER","AGENT"].includes(String(input?.role))?String(input.role):"AGENT";
    if(name.length<2||name.length>120||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new BadRequestException("Informe nome e e-mail válidos.");
    try{
      const result=await this.prisma.$transaction(async tx=>{
        const existing=await tx.user.findUnique({where:{email},select:{id:true,name:true,email:true,avatarUrl:true,isActive:true,isPlatformAdmin:true,mustChangePassword:true}});
        if(existing){
          if(existing.isPlatformAdmin&&!isPlatformAdmin)throw new ForbiddenException("A administração Véxora não pode ser vinculada por uma empresa.");
          const member=await tx.membership.findUnique({where:{tenantId_userId:{tenantId,userId:existing.id}},select:{id:true,isActive:true}});
          if(member?.isActive)throw new ConflictException("Este usuário já está vinculado a esta empresa.");
          if(member)await tx.membership.update({where:{id:member.id},data:{isActive:true,role:memberRole as MembershipRole}});
          else await tx.membership.create({data:{tenantId,userId:existing.id,role:memberRole as MembershipRole,knownBy:""}});
          // Identidade ativa em outra empresa: mesmo login/senha, só nasce o vínculo nesta empresa.
          if(existing.isActive)return {user:existing,linkedExisting:true,temporaryPassword:undefined as string|undefined};
          const temporaryPassword=generateTemporaryPassword();
          await tx.user.update({where:{id:existing.id},data:{isActive:true,mustChangePassword:true,passwordHash:await hash(temporaryPassword,12),authVersion:{increment:1}}});
          return {user:{...existing,mustChangePassword:true},linkedExisting:true,temporaryPassword};
        }
        const temporaryPassword=generateTemporaryPassword();
        const user=await tx.user.create({data:{name,email,passwordHash:await hash(temporaryPassword,12),mustChangePassword:true}});
        await tx.membership.create({data:{tenantId,userId:user.id,role:memberRole as MembershipRole,knownBy:name}});
        return {user,linkedExisting:false,temporaryPassword};
      });
      return {id:result.user.id,name:result.user.name,email:result.user.email,role:memberRole,avatarUrl:result.user.avatarUrl,mustChangePassword:result.user.mustChangePassword,linkedExisting:result.linkedExisting,...(result.temporaryPassword?{temporaryPassword:result.temporaryPassword}:{})};
    }catch(error:any){if(error?.code==="P2002")throw new ConflictException("Este usuário já está vinculado a esta empresa.");throw error;}
  }
  async updateUserProfile(userId:string,tenantId:string,isPlatformAdmin:boolean|undefined,input:any){
    const name=typeof input?.name==="string"?input.name.trim():undefined;
    const email=typeof input?.email==="string"?input.email.trim().toLowerCase():undefined;
    const avatarUrl=input?.avatarUrl===null?"":typeof input?.avatarUrl==="string"?input.avatarUrl.trim():undefined;
    if(name!==undefined&&(name.length<2||name.length>120))throw new BadRequestException("Informe um nome válido.");
    if(email!==undefined&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new BadRequestException("Informe um e-mail válido.");
    try{
      const user=await this.prisma.$transaction(async tx=>{
        const membership=await tx.membership.findUnique({where:{tenantId_userId:{tenantId,userId}},select:{id:true}});
        if(!membership)throw new ForbiddenException("Usuário não pertence a esta empresa.");
        await assertTenantScopedUserMutation(tx,{tenantId,isPlatformAdmin},userId);
        return tx.user.update({where:{id:userId},data:{...(name!==undefined?{name}:{}),...(email!==undefined?{email}:{}),...(avatarUrl!==undefined?{avatarUrl:avatarUrl||null,avatarSource:"profile"}:{})},select:{id:true,name:true,email:true,avatarUrl:true,mustChangePassword:true}});
      });
      return user;
    }catch(error:any){if(error?.code==="P2002")throw new ConflictException("Já existe um usuário com este e-mail.");throw error;}
  }
  async resetUserPassword(actorTenantId:string,actorRole:string,actorPlatformAdmin:boolean|undefined,userId:string){
    this.assertUserAdministration(actorRole,actorPlatformAdmin);
    const temporaryPassword=generateTemporaryPassword();
    const passwordHash=await hash(temporaryPassword,12);
    await this.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId}::uuid FOR UPDATE`;
      const membership=await tx.membership.findUnique({where:{tenantId_userId:{tenantId:actorTenantId,userId}},select:{id:true,user:{select:{isPlatformAdmin:true}}}});
      if(!membership)throw new ForbiddenException("Usuário não pertence a esta empresa.");
      assertPasswordResetTargetAllowed(actorPlatformAdmin,membership.user?.isPlatformAdmin);
      await assertTenantScopedUserMutation(tx,{tenantId:actorTenantId,isPlatformAdmin:actorPlatformAdmin},userId);
      await tx.user.update({where:{id:userId},data:{passwordHash,mustChangePassword:true,authVersion:{increment:1}}});
    });
    return {ok:true,temporaryPassword};
  }

  private botHostSlug(value:string){return (value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,40)||"empresa";}
  private async reservedBotHost(tenantId:string,tenantName:string){const slug=this.botHostSlug(tenantName);const all=await this.prisma.tenant.findMany({select:{id:true,name:true,createdAt:true},orderBy:[{createdAt:"asc"},{id:"asc"}]});const sameName=all.filter(item=>this.botHostSlug(item.name)===slug);const index=Math.max(1,sameName.findIndex(item=>item.id===tenantId)+1);const hostSlug=slug+(index>1?String(index):"");return {slug,tenantIndex:index,botHost:"bot-"+hostSlug+".vexorasuite.com.br"};}
  async organization(tenantId:string){const tenant=await this.prisma.tenant.findUniqueOrThrow({where:{id:tenantId},select:{name:true,integrations:true}});const root=(tenant.integrations||{}) as Record<string,any>;const org=root.organization||{};return {name:tenant.name,subtitle:org.subtitle||"",cnpj:org.cnpj||"",legalName:org.legalName||"",phone:org.phone||"",mobile:org.mobile||"",email:org.email||"",social:org.social||"",website:org.website||"",logoDataUrl:org.logoDataUrl||"",heroImageDataUrl:org.heroImageDataUrl||"",address:org.address||"",city:org.city||"",state:org.state||"",zipCode:org.zipCode||"",mapsUrl:org.mapsUrl||""};}
  async botHost(tenantId:string){const tenant=await this.prisma.tenant.findUniqueOrThrow({where:{id:tenantId},select:{name:true}});const {slug,tenantIndex,botHost}=await this.reservedBotHost(tenantId,tenant.name);return {slug,tenantIndex,botHost,note:"Endereço reservado para o robô 1 desta empresa na Véxora Cloud. Outros robôs da mesma empresa usam bot2-, bot3-…; outra empresa com o mesmo nome usa sufixo -2, -3…"};}
  async updateOrganization(tenantId:string,role:string,input:any){if(!['OWNER','ADMIN'].includes(role))throw new ForbiddenException('Somente administradores alteram os dados da empresa.');const values=['name','subtitle','cnpj','legalName','phone','mobile','email','social','website','logoDataUrl','heroImageDataUrl','address','city','state','zipCode','mapsUrl'];for(const key of values)if(input?.[key]!==undefined&&typeof input[key]!=='string')throw new BadRequestException('Dados da empresa inválidos.');const logoDataUrl=input?.logoDataUrl!==undefined?String(input.logoDataUrl).trim():undefined;if(logoDataUrl){if(logoDataUrl.length>400000||!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(logoDataUrl))throw new BadRequestException('Logotipo deve ser imagem PNG ou JPEG de até 400 KB.');}const heroImageDataUrl=input?.heroImageDataUrl!==undefined?String(input.heroImageDataUrl).trim():undefined;if(heroImageDataUrl){if(heroImageDataUrl.length>2000000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(heroImageDataUrl))throw new BadRequestException('Imagem do Hero deve ser PNG, JPEG ou WebP de até 1,5 MB.');}for(const key of ['subtitle','phone','mobile','email','social','website']){if(input?.[key]!==undefined&&String(input[key]).length>240)throw new BadRequestException('Dados da instituição inválidos.');}const mapsUrl=input?.mapsUrl!==undefined?String(input.mapsUrl).trim():undefined;if(mapsUrl!==undefined&&mapsUrl){if(mapsUrl.length>500)throw new BadRequestException('O link do mapa deve ter no máximo 500 caracteres.');let url:URL;try{url=new URL(mapsUrl);}catch{throw new BadRequestException('Informe um link válido do Google Maps (ex.: https://maps.google.com/?q=Rua%20Exemplo).');}if(!['http:','https:'].includes(url.protocol))throw new BadRequestException('O link do mapa precisa começar com http:// ou https://.');}const tenant=await this.prisma.tenant.findUniqueOrThrow({where:{id:tenantId},select:{name:true,integrations:true}});const root=(tenant.integrations||{}) as Record<string,any>;const organization:Record<string,string>=Object.fromEntries(values.map(key=>[key,key==="mapsUrl"&&mapsUrl!==undefined?mapsUrl:key==="logoDataUrl"&&logoDataUrl!==undefined?logoDataUrl:key==="heroImageDataUrl"&&heroImageDataUrl!==undefined?heroImageDataUrl:String(input?.[key]??(key==="name"?tenant.name:root.organization?.[key]||"")).trim()]));const nextName=(organization.name||"").trim();if(nextName.length<2||nextName.length>120)throw new BadRequestException('Informe um nome válido para a empresa.');const updated=await this.prisma.tenant.update({where:{id:tenantId},data:{name:nextName,integrations:{...root,organization} as any},select:{name:true,integrations:true}});return {name:updated.name,...organization};}

  async createCompany(userId:string,sourceTenantId:string,input:any){
    this.secret();
    if(typeof input?.name!=='string'||input.name.trim().length<2||input.name.trim().length>100||!SEGMENTS.some(s=>s.id===input.segmentId)||!isUUID(input.requestId||''))throw new BadRequestException('Informe nome, segmento e identificador da solicitação.');
    const planCode=typeof input?.planCode==='string'?input.planCode.trim().toLowerCase():'';
    if(planCode&&!/^[a-z0-9_-]{2,40}$/.test(planCode))throw new BadRequestException('Plano inválido.');
    const platforms=Array.isArray(input.platforms)?input.platforms:[];
    if(input.platforms!==undefined&&!Array.isArray(input.platforms)||platforms.length>10||platforms.some((p:any)=>typeof p!=='string'||p.trim().length<2||p.trim().length>60)||new Set(platforms.map((p:string)=>p.trim().toLocaleLowerCase('pt-BR'))).size!==platforms.length)throw new BadRequestException('Informe até dez plataformas com nomes diferentes.');
    const createdMembers:{email:string;temporaryPassword?:string;linkedExisting?:boolean}[]=[];
    const tenant=await this.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      if(!await tx.membership.findFirst({where:{userId,tenantId:sourceTenantId,role:'OWNER',user:{isActive:true,isPlatformAdmin:true},tenant:{status:'ACTIVE'}},select:{id:true}}))throw new ForbiddenException('Somente a administração da Véxora pode criar empresas.');
      const plan=planCode?await tx.plan.findUnique({where:{code:planCode}}):null;
      if(planCode&&(!plan||!plan.isActive))throw new BadRequestException('Plano inválido ou indisponível.');
      const existing=await tx.tenant.findFirst({where:{memberships:{some:{userId,role:'OWNER'}},integrations:{path:['onboarding','requestId'],equals:input.requestId}}});
      if(existing)return existing;
      if(await tx.membership.count({where:{userId,role:'OWNER'}})>=25)throw new BadRequestException('Limite de empresas atingido. Entre em contato com a administração.');
      const base=input.name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,50)||'empresa';
      const chosenModules=Array.isArray(input.modules)?sanitizeModules(input.modules):null;
      if(chosenModules&&chosenModules.length!==new Set(input.modules).size)throw new BadRequestException('Módulo inválido.');
      const entitlementSnapshot=chosenModules?entitlementsForModules(chosenModules,input.segmentId,plan?.limits as any,typeof input.aiEnabled==='boolean'?input.aiEnabled:undefined):entitlementsForSegment(plan?.limits as any,input.segmentId);
      const tenant=await tx.tenant.create({data:{name:input.name.trim(),slug:base+'-'+randomBytes(5).toString('hex'),...(plan?{planId:plan.id}:{}),...(entitlementSnapshot?{entitlements:entitlementSnapshot as any}:{})}});
      await tx.membership.create({data:{tenantId:tenant.id,userId,role:'OWNER'}});
      await provisionCompany(tx,tenant,userId,input.segmentId,input.requestId,platforms.map((p:string)=>p.trim()));
      const members=Array.isArray(input.members)?input.members.slice(0,20):[];
      for(const member of members){
        const email=String(member?.email||'').trim().toLowerCase();
        if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))continue;
        const role=['ADMIN','MANAGER','AGENT'].includes(member?.role)?member.role:'AGENT';
        const memberModules=Array.isArray(member?.modules)?sanitizeModules(member.modules):(chosenModules||modulesForSegment(input.segmentId));
        let person=await tx.user.findUnique({where:{email}});
        if(!person){const tp=generateTemporaryPassword();person=await tx.user.create({data:{name:String(member?.name||email.split('@')[0]).slice(0,100),email,passwordHash:await hash(tp,12),mustChangePassword:true}});createdMembers.push({email,temporaryPassword:tp});}
        else if(!person.isActive){const tp=generateTemporaryPassword();await tx.user.update({where:{id:person.id},data:{isActive:true,mustChangePassword:true,passwordHash:await hash(tp,12),authVersion:{increment:1}}});createdMembers.push({email,temporaryPassword:tp});}
        else createdMembers.push({email,linkedExisting:true});
        await tx.membership.upsert({where:{tenantId_userId:{tenantId:tenant.id,userId:person.id}},create:{tenantId:tenant.id,userId:person.id,role:role as MembershipRole,modules:memberModules,isActive:true},update:{role:role as MembershipRole,modules:memberModules,isActive:true}});
      }
      await tx.auditLog.create({data:{tenantId:tenant.id,userId,action:'company.created',entityType:'tenant',entityId:tenant.id,details:{segmentId:input.segmentId}}});
      return tenant;
    });
    const session=await this.companySession(userId,tenant.id);
    return createdMembers.length?{...session,createdMembers}:session;
  }

  private isUniqueViolation(error: unknown): boolean {
    return typeof error === "object" && error !== null && "code" in error &&
      (error as { code?: string }).code === "P2002";
  }
}
