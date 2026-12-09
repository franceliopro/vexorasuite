import { Body, Controller, ForbiddenException, Get, Param, Post, Put, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../auth/auth.guard";
import { AuthenticatedRequest } from "../auth/auth.types";
import { AsaasService } from "./asaas.service";
import { FinanceProvidersService } from "./finance-providers.service";

@Controller("integrations/asaas")
@UseGuards(AuthGuard)
export class AsaasController {
  constructor(private readonly asaas: AsaasService, private readonly financeProviders: FinanceProvidersService) {}

  /** Deny-by-default: Asaas só existe para empresa com Asaas contratado. */
  private async assertAsaasContracted(request: AuthenticatedRequest) {
    await this.financeProviders.assertContracted(request.user.tenantId, "ASAAS");
  }

  @Post("test-connection")
  async testConnection(@Req() request: AuthenticatedRequest) {
    if (!["OWNER", "ADMIN"].includes(request.user.role)) throw new ForbiddenException("Somente o proprietário ou administrador pode testar a conexão Asaas.");
    await this.assertAsaasContracted(request);
    return this.asaas.testConnection(request.user.tenantId);
  }

  @Post("customers/sync")
  async syncCustomers(@Req() request: AuthenticatedRequest) {
    if (!["OWNER", "ADMIN"].includes(request.user.role)) throw new ForbiddenException("Somente o proprietário ou administrador pode sincronizar clientes do Asaas.");
    await this.assertAsaasContracted(request);
    return this.asaas.syncCustomers(request.user.tenantId);
  }

  @Post("customers/sync-students")
  async syncCustomersAsStudents(@Req() request: AuthenticatedRequest) {
    if (!["OWNER", "ADMIN"].includes(request.user.role)) throw new ForbiddenException("Somente o proprietário ou administrador pode importar clientes do Asaas como alunos.");
    await this.assertAsaasContracted(request);
    return this.asaas.syncCustomersAsStudents(request.user.tenantId, request.user.sub);
  }

  @Post("enrollments/:enrollmentId/subscription")
  async createEnrollmentSubscription(
    @Req() request: AuthenticatedRequest,
    @Param("enrollmentId") enrollmentId: string,
    @Body() body: { value?: unknown; cycle?: unknown; nextDueDate?: unknown; endDate?: unknown; billingType?: unknown },
  ) {
    if (!["OWNER", "ADMIN"].includes(request.user.role)) throw new ForbiddenException("Somente o proprietário ou administrador pode criar assinatura de matrícula.");
    await this.assertAsaasContracted(request);
    return this.asaas.createEnrollmentSubscription(request.user.tenantId, enrollmentId, body || {}, request.user.sub);
  }

  @Get()
  async getSettings(@Req() request: AuthenticatedRequest) {
    await this.assertAsaasContracted(request);
    return this.asaas.publicSettings(request.user.tenantId);
  }

  @Put()
  async saveSettings(@Req() request: AuthenticatedRequest, @Body() input: { enabled?: unknown; sandbox?: unknown; apiKey?: unknown; webhookToken?: unknown }) {
    if (!["OWNER", "ADMIN"].includes(request.user.role)) throw new ForbiddenException("Somente o proprietário ou administrador pode configurar a integração financeira.");
    await this.assertAsaasContracted(request);
    return this.asaas.saveSettings(request.user.tenantId, input);
  }
}
