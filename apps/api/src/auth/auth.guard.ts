import {assertProductRoute} from './product-scope';
import {administrative,effectiveModules,routeModules,patternModules} from './module-policy';
import {allowedModulesOf} from './entitlements';
import {effectiveSegmentId,segmentRouteDenial} from './segment-policy';
import {segmentIdFromIntegrations} from '../operations/business-templates';
import { CanActivate, ExecutionContext, Injectable, ForbiddenException, UnauthorizedException, SetMetadata } from "@nestjs/common";

export const PUBLIC_ROUTE = "public_route";
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../prisma/prisma.service";
import { AuthPayload } from "./auth.types";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = typeof (context as any).getHandler === "function" ? (context as any).getHandler() : undefined;
    if (handler && Reflect.getMetadata(PUBLIC_ROUTE, handler) === true) return true;
    const request = context.switchToHttp().getRequest();
    const authorization = request.headers?.authorization;
    let token: string | undefined;
    if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
      token = authorization.slice(7);
    } else {
      // SSO por cookie no domínio-pai (.vexorasuite.com.br): permite abrir o
      // Traffic Manager (subdomínio) já autenticado, sem token na URL.
      const cookieHeader = request.headers?.cookie;
      if (typeof cookieHeader === "string") {
        const entry = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith("vexora_session="));
        if (entry) token = decodeURIComponent(entry.slice("vexora_session=".length));
      }
    }
    if (!token) {
      throw new UnauthorizedException("Token de acesso obrigatório.");
    }

    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
      throw new UnauthorizedException("Autenticação não configurada.");
    }

    let payload: AuthPayload;
    try {
      payload = await this.jwt.verifyAsync<AuthPayload>(token, { secret });
    } catch {
      throw new UnauthorizedException("Token inválido ou expirado.");
    }

    if (!payload.sub || !payload.tenantId || !payload.tenantSlug) {
      throw new UnauthorizedException("Token inválido.");
    }

    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: payload.sub,
        tenantId: payload.tenantId,
        tenant: { status: "ACTIVE" },
        isActive: true, user: { isActive: true },
      },
      select: { role: true, modules:true,deniedModules:true,authVersion:true,user:{select:{isPlatformAdmin:true,mustChangePassword:true,authVersion:true}},tenant:{select:{slug:true,kind:true,integrations:true,entitlements:true}} },
    });

    if (!membership) {
      throw new UnauthorizedException("Acesso à empresa revogado.");
    }
    if (membership.tenant.slug !== payload.tenantSlug) {
      throw new UnauthorizedException("Token inválido para esta empresa.");
    }

    // A versão efetiva soma a versão global da conta com a versão da membership.
    // Assim, trocar senha invalida todas as sessões, mas sair de uma empresa não afeta as outras.
    const effectiveVersion = (membership.user?.authVersion ?? 0) + (membership.authVersion ?? 0);
    if ((payload.sessionVersion ?? 0) !== effectiveVersion) throw new UnauthorizedException("Sua sessão foi encerrada. Entre novamente.");
    // Membros não-admin do workspace PLATFORM (ex.: atendentes internos da Véxora) usam o aplicativo
    // normalmente, com os mesmos limites de papel, setores e módulos de qualquer membro. As superfícies
    // administrativas verificam isPlatformAdmin individualmente (planos, e-mail, reset, etc.).
    const path=String(request.path||"").replace(/^\/api\//,"").replace(/^\//,"").split("?")[0]||"";
    if(membership.user?.mustChangePassword&&!["auth/me","auth/change-password"].includes(path))throw new ForbiddenException("Altere sua senha temporária para continuar.");
    const departments=administrative(membership.role)?[]:await this.prisma.departmentMember.findMany({where:{tenantId:payload.tenantId,userId:payload.sub,department:{isActive:true}},select:{department:{select:{id:true,modules:true,isActive:true}}}});
    // Teto da empresa: os módulos contratados (entitlements) limitam todos os papéis, inclusive OWNER/ADMIN.
    const tenantModules=allowedModulesOf(membership.tenant?.kind||"CLIENT", membership.tenant?.entitlements);
    const effective=effectiveModules(membership.role,membership.modules||[],departments.map(d=>d.department),patternModules(membership.tenant?.integrations,payload.sub,departments.map(d=>d.department.id)),membership.deniedModules||[]).filter(m=>tenantModules.includes(m));
    const allowedModules=effective;
    const needed=typeof request.path==='string'?routeModules(request.path,request.method||'GET'):[];
    const agencyOnly=/^(?:studio(?:\/|$)|api\/(?:traffic|creatives|instagram)(?:\/|$))/.test(path)&&!/^api\/traffic\/webhooks(?:\/|$)/.test(path);
    if(agencyOnly&&membership.tenant?.kind!=="PLATFORM")throw new ForbiddenException('Studio e Traffic são exclusivos da agência Véxora.');
    if(needed.length&&!needed.some(m=>allowedModules.includes(m)))throw new ForbiddenException('Este módulo não está habilitado para seu perfil e departamento.');
    assertProductRoute(path,request.method||'GET');
    // Isolamento por segmento escolar: SCHOOL é compartilhado, mas endpoint
    // exclusivo do outro segmento (turma/prova/InfinitePay x plano
    // individual/catálogo de música/Asaas) é negado no backend, não só no menu.
    if(!membership.user?.isPlatformAdmin){
      const segmentId=effectiveSegmentId(segmentIdFromIntegrations(membership.tenant?.integrations),tenantModules);
      const denial=segmentRouteDenial(segmentId,{path,method:request.method||'GET',recordKind:request.body?.kind,pairedAttendance:request.body?.paired,financeProvider:request.query?.provider});
      if(denial)throw new ForbiddenException(denial);
    }
    request.user = { ...payload, role: membership.role, isPlatformAdmin:membership.user?.isPlatformAdmin===true,mustChangePassword:membership.user?.mustChangePassword===true, allowedModules, segmentId:effectiveSegmentId(segmentIdFromIntegrations(membership.tenant?.integrations),tenantModules), departmentIds:departments.map(d=>d.department.id) };
    return true;
  }
}

