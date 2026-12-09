import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { assertPublicHttpsUrl } from "../../common/fetch-guarded";
import { hasNoEntitlementRestrictions, resolveEntitlements } from "../../auth/entitlements";
import {
  BROWSER_TASK_LIMITS,
  canTransition,
  cleanBrowserUrl,
  cleanObjective,
  type BrowserTaskStatus,
} from "./browser-task-policy";

export type BrowserTaskActor = { sub: string; tenantId: string; role: string };

/**
 * Acesso segue o padrão Studio: a rota vive sob `studio/` (módulo MARKETING no
 * AuthGuard) e aqui reforçamos — agência PLATFORM sempre pode; empresa cliente
 * só com MARKETING contratado (snapshot materializado). Legado sem snapshot
 * mantém a regra global de acesso total já vigente no produto.
 */
export function browserAgentAllowed(kind: string, entitlements: unknown): boolean {
  if (kind === "PLATFORM") return true;
  if (hasNoEntitlementRestrictions(entitlements)) return true;
  return resolveEntitlements(entitlements).modules.includes("MARKETING");
}

@Injectable()
export class BrowserTasksService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAccess(actor: BrowserTaskActor): Promise<void> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: actor.tenantId },
      select: { kind: true, entitlements: true },
    });
    if (!tenant || !browserAgentAllowed(tenant.kind, tenant.entitlements))
      throw new ForbiddenException(
        "O agente de navegador está disponível para a agência Véxora ou empresas com o módulo Studio/Marketing contratado.",
      );
  }

  async create(actor: BrowserTaskActor, body: Record<string, unknown>) {
    await this.assertAccess(actor);
    let objective: string;
    let url: string;
    try {
      objective = cleanObjective(body.objective);
      url = cleanBrowserUrl(body.url);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "Dados inválidos.");
    }
    // Guarda SSRF compartilhado: HTTPS público, sem loopback/RFC1918/CGNAT.
    await assertPublicHttpsUrl(url);
    return this.prisma.browserTask.create({
      data: { tenantId: actor.tenantId, createdById: actor.sub, objective, url, status: "QUEUED" },
    });
  }

  async list(actor: BrowserTaskActor) {
    await this.assertAccess(actor);
    const tasks = await this.prisma.browserTask.findMany({
      where: { tenantId: actor.tenantId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return { tasks };
  }

  private async transition(
    actor: BrowserTaskActor,
    id: string,
    to: BrowserTaskStatus,
    data: Record<string, unknown>,
  ) {
    await this.assertAccess(actor);
    const task = await this.prisma.browserTask.findFirst({
      where: { id, tenantId: actor.tenantId },
      select: { id: true, status: true },
    });
    if (!task) throw new NotFoundException("Tarefa de navegação não encontrada nesta empresa.");
    if (!canTransition(task.status, to))
      throw new ConflictException(`Não é possível mover a tarefa de ${task.status} para ${to}.`);
    // Update condicional no status lido: corrida com o worker não sobrescreve.
    const updated = await this.prisma.browserTask.updateMany({
      where: { id: task.id, tenantId: actor.tenantId, status: task.status },
      data: { status: to, ...data },
    });
    if (updated.count !== 1) throw new ConflictException("A tarefa mudou de estado; recarregue a fila.");
    return this.prisma.browserTask.findFirstOrThrow({ where: { id: task.id, tenantId: actor.tenantId } });
  }

  cancel(actor: BrowserTaskActor, id: string) {
    return this.transition(actor, id, "CANCELLED", {
      finishedAt: new Date(),
      lockedBy: null,
      lockedAt: null,
    });
  }

  /**
   * Aprovar-continuar: registra quem aprovou e devolve para a fila. A aprovação
   * autoriza somente concluir a LEITURA do conteúdo visível; o worker continua
   * proibido de submeter formulário, logar, resolver CAPTCHA, publicar ou comprar.
   */
  approve(actor: BrowserTaskActor, id: string, body: Record<string, unknown>) {
    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, BROWSER_TASK_LIMITS.approvalNoteMax) : "";
    return this.transition(actor, id, "QUEUED", {
      approvedById: actor.sub,
      approvedAt: new Date(),
      approvalNote: note || null,
      error: null,
      finishedAt: null,
    });
  }
}
