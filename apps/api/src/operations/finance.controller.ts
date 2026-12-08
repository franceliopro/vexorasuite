import { Body, Controller, Delete, ForbiddenException, Get, NotImplementedException, Param, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../auth/auth.guard";
import { AuthenticatedRequest } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { AsaasService } from "./asaas.service";
import { PaymentRecordsService } from "./payment-records.service";
import { InfinitePayFinanceService } from "./infinite-pay-finance.service";
import { FinanceProvidersService } from "./finance-providers.service";
import { StripeService } from "./stripe.service";
import { FINANCE_PROVIDER_DEFINITIONS } from "./finance-provider-capabilities";
import { canonicalPaymentProvider, paymentProviderAliases, type PaymentProvider } from "./payment-providers";

const PAID = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "PAID"]);
const EXCLUDED = new Set(["REFUNDED", "CANCELLED", "DELETED"]);
const money = (value: unknown) => Number(value || 0);
const assertFinanceAdmin = (role: string | undefined) => {
  if (!role || !["OWNER", "ADMIN"].includes(role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
};
const parsePage = (offsetRaw?: string, limitRaw?: string) => {
  const offset = offsetRaw === undefined ? 0 : Number(offsetRaw);
  const limit = limitRaw === undefined ? 50 : Number(limitRaw);
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new ForbiddenException("Paginação inválida.");
  return { offset, limit };
};
const providerOf = (raw: unknown): PaymentProvider => {
  const provider = canonicalPaymentProvider(raw);
  if (!provider) throw new ForbiddenException("Provedor financeiro inválido.");
  return provider;
};
const validDate = (value: string | undefined) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

@Controller("finance")
@UseGuards(AuthGuard)
export class FinanceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly asaas: AsaasService,
    private readonly payments: PaymentRecordsService,
    private readonly providers: FinanceProvidersService,
    private readonly stripe: StripeService,
    private readonly infinitePayFinance: InfinitePayFinanceService,
  ) {}

  private async assertProvider(req: AuthenticatedRequest, provider: PaymentProvider) {
    await this.providers.assertContracted(req.user.tenantId, provider);
  }
  private async assertAsaas(req: AuthenticatedRequest) { await this.assertProvider(req, "ASAAS"); }

  @Get("executive")
  async executive(@Req() req:AuthenticatedRequest,@Query("months") raw?:string,@Query("from") from?:string,@Query("to") to?:string,@Query("all") all?:string){
    if(!["OWNER","ADMIN"].includes(req.user.role))throw new ForbiddenException("Acesso financeiro restrito à administração.");
    const months=raw===undefined?6:Number(raw);
    if(![1,3,6,12].includes(months))throw new ForbiddenException("Período inválido.");
    const valid=(s:string|undefined)=>!!s&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s));
    if(all!=="true"&&(from||to)&&(!valid(from)||!valid(to)||from!>to!))throw new ForbiddenException("Intervalo inválido.");
    await this.assertAsaas(req);return this.asaas.executiveDashboard(req.user.tenantId,months,all==="true"?undefined:from,all==="true"?undefined:to,all==="true");
  }

  @Get("debts")
  async debts(@Req() req:AuthenticatedRequest,@Query("document") document?:string){
    if(!["OWNER","ADMIN"].includes(req.user.role))throw new ForbiddenException("Consulta financeira restrita à administração.");
    await this.assertAsaas(req);return this.asaas.debtsByDocument(req.user.tenantId,document||"");
  }

  @Get("listings")
  async listings(@Req() req:AuthenticatedRequest,@Query("kind") kind?:string,@Query("offset") offsetRaw?:string,@Query("limit") limitRaw?:string){
    if(!["OWNER","ADMIN"].includes(req.user.role))throw new ForbiddenException("Acesso financeiro restrito à administração.");
    if(kind!=="subscriptions"&&kind!=="detached")throw new ForbiddenException("Tipo de listagem inválido.");
    const offset=offsetRaw===undefined?0:Number(offsetRaw),limit=limitRaw===undefined?50:Number(limitRaw);
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new ForbiddenException("Paginação inválida.");
    await this.assertAsaas(req);return this.asaas.financeListings(req.user.tenantId,kind,offset,limit);
  }

  @Get("catalog")
  async catalog(@Req() req:AuthenticatedRequest,@Query("offset") offsetRaw?:string,@Query("limit") limitRaw?:string){
    if(!["OWNER","ADMIN"].includes(req.user.role))throw new ForbiddenException("Acesso financeiro restrito à administração.");
    const offset=offsetRaw===undefined?0:Number(offsetRaw),limit=limitRaw===undefined?50:Number(limitRaw);
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new ForbiddenException("Paginação inválida.");
    await this.assertAsaas(req);return this.asaas.listCatalog(req.user.tenantId,offset,limit);
  }

  @Get("portfolio")
  async portfolio(@Req() req: AuthenticatedRequest, @Query("status") status?: string, @Query("dueFrom") dueFrom?: string, @Query("dueTo") dueTo?: string, @Query("offset") offsetRaw?: string, @Query("limit") limitRaw?: string) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    const offset = offsetRaw === undefined ? 0 : Number(offsetRaw);
    const limit = limitRaw === undefined ? 50 : Number(limitRaw);
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new ForbiddenException("Paginação inválida.");
    await this.assertAsaas(req);return this.asaas.listPortfolio(req.user.tenantId, { status, dueFrom, dueTo, offset, limit });
  }

  @Get("dashboard")
  async dashboard(@Req() req: AuthenticatedRequest, @Query("months") period?: string, @Query("from") start?: string, @Query("to") end?: string, @Query("all") all?: string, @Query("provider") providerRaw?: string) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    const contractedProvider = await this.providers.contractedProvider(req.user.tenantId);
    const requestedProvider = providerRaw || contractedProvider;
    let providerFilter: { in: string[] } | undefined;
    if (requestedProvider.toLowerCase() === "all") {
      providerFilter = { in: paymentProviderAliases(contractedProvider) };
    } else {
      const canonical = canonicalPaymentProvider(requestedProvider);
      if (!canonical) throw new ForbiddenException("Provedor financeiro inválido.");
      await this.assertProvider(req, canonical);
      providerFilter = { in: paymentProviderAliases(canonical) };
    }
    const months = [1, 2, 3, 6, 12].includes(Number(period)) ? Number(period) : 1;
    const now = new Date();
    const validDate = (s: string | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
    if ((start || end) && (!validDate(start) || !validDate(end) || start! > end!)) throw new ForbiddenException("Informe datas inicial e final válidas.");
    const from = all === "true" ? new Date("2000-01-01T00:00:00.000Z") : start ? new Date(start + "T00:00:00.000Z") : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + 1, 1));
    const until = end ? new Date(end + "T23:59:59.999Z") : now;
    if (all !== "true" && until.getTime() - from.getTime() > 366 * 86400000) throw new ForbiddenException("Selecione um intervalo de até 366 dias.");
    const bucketCount = all === "true" ? Math.max(1, now.getUTCFullYear() - 2000 + 1) : start ? Math.min(13, (until.getUTCFullYear() - from.getUTCFullYear()) * 12 + until.getUTCMonth() - from.getUTCMonth() + 1) : months;
    const payments = await this.prisma.payment.findMany({
      where: { tenantId: req.user.tenantId, createdAt: { gte: from, lte: until }, ...(providerFilter ? { provider: providerFilter } : {}) },
      select: { id: true, amount: true, status: true, environment: true, createdAt: true, contactId: true },
      orderBy: { createdAt: "desc" },
      take: 10000,
    });
    const eligible = payments.filter(p => !EXCLUDED.has(p.status.toUpperCase()));
    const totals = { billed: 0, paid: 0, open: 0, count: eligible.length, overdueCount: 0 };
    const buckets = Array.from({ length: bucketCount }, (_, i) => {
      const date = new Date(Date.UTC(from.getUTCFullYear() + (all === "true" ? i : 0), all === "true" ? 0 : from.getUTCMonth() + i, 1));
      return { month: date.toISOString().slice(0, 7), billed: 0, paid: 0, open: 0 };
    });
    for (const p of eligible) {
      const amount = money(p.amount);
      const paid = PAID.has(p.status.toUpperCase());
      const month = all === "true" ? p.createdAt.getUTCFullYear() + "-01" : p.createdAt.toISOString().slice(0, 7);
      const bucket = buckets.find(b => b.month === month);
      totals.billed += amount;
      if (paid) totals.paid += amount; else totals.open += amount;
      if (bucket) { bucket.billed += amount; if (paid) bucket.paid += amount; else bucket.open += amount; }
    }
    const outstandingByContact = new Map<string, { count: number; amount: number }>();
    for (const p of eligible.filter(p => !PAID.has(p.status.toUpperCase()))) {
      const previous = outstandingByContact.get(p.contactId) || { count: 0, amount: 0 };
      outstandingByContact.set(p.contactId, { count: previous.count + 1, amount: previous.amount + money(p.amount) });
    }
    return {
      source: "LOCAL_PAYMENT_RECORDS", partial: payments.length === 10000,
      caveat: "Indicadores calculados somente sobre pagamentos registrados nesta empresa. Não representam saldo nem a carteira completa do provedor contratado; vencimento e inadimplência exigem conciliação das cobranças.",
      environment: [...new Set(payments.map(p => p.environment))],
      months: bucketCount, from: from.toISOString().slice(0,10), to: until.toISOString().slice(0,10), totals, series: buckets, outstandingContacts: outstandingByContact.size,
      collectionRate: totals.billed > 0 ? Math.round(totals.paid / totals.billed * 1000) / 10 : null,
    };
  }

  @Get("services")
  async services(@Req() req: AuthenticatedRequest) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    await this.assertAsaas(req);return this.asaas.listServices(req.user.tenantId);
  }

  @Post("services")
  async createService(@Req() req: AuthenticatedRequest, @Body() body: { name?: unknown; value?: unknown }) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    await this.assertAsaas(req);return this.asaas.createService(req.user.tenantId, body || {}, req.user.sub);
  }

  @Delete("services/:serviceId")
  async deleteService(@Req() req: AuthenticatedRequest, @Param("serviceId") serviceId: string) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    await this.assertAsaas(req);return this.asaas.deleteService(req.user.tenantId, serviceId);
  }

  @Get("customer-lookup")
  async customerLookup(@Req() req: AuthenticatedRequest, @Query("document") document?: string) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    await this.assertAsaas(req);return this.asaas.customerLookup(req.user.tenantId, document || "");
  }

  @Get("customer-search")
  async customerSearch(@Req() req: AuthenticatedRequest, @Query("q") query?: string) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    await this.assertAsaas(req);return this.asaas.customerSearch(req.user.tenantId, query || "");
  }

  @Post("subscriptions")
  async createSubscription(@Req() req: AuthenticatedRequest, @Body() body: { contactId?: unknown; customerId?: unknown; document?: unknown; customerName?: unknown; customerEmail?: unknown; customerPhone?: unknown; catalogItemId?: unknown; service?: unknown; value?: unknown; cycle?: unknown; nextDueDate?: unknown; endDate?: unknown; billingType?: unknown }) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    await this.assertAsaas(req);return this.asaas.createSubscription(req.user.tenantId, { ...(body || {}), userId: req.user.sub });
  }

  @Delete("subscriptions/:subscriptionId")
  async removeSubscription(@Req() req: AuthenticatedRequest, @Param("subscriptionId") subscriptionId: string) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    await this.assertAsaas(req);return this.asaas.removeSubscription(req.user.tenantId, subscriptionId, req.user.sub);
  }

  @Delete("customers/:customerId")
  async removeCustomer(@Req() req: AuthenticatedRequest, @Param("customerId") customerId: string) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    await this.assertAsaas(req);return this.asaas.removeCustomer(req.user.tenantId, customerId, req.user.sub);
  }

  /** Registro local para Stripe/InfinitePay. Asaas continua no fluxo existente. */
  @Post("payments")
  createPaymentRecord(@Req() req: AuthenticatedRequest, @Body() body: {
    provider?: unknown; contactId?: unknown; conversationId?: unknown; amount?: unknown; description?: unknown;
  }) {
    if (!["OWNER", "ADMIN"].includes(req.user.role)) throw new ForbiddenException("Acesso financeiro restrito à administração.");
    return this.payments.create(req.user.tenantId, req.user.sub, body || {});
  }

  /** Superfície genérica: cada resposta declara origem, ambiente e limitações; configuração não prova conexão. */
  @Get("providers")
  listProviders(@Req() req: AuthenticatedRequest) {
    assertFinanceAdmin(req.user.role);
    return this.providers.list(req.user.tenantId);
  }

  @Get("providers/:provider")
  describeProvider(@Req() req: AuthenticatedRequest, @Param("provider") providerRaw: string) {
    assertFinanceAdmin(req.user.role);
    return this.providers.describe(req.user.tenantId, providerRaw);
  }

  /** Catálogo único: a empresa escolhe qual sistema financeiro atende seus itens. */
  @Get("catalog-provider")
  catalogProvider(@Req() req: AuthenticatedRequest) {
    assertFinanceAdmin(req.user.role);
    return this.providers.catalogProvider(req.user.tenantId);
  }

  @Put("catalog-provider")
  async selectCatalogProvider(@Req() req: AuthenticatedRequest, @Body() body: { provider?: unknown }) {
    assertFinanceAdmin(req.user.role);
    return this.providers.selectCatalogProvider(req.user.tenantId, body?.provider);
  }

  @Get(":provider/capabilities")
  providerCapabilities(@Req() req: AuthenticatedRequest, @Param("provider") providerRaw: string) {
    return this.describeProvider(req, providerRaw);
  }

  private dateRange(periodRaw?: string, start?: string, end?: string, all?: string) {
    const months = periodRaw === undefined ? 6 : Number(periodRaw);
    if (![1, 2, 3, 6, 12].includes(months)) throw new ForbiddenException("Período inválido.");
    if ((start || end) && (!validDate(start) || !validDate(end) || start! > end!)) throw new ForbiddenException("Informe datas inicial e final válidas.");
    const now = new Date();
    const from = all === "true" ? new Date("2000-01-01T00:00:00.000Z") : start ? new Date(start + "T00:00:00.000Z") : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + 1, 1));
    const until = end ? new Date(end + "T23:59:59.999Z") : now;
    if (all !== "true" && until.getTime() - from.getTime() > 366 * 86400000) throw new ForbiddenException("Selecione um intervalo de até 366 dias.");
    const bucketCount = all === "true" ? Math.max(1, now.getUTCFullYear() - 2000 + 1) : start ? Math.min(13, (until.getUTCFullYear() - from.getUTCFullYear()) * 12 + until.getUTCMonth() - from.getUTCMonth() + 1) : months;
    return { from, until, months: bucketCount, allTime: all === "true" };
  }

  private unsupported(provider: PaymentProvider, operation: string): never {
    const definition = FINANCE_PROVIDER_DEFINITIONS[provider];
    throw new NotImplementedException(`${operation} não está disponível para ${definition.label} nesta integração. ${definition.limitations.join(" ")}`);
  }

  private stripeOffset(offsetRaw?: string) {
    const { offset } = parsePage(offsetRaw, "50");
    if (offset !== 0) throw new ForbiddenException("A Stripe não oferece paginação por offset; use os filtros próprios da Stripe.");
  }

  @Get(":provider/dashboard")
  async providerDashboard(@Req() req: AuthenticatedRequest, @Param("provider") providerRaw: string, @Query("months") monthsRaw?: string, @Query("from") from?: string, @Query("to") to?: string, @Query("all") all?: string) {
    assertFinanceAdmin(req.user.role);
    const provider = providerOf(providerRaw);
    await this.assertProvider(req, provider);
    if (provider === "ASAAS") {
      const range = this.dateRange(monthsRaw, from, to, all);
      const data = await this.asaas.executiveDashboard(req.user.tenantId, range.months, range.allTime ? undefined : range.from.toISOString().slice(0, 10), range.allTime ? undefined : range.until.toISOString().slice(0, 10), range.allTime);
      return { ...data, provider: "ASAAS", source: "PROVIDER_LIVE" };
    }
    if (provider === "STRIPE") {
      if (from || to || all === "true") throw new ForbiddenException("O dashboard da Stripe aceita apenas o filtro por meses.");
      return this.stripe.financeDashboard(req.user.tenantId, monthsRaw === undefined ? 6 : Number(monthsRaw));
    }
    const range = this.dateRange(monthsRaw, from, to, all);
    return this.infinitePayFinance.dashboard(req.user.tenantId, range);
  }

  @Get(":provider/charges")
  async providerCharges(@Req() req: AuthenticatedRequest, @Param("provider") providerRaw: string, @Query("status") status?: string, @Query("dueFrom") dueFrom?: string, @Query("dueTo") dueTo?: string, @Query("offset") offsetRaw?: string, @Query("limit") limitRaw?: string) {
    assertFinanceAdmin(req.user.role);
    const provider = providerOf(providerRaw);
    await this.assertProvider(req, provider);
    const { offset, limit } = parsePage(offsetRaw, limitRaw);
    if (provider === "ASAAS") {
      const data = await this.asaas.listPortfolio(req.user.tenantId, { status, dueFrom, dueTo, offset, limit });
      return { ...data, provider: "ASAAS", source: "PROVIDER_LIVE" };
    }
    if (provider === "STRIPE") {
      this.stripeOffset(offsetRaw);
      return this.stripe.listFinanceCharges(req.user.tenantId, limit);
    }
    return this.infinitePayFinance.listCharges(req.user.tenantId, { offset, limit });
  }

  @Get(":provider/customers")
  async providerCustomers(@Req() req: AuthenticatedRequest, @Param("provider") providerRaw: string, @Query("offset") offsetRaw?: string, @Query("limit") limitRaw?: string) {
    assertFinanceAdmin(req.user.role);
    const provider = providerOf(providerRaw);
    await this.assertProvider(req, provider);
    const { offset, limit } = parsePage(offsetRaw, limitRaw);
    if (provider === "ASAAS") return this.asaas.listFinanceCustomers(req.user.tenantId, offset, limit);
    if (provider === "STRIPE") {
      this.stripeOffset(offsetRaw);
      return this.stripe.listFinanceCustomers(req.user.tenantId, limit);
    }
    return this.infinitePayFinance.listCustomers(req.user.tenantId, { offset, limit });
  }

  @Get(":provider/catalog")
  async providerCatalog(@Req() req: AuthenticatedRequest, @Param("provider") providerRaw: string, @Query("offset") offsetRaw?: string, @Query("limit") limitRaw?: string) {
    assertFinanceAdmin(req.user.role);
    const provider = providerOf(providerRaw);
    await this.assertProvider(req, provider);
    const { offset, limit } = parsePage(offsetRaw, limitRaw);
    if (provider === "ASAAS") {
      const data = await this.asaas.listCatalog(req.user.tenantId, offset, limit);
      return { ...data, provider: "ASAAS", source: "PROVIDER_LIVE" };
    }
    if (provider === "STRIPE") {
      this.stripeOffset(offsetRaw);
      return this.stripe.listFinanceCatalog(req.user.tenantId, limit);
    }
    return this.infinitePayFinance.listCatalog(req.user.tenantId, { offset, limit });
  }

  @Get(":provider/subscriptions")
  async providerSubscriptions(@Req() req: AuthenticatedRequest, @Param("provider") providerRaw: string, @Query("offset") offsetRaw?: string, @Query("limit") limitRaw?: string) {
    assertFinanceAdmin(req.user.role);
    const provider = providerOf(providerRaw);
    await this.assertProvider(req, provider);
    if (!FINANCE_PROVIDER_DEFINITIONS[provider].capabilities.subscriptions) this.unsupported(provider, "Assinaturas");
    const { offset, limit } = parsePage(offsetRaw, limitRaw);
    if (provider === "ASAAS") {
      const data = await this.asaas.financeListings(req.user.tenantId, "subscriptions", offset, limit);
      return { ...data, source: "PROVIDER_LIVE" };
    }
    this.stripeOffset(offsetRaw);
    return this.stripe.listFinanceSubscriptions(req.user.tenantId, limit);
  }

  /** Estorno é uma operação externa real: exige confirmação explícita e só afirma execução após resposta da Stripe. */
  @Post(":provider/refunds")
  async providerRefund(@Req() req: AuthenticatedRequest, @Param("provider") providerRaw: string, @Body() body: { paymentIntentId?: unknown; confirm?: unknown }) {
    assertFinanceAdmin(req.user.role);
    const provider = providerOf(providerRaw);
    await this.assertProvider(req, provider);
    if (!FINANCE_PROVIDER_DEFINITIONS[provider].capabilities.refunds) this.unsupported(provider, "Estorno");
    const paymentIntentId = typeof body?.paymentIntentId === "string" ? body.paymentIntentId.trim() : "";
    if (body?.confirm !== true) throw new ForbiddenException("Confirme explicitamente o estorno antes de executar a operação.");
    return this.stripe.refundFinanceCharge(req.user.tenantId, paymentIntentId, req.user.sub);
  }
}
