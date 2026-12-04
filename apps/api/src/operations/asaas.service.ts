import { documentDigits } from "../common/documents";
import { mutateTenantSetting } from "../prisma/tenant-settings";
import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "../generated/prisma/client";
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";

type AsaasSettings = { enabled?: boolean; sandbox?: boolean; apiKey?: string; encryptedApiKey?: string; encryptedWebhookToken?: string };
type AsaasDebt = { id: string; value: number; dueDate: string; status: string; description: string; invoiceUrl?: string | null; bankSlipUrl?: string | null };

/** Categoria reservada no CatalogItem para produtos de sistemas de pagamento (Asaas, InfinitePay). */
const PAYMENT_CATEGORY = "ASAAS";
/** Itens cadastrados antes do default de categoria ficaram com NULL ou string vazia. */
const PAYMENT_CATEGORY_FILTER = [{ category: PAYMENT_CATEGORY }, { category: null }, { category: "" }];
const CATALOG_ITEM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Estados em que o contrato assinado já foi confirmado pelo Documenso. */
const SIGNED_SUBMISSION_STATUSES = ["SIGNED_CONFIRMED", "GENERATED", "COMPLETED", "DELIVERY_FAILED"];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const validIsoDate = (value: unknown): value is string => typeof value === "string" && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function mergedCustomerMetadata(customer: Record<string, string | null>): Record<string, string | null> { return { ...customer }; }

@Injectable()
export class AsaasService {
  private readonly logger = new Logger(AsaasService.name);
  constructor(private readonly prisma: PrismaService) {}
  private async auditCustomerSync(tenantId: string, contactId: string, action: string, details: Prisma.InputJsonObject) {
    await this.prisma.auditLog.create({ data: { tenantId, action, entityType: "contact", entityId: contactId, details } });
  }

  private encryptionKey(): Buffer {
    const secret = process.env.INTEGRATION_ENCRYPTION_KEY || process.env.JWT_ACCESS_SECRET;
    if (!secret) throw new ServiceUnavailableException("Configure JWT_ACCESS_SECRET ou INTEGRATION_ENCRYPTION_KEY antes de salvar credenciais.");
    return createHash("sha256").update(secret).digest();
  }

  private encrypt(value: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.encryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return ["v1", iv.toString("hex"), cipher.getAuthTag().toString("hex"), encrypted.toString("hex")].join(":");
  }

  private decrypt(value: string): string {
    const [version, iv, tag, encrypted] = value.split(":");
    if (version !== "v1" || !iv || !tag || !encrypted) throw new ServiceUnavailableException("Credencial Asaas armazenada em formato inválido.");
    try {
      const decipher = createDecipheriv("aes-256-gcm", this.encryptionKey(), Buffer.from(iv, "hex"));
      decipher.setAuthTag(Buffer.from(tag, "hex"));
      return Buffer.concat([decipher.update(Buffer.from(encrypted, "hex")), decipher.final()]).toString("utf8");
    } catch {
      throw new ServiceUnavailableException("Não foi possível descriptografar a credencial Asaas. Confira a chave de criptografia.");
    }
  }

  private async settings(tenantId: string): Promise<AsaasSettings> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { integrations: true } });
    const all = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown> : {};
    return all.asaas && typeof all.asaas === "object" ? all.asaas as AsaasSettings : {};
  }

  async publicSettings(tenantId: string) {
    const settings = await this.settings(tenantId);
    const configuredOrigin = process.env.PUBLIC_APP_URL || process.env.NEXT_PUBLIC_APP_URL || "https://app.vexorasuite.com.br";
    let origin = "https://app.vexorasuite.com.br";
    try { origin = new URL(configuredOrigin).origin; } catch { /* use the known public app origin */ }
    return { enabled: settings.enabled === true, sandbox: settings.sandbox !== false, configured: Boolean(settings.encryptedApiKey), apiKeyMasked: settings.encryptedApiKey ? "••••••••••••" : "", webhookTokenConfigured: Boolean(settings.encryptedWebhookToken), webhookUrl: origin + "/api/webhooks/asaas/" + tenantId };
  }

  async testConnection(tenantId: string): Promise<{ connected: true; environment: "SANDBOX" | "PRODUCTION"; accountName: string | null }> {
    const credentials = await this.credentials(tenantId);
    // Read-only call using the tenant's own credentials. No customer or charge is created.
    const result = await this.request<{ name?: string; commercialName?: string }>(tenantId, "/myAccount");
    return {
      connected: true,
      environment: credentials.sandbox ? "SANDBOX" : "PRODUCTION",
      accountName: result.commercialName || result.name || null,
    };
  }

  async saveSettings(tenantId: string, input: { enabled?: unknown; sandbox?: unknown; apiKey?: unknown; webhookToken?: unknown }) {
    if (typeof input.enabled !== "boolean" || typeof input.sandbox !== "boolean") throw new BadRequestException("Informe se o Asaas está ativado e se usa Sandbox.");
    const current = await this.settings(tenantId);
    let encryptedApiKey = current.encryptedApiKey;
    if (typeof input.apiKey === "string" && input.apiKey.trim()) {
      if (input.apiKey.trim().length > 500) throw new BadRequestException("A chave Asaas é inválida.");
      encryptedApiKey = this.encrypt(input.apiKey.trim());
    }
    if (input.enabled && !encryptedApiKey) throw new BadRequestException("Informe a chave de API do Asaas antes de ativar.");
    let encryptedWebhookToken = current.encryptedWebhookToken;
    if (typeof input.webhookToken === "string" && input.webhookToken.trim()) {
      if (input.webhookToken.trim().length > 500) throw new BadRequestException("O token de webhook Asaas é inválido.");
      encryptedWebhookToken = this.encrypt(input.webhookToken.trim());
    }
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { integrations: true } });
    const all = tenant?.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
      ? tenant.integrations as Record<string, unknown> : {};
    await mutateTenantSetting(this.prisma,tenantId,"asaas",value=>{
      const latest=value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,any>:{};
      return {enabled:input.enabled as boolean,sandbox:input.sandbox as boolean,encryptedApiKey:typeof input.apiKey==="string"&&input.apiKey.trim()?encryptedApiKey||null:latest.encryptedApiKey||encryptedApiKey||null,encryptedWebhookToken:typeof input.webhookToken==="string"&&input.webhookToken.trim()?encryptedWebhookToken||null:latest.encryptedWebhookToken||encryptedWebhookToken||null};
    });
    if (input.enabled) void this.syncPendingCustomers(tenantId).catch((error) => this.logger.warn("Falha ao retomar sincronização de clientes pendentes do Asaas: " + (error instanceof Error ? error.message : "erro desconhecido")));
    return this.publicSettings(tenantId);
  }

  private async credentials(tenantId: string): Promise<{ key: string; sandbox: boolean }> {
    const config = await this.settings(tenantId);
    if (config.enabled !== true || !config.encryptedApiKey) throw new ServiceUnavailableException("Integração Asaas não está configurada para esta empresa.");
    return { key: this.decrypt(config.encryptedApiKey), sandbox: config.sandbox !== false };
  }

  private async request<T>(tenantId: string, path: string, init?: RequestInit): Promise<T> {
    const credentials = await this.credentials(tenantId);
    const base = credentials.sandbox ? "https://api-sandbox.asaas.com/v3" : "https://api.asaas.com/v3";
    const response = await fetch(base + path, {
      ...init,
      headers: { access_token: credentials.key, "user-agent": "VexoraSuite", "content-type": "application/json", ...(init?.headers || {}) },
      signal: AbortSignal.timeout(12000),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = response.status === 401 ? "A chave Asaas foi recusada." : response.status === 404 ? "Cobrança ou cadastro não encontrado no Asaas." : "O Asaas não conseguiu concluir a consulta.";
      throw new ServiceUnavailableException(detail);
    }
    return body as T;
  }


  /**
   * Read-only live portfolio. Never mix sandbox with production or infer
   * delinquency from locally created payments.
   */
  async listPortfolio(tenantId: string, filters: { status?: string; dueFrom?: string; dueTo?: string; offset: number; limit: number }) {
    const allowed = new Set(["PENDING", "OVERDUE", "RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "REFUNDED", "REFUND_REQUESTED", "CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE", "AWAITING_CHARGEBACK_REVERSAL", "DUNNING_REQUESTED", "DUNNING_RECEIVED", "CANCELLED"]);
    if (filters.status && !allowed.has(filters.status)) throw new BadRequestException("Situação de cobrança inválida.");
    const dateValid = (date: string | undefined) => !date || (/^\\d{4}-\\d{2}-\\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date);
    if (!dateValid(filters.dueFrom) || !dateValid(filters.dueTo) || (filters.dueFrom && filters.dueTo && filters.dueFrom > filters.dueTo)) throw new BadRequestException("Período de vencimento inválido.");
    const query = new URLSearchParams({ offset: String(filters.offset), limit: String(filters.limit) });
    if (filters.status) query.set("status", filters.status);
    if (filters.dueFrom) query.set("dueDate[ge]", filters.dueFrom);
    if (filters.dueTo) query.set("dueDate[le]", filters.dueTo);
    const result = await this.request<{ data?: Array<{ id: string; customer: string; description?: string | null; value: number; netValue?: number; dueDate: string; paymentDate?: string | null; status: string; billingType?: string; invoiceUrl?: string | null; subscription?: string | null }>; hasMore?: boolean; totalCount?: number }>(tenantId, "/payments?" + query.toString());
    const credentials = await this.credentials(tenantId);
    const ids = [...new Set((result.data || []).map(p => p.customer).filter(Boolean))];
    const customerNames = new Map<string, string>();
    const customerDocuments = new Map<string, string>();
    // Resolve only the customers shown on this page, without exposing documents or phones.
    await Promise.all(Array.from({ length: Math.ceil(ids.length / 10) }, (_, batch) =>
      Promise.all(ids.slice(batch * 10, batch * 10 + 10).map(async id => {
        try {
          const customer = await this.request<{ name?: string; cpfCnpj?: string }>(tenantId, "/customers/" + encodeURIComponent(id));
          if (customer.name) customerNames.set(id, customer.name);
          const digits = (customer.cpfCnpj || "").replace(/\D/g, "");
          if (digits.length === 11) customerDocuments.set(id, digits.slice(0,3) + ".***.***-" + digits.slice(-2));
          else if (digits.length === 14) customerDocuments.set(id, digits.slice(0,2) + ".***.***/****-" + digits.slice(-2));
        } catch { /* Missing/deleted customer: explicitly show unidentified rather than guessing. */ }
      }))
    ));
    return {
      source: "ASAAS_LIVE",
      environment: credentials.sandbox ? "SANDBOX" : "PRODUCTION",
      offset: filters.offset,
      limit: filters.limit,
      hasMore: !!result.hasMore,
      totalCount: result.totalCount ?? null,
      items: (result.data || []).map(item => ({
        id: item.id, customerId: item.customer, customerName: customerNames.get(item.customer) || null, customerDocument: customerDocuments.get(item.customer) || null, description: item.description || null,
        value: Number(item.value), netValue: item.netValue == null ? null : Number(item.netValue),
        dueDate: item.dueDate, paymentDate: item.paymentDate || null, status: item.status,
        billingType: item.billingType || null, invoiceUrl: item.invoiceUrl || null,
        subscriptionId: item.subscription || null,
      })),
    };
  }

  async financeListings(tenantId:string,kind:"subscriptions"|"detached",offset:number,limit:number){
    const credentials=await this.credentials(tenantId);
    const query=new URLSearchParams({offset:String(offset),limit:String(limit)});
    const path=kind==="subscriptions"?"/subscriptions?"+query:"/payments?"+query;
    const result=await this.request<{data?:Array<{id:string;customer:string;description?:string|null;value:number;cycle?:string;status:string;billingType?:string;dueDate?:string;subscription?:string|null;invoiceUrl?:string|null}>;hasMore?:boolean;totalCount?:number}>(tenantId,path);
    const records=kind==="detached"?(result.data||[]).filter(x=>!x.subscription):result.data||[];
    const ids=[...new Set(records.map(x=>x.customer).filter(Boolean))];
    const names=new Map<string,string>();
    await Promise.all(ids.map(async id=>{try{const customer=await this.request<{name?:string}>(tenantId,"/customers/"+encodeURIComponent(id));if(customer.name)names.set(id,customer.name)}catch{}}));
    return {source:"ASAAS_LIVE",environment:credentials.sandbox?"SANDBOX":"PRODUCTION",kind,offset,limit,hasMore:!!result.hasMore,totalCount:result.totalCount??null,items:records.map(x=>({id:x.id,customerId:x.customer,customerName:names.get(x.customer)||"Cliente Asaas",description:x.description||"",value:Number(x.value||0),cycle:x.cycle||null,status:x.status,billingType:x.billingType||null,dueDate:x.dueDate||null,invoiceUrl:x.invoiceUrl||null}))};
  }

  async listCatalog(tenantId:string,offset=0,limit=50){
    const [products,subscriptions,credentials]=await Promise.all([
      this.request<{data?:Array<{id:string;name:string;description?:string;value:number;billingType?:string;status?:string}>;hasMore?:boolean}>(tenantId,"/products?"+new URLSearchParams({offset:String(offset),limit:String(limit)})),
      this.request<{data?:Array<{id:string;customer:string;value:number;cycle:string;status:string;description?:string}>;hasMore?:boolean}>(tenantId,"/subscriptions?"+new URLSearchParams({offset:String(offset),limit:String(limit)})),
      this.credentials(tenantId)
    ]);
    return {source:"ASAAS_LIVE",environment:credentials.sandbox?"SANDBOX":"PRODUCTION",products:(products.data||[]).map(p=>({id:p.id,name:p.name,description:p.description||"",value:Number(p.value),status:p.status||"ACTIVE",billingType:p.billingType||null})),subscriptions:(subscriptions.data||[]).map(s=>({id:s.id,customerId:s.customer,description:s.description||"",value:Number(s.value),cycle:s.cycle,status:s.status})),hasMoreProducts:!!products.hasMore,hasMoreSubscriptions:!!subscriptions.hasMore,offset,limit};
  }

  /** Publicação documentada no Asaas: link de pagamento, não produto do catálogo interno. */
  async publishCatalogItem(tenantId: string, item: { id: string; name: string; description?: string | null; publicDescription?: string | null; priceCents: number; currency: string }, externalReference: string) {
    if (item.currency.toUpperCase() !== "BRL") throw new BadRequestException("Somente itens em BRL podem ser publicados no Asaas.");
    if (!Number.isSafeInteger(item.priceCents) || item.priceCents <= 0) throw new BadRequestException("Informe um preço maior que zero para publicar no Asaas.");
    const credentials = await this.credentials(tenantId);
    const result = await this.request<{ id?: string; url?: string; active?: boolean }>(tenantId, "/paymentLinks", {
      method: "POST",
      body: JSON.stringify({
        name: item.name.slice(0, 120),
        description: (item.publicDescription || "").slice(0, 500) || undefined,
        value: item.priceCents / 100,
        billingType: "UNDEFINED",
        chargeType: "DETACHED",
        externalReference: externalReference.slice(0, 200),
      }),
    });
    const externalId = typeof result.id === "string" ? result.id.trim() : "";
    if (!externalId || !/^[A-Za-z0-9_-]{1,80}$/.test(externalId)) {
      throw new ServiceUnavailableException("O Asaas não devolveu um identificador utilizável para o link.");
    }
    let url: string | null = null;
    try {
      const parsed = new URL(String(result.url || ""));
      if (parsed.protocol === "https:" && !parsed.username && !parsed.password) url = parsed.toString();
    } catch { /* URL ausente não invalida o identificador devolvido. */ }
    return {
      objectType: "PAYMENT_LINK",
      externalId,
      externalUrl: url,
      environment: credentials.sandbox ? "SANDBOX" : "PRODUCTION",
      active: result.active !== false,
    };
  }

  /** Clientes direto da conta Asaas do tenant; documentos são sempre mascarados na resposta. */
  async listFinanceCustomers(tenantId: string, offset = 0, limit = 50) {
    const query = new URLSearchParams({ offset: String(offset), limit: String(limit), sort: "name", order: "asc" });
    const [result, credentials] = await Promise.all([
      this.request<{ data?: Array<{ id: string; name: string; email?: string | null; mobilePhone?: string | null; phone?: string | null; cpfCnpj?: string | null }>; hasMore?: boolean; totalCount?: number }>(tenantId, "/customers?" + query.toString()),
      this.credentials(tenantId),
    ]);
    const mask = (value: unknown): string | null => {
      const digits = this.digits(String(value || ""));
      if (digits.length === 11) return digits.slice(0, 3) + ".***.***-" + digits.slice(-2);
      if (digits.length === 14) return digits.slice(0, 2) + ".***.***/****-" + digits.slice(-2);
      return null;
    };
    return {
      source: "PROVIDER_LIVE",
      provider: "ASAAS",
      environment: credentials.sandbox ? "SANDBOX" : "PRODUCTION",
      offset,
      limit,
      hasMore: !!result.hasMore,
      totalCount: result.totalCount ?? null,
      items: (result.data || []).map((customer) => ({
        id: customer.id,
        name: customer.name,
        email: customer.email || null,
        phone: customer.mobilePhone || customer.phone || null,
        documentMasked: mask(customer.cpfCnpj),
      })),
    };
  }

  /** Catálogo visível na Véxora: todo item ativo da empresa, qualquer que seja a categoria. */
  async listServices(tenantId: string) {
    const items = await this.prisma.catalogItem.findMany({
      where: { tenantId, active: true },
      select: { id: true, name: true, priceCents: true, description: true, imageUrl: true, createdAt: true },
      orderBy: { name: "asc" },
      take: 200,
    });
    return {
      source: "VEXORA" as const,
      services: items.map((item) => ({
        id: item.id,
        name: item.name,
        value: item.priceCents / 100,
        description: item.description || "",
        imageUrl: item.imageUrl || null,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }

  async createService(tenantId: string, input: { name?: unknown; value?: unknown; description?: unknown; imageUrl?: unknown }, userId: string) {
    const name = typeof input.name === "string" ? input.name.trim().slice(0, 120) : "";
    if (!name) throw new BadRequestException("Informe o nome do serviço (máx. 120 caracteres).");
    const rawValue = input.value;
    const value = rawValue === undefined || rawValue === null || rawValue === "" ? 0 : Number(rawValue);
    if (!Number.isFinite(value) || value < 0 || value > 99999999) throw new BadRequestException("Informe um valor válido (ou deixe zero).");
    const priceCents = Math.round(value * 100);
    const existing = await this.prisma.catalogItem.findFirst({
      where: { tenantId, OR: PAYMENT_CATEGORY_FILTER, name: { equals: name, mode: "insensitive" } },
      select: { id: true, priceCents: true, active: true },
    });
    if (existing) {
      if (!existing.active || existing.priceCents !== priceCents) {
        await this.prisma.catalogItem.update({
          where: { id: existing.id },
          data: { active: true, category: PAYMENT_CATEGORY, ...(value > 0 ? { priceCents } : {}) },
        });
        await this.prisma.auditLog.create({ data: { tenantId, action: "payment.catalog_service_updated", entityType: "catalog_item", entityId: existing.id, details: { name, priceCents, actorId: userId || null } } });
      }
      const current = value > 0 ? priceCents : existing.priceCents;
      return { id: existing.id, name, value: current / 100 };
    }
    const created = await this.prisma.catalogItem.create({
      data: {
        tenantId,
        kind: "SERVICE",
        name,
        description: typeof input.description === "string" ? input.description.trim().slice(0, 2000) : "",
        imageUrl: typeof input.imageUrl === "string" ? input.imageUrl.trim().slice(0, 1000) || null : null,
        priceCents,
        currency: "BRL",
        unit: "un",
        category: PAYMENT_CATEGORY,
      },
      select: { id: true, priceCents: true },
    });
    await this.prisma.auditLog.create({ data: { tenantId, action: "payment.catalog_service_created", entityType: "catalog_item", entityId: created.id, details: { name, priceCents, actorId: userId || null } } });
    return { id: created.id, name, value: created.priceCents / 100 };
  }

  async deleteService(tenantId: string, serviceId: string) {
    const item = await this.prisma.catalogItem.findFirst({
      where: { id: serviceId, tenantId, OR: PAYMENT_CATEGORY_FILTER },
      select: { id: true, name: true },
    });
    if (!item) throw new BadRequestException("Serviço não encontrado.");
    await this.prisma.catalogItem.update({ where: { id: item.id }, data: { active: false } });
    await this.prisma.auditLog.create({ data: { tenantId, action: "payment.catalog_service_deactivated", entityType: "catalog_item", entityId: item.id, details: { name: item.name } } });
    return { deleted: true, serviceId };
  }

  async customerLookup(tenantId: string, document: string) {
    const doc = this.digits(document || "");
    if (!/^\d{11}$|^\d{14}$/.test(doc) || !this.validDocument(doc)) throw new BadRequestException("CPF/CNPJ inválido.");
    const result = await this.request<{ data?: Array<{ id: string; name: string; email?: string | null; mobilePhone?: string | null; phone?: string | null; cpfCnpj?: string | null }> }>(tenantId, "/customers?" + new URLSearchParams({ cpfCnpj: doc, limit: "100" }));
    const matches = (result.data || []).filter((x) => this.digits(x.cpfCnpj || "") === doc);
    return { environment: (await this.credentials(tenantId)).sandbox ? "SANDBOX" : "PRODUCTION", customers: matches.map((x) => ({ id: x.id, name: x.name, email: x.email || null, phone: x.mobilePhone || x.phone || null })) };
  }

  async customerSearch(tenantId: string, query: string) {
    const term = String(query || "").trim().slice(0, 120);
    if (term.length < 2) throw new BadRequestException("Informe ao menos 2 caracteres para buscar clientes.");
    const doc = this.digits(term);
    const filter: Record<string, string> = /^(\d{11}|\d{14})$/.test(doc) && this.validDocument(doc)
      ? { cpfCnpj: doc }
      : term.includes("@") ? { email: term } : { name: term };
    const result = await this.request<{ data?: Array<{ id: string; name: string; email?: string | null; mobilePhone?: string | null; phone?: string | null; cpfCnpj?: string | null }> }>(tenantId, "/customers?" + new URLSearchParams({ ...filter, limit: "20" }));
    const normalize = (value: string) => value.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const needle = normalize(term);
    const matches = (result.data || []).filter((item) => {
      if (typeof item.id !== "string" || !item.id) return false;
      if (filter.cpfCnpj) return this.digits(item.cpfCnpj || "") === doc;
      return normalize(`${item.name || ""} ${item.email || ""} ${item.mobilePhone || ""} ${item.phone || ""}`).includes(needle);
    }).map((item) => ({ id: item.id, name: item.name, email: item.email || null, phone: item.mobilePhone || item.phone || null }));
    return { environment: (await this.credentials(tenantId)).sandbox ? "SANDBOX" : "PRODUCTION", customers: matches.slice(0, 20) };
  }

  async createSubscription(tenantId: string, input: { contactId?: unknown; customerId?: unknown; document?: unknown; customerName?: unknown; customerEmail?: unknown; customerPhone?: unknown; catalogItemId?: unknown; service?: unknown; value?: unknown; cycle?: unknown; nextDueDate?: unknown; endDate?: unknown; billingType?: unknown; userId?: string; persistService?: boolean; discount?: unknown; interest?: unknown; fine?: unknown }) {
    let service = typeof input.service === "string" ? input.service.trim().slice(0, 120) : "";
    let value = Number(input.value);
    let catalogItemId: string | null = null;
    if (typeof input.catalogItemId === "string" && input.catalogItemId.trim()) {
      const id = input.catalogItemId.trim();
      if (!CATALOG_ITEM_ID.test(id)) throw new BadRequestException("Produto do catálogo inválido.");
      const item = await this.prisma.catalogItem.findFirst({
        where: { id, tenantId, active: true },
        select: { id: true, name: true, priceCents: true, currency: true },
      });
      if (!item) throw new BadRequestException("Produto do catálogo indisponível para esta empresa.");
      if (item.currency !== "BRL") throw new BadRequestException("Somente produtos em BRL podem ser assinados no Asaas.");
      // Nome e preço vêm do catálogo gravado, nunca do navegador.
      service = item.name.slice(0, 120);
      value = item.priceCents / 100;
      catalogItemId = item.id;
    }
    if (!service) throw new BadRequestException("Informe o serviço — o nome será usado como descrição da assinatura no Asaas.");
    if (!Number.isFinite(value) || value <= 0 || value > 99999999) throw new BadRequestException("Informe um valor maior que zero.");
    const allowedCycles = ["WEEKLY", "BIWEEKLY", "MONTHLY", "QUARTERLY", "SEMIANNUALLY", "YEARLY"];
    const cycle = allowedCycles.includes(String(input.cycle)) ? String(input.cycle) : "MONTHLY";
    if (typeof input.nextDueDate === "string" && input.nextDueDate.trim() && !validIsoDate(input.nextDueDate)) throw new BadRequestException("Data de início inválida.");
    let nextDueDate = validIsoDate(input.nextDueDate) ? input.nextDueDate : null;
    if (!nextDueDate) { const d = new Date(); d.setMonth(d.getMonth() + 1); nextDueDate = d.toISOString().slice(0, 10); }
    if (typeof input.endDate === "string" && input.endDate.trim() && !validIsoDate(input.endDate)) throw new BadRequestException("Data final inválida.");
    const endDate = validIsoDate(input.endDate) ? input.endDate : null;
    if (endDate && endDate < nextDueDate) throw new BadRequestException("A data final não pode ser anterior à primeira cobrança.");
    const allowedBilling = ["BOLETO", "PIX", "CREDIT_CARD", "UNDEFINED"];
    const billingType = allowedBilling.includes(String(input.billingType)) ? String(input.billingType) : "BOLETO";
    const contactId = typeof input.contactId === "string" && input.contactId ? input.contactId : "";
    let customerId = typeof input.customerId === "string" ? input.customerId.trim() : "";
    if (customerId && !/^cus_[A-Za-z0-9_-]{4,}$/.test(customerId)) throw new BadRequestException("Identificador de cliente inválido.");
    const environment = (await this.credentials(tenantId)).sandbox ? "SANDBOX" : "PRODUCTION";

    if (!customerId && contactId) {
      const res = await this.syncCustomerByContact(tenantId, contactId);
      if (res.status !== "SYNCED" || !res.customerId) throw new ServiceUnavailableException(res.message || "Não foi possível sincronizar o cliente com o Asaas.");
      customerId = res.customerId;
    }
    if (!customerId) {
      const document = this.digits(typeof input.document === "string" ? input.document : "");
      if (!/^\d{11}$|^\d{14}$/.test(document) || !this.validDocument(document)) throw new BadRequestException("Informe um CPF ou CNPJ válido do cliente.");
      const found = await this.request<{ data?: Array<{ id: string; name: string }> }>(tenantId, "/customers?" + new URLSearchParams({ cpfCnpj: document, limit: "100" }));
      const matches = found.data || [];
      if (matches.length === 1) {
        customerId = matches[0]!.id;
      } else if (matches.length > 1) {
        throw new BadRequestException("Há mais de um cadastro com esse documento no Asaas. Revise antes de criar a assinatura.");
      } else {
        const name = typeof input.customerName === "string" ? input.customerName.trim() : "";
        if (!name || name.length < 2) throw new BadRequestException("Cliente não encontrado no Asaas. Informe o nome para criar o cadastro.");
        const payload: Record<string, string> = { name, cpfCnpj: document, externalReference: "vexora:manual" };
        if (typeof input.customerEmail === "string" && input.customerEmail.trim()) payload.email = input.customerEmail.trim();
        if (typeof input.customerPhone === "string" && input.customerPhone.trim()) payload.mobilePhone = this.digits(input.customerPhone);
        const created = await this.request<{ id?: string }>(tenantId, "/customers", { method: "POST", body: JSON.stringify(payload) });
        if (!created?.id) throw new ServiceUnavailableException("O Asaas não retornou o identificador do novo cliente.");
        customerId = created.id;
      }
    }
    const discount = input.discount && typeof input.discount === "object" && !Array.isArray(input.discount) ? input.discount as Record<string, unknown> : null;
    const interest = input.interest && typeof input.interest === "object" && !Array.isArray(input.interest) ? input.interest as Record<string, unknown> : null;
    const fine = input.fine && typeof input.fine === "object" && !Array.isArray(input.fine) ? input.fine as Record<string, unknown> : null;
    const discountValue = discount ? Number(discount.value) : NaN;
    const discountPayload = discount && Number.isFinite(discountValue) && discountValue > 0 ? {
      value: discountValue,
      dueDateLimitDays: Number.isFinite(Number(discount.dueDateLimitDays)) ? Math.max(0, Math.trunc(Number(discount.dueDateLimitDays))) : 0,
      type: discount.type === "FIXED" ? "FIXED" : "PERCENTAGE",
    } : null;
    const interestValue = interest ? Number(interest.value) : NaN;
    const interestPayload = interest && Number.isFinite(interestValue) && interestValue > 0 ? { value: interestValue } : null;
    const fineValue = fine ? Number(fine.value) : NaN;
    const finePayload = fine && Number.isFinite(fineValue) && fineValue > 0 ? { value: fineValue, type: fine.type === "FIXED" ? "FIXED" : "PERCENTAGE" } : null;
    const result = await this.request<{ id?: string; description?: string; value?: number; cycle?: string; status?: string; nextDueDate?: string; endDate?: string }>(tenantId, "/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        customer: customerId, billingType, value, cycle, nextDueDate,
        description: service, externalReference: contactId ? "vexora:" + contactId : undefined,
        ...(endDate ? { endDate } : {}),
        ...(discountPayload ? { discount: discountPayload } : {}),
        ...(interestPayload ? { interest: interestPayload } : {}),
        ...(finePayload ? { fine: finePayload } : {}),
      }),
    });
    if (!result?.id) throw new ServiceUnavailableException("O Asaas não retornou o identificador da assinatura.");
    // "Criar outros": o nome avulso entra no mesmo catálogo e passa a aparecer no dropdown.
    // A matrícula desliga isso: um desconto pontual não pode reescrever o preço do curso.
    const resolvedService = catalogItemId
      ? { id: catalogItemId, name: service, value }
      : input.persistService === false
        ? null
        : await this.createService(tenantId, { name: service, value }, input.userId || "system").catch(() => null);
    const subscription = { id: result.id, customerId, description: result.description || service, value: Number(result.value) || value, cycle: result.cycle || cycle, status: result.status || "ACTIVE", nextDueDate: result.nextDueDate || nextDueDate, endDate: result.endDate || endDate, billingType, environment, catalogItemId };
    await this.prisma.auditLog.create({ data: { tenantId, action: "payment.subscription_created", entityType: "asaas_subscription", entityId: result.id, details: { customerId, value, cycle, service, billingType, environment, nextDueDate: result.nextDueDate || nextDueDate, endDate: result.endDate || endDate, catalogItemId, actorId: input.userId || null } } });
    const catalog = await this.listServices(tenantId);
    return { subscription, catalog: catalog.services, serviceSaved: Boolean(resolvedService) };
  }

  /**
   * Cria a assinatura recorrente de uma matrícula já materializada e grava o
   * vínculo confirmado. Só libera depois do contrato assinado: uma pré-matrícula
   * pendente nunca vira cobrança por acidente.
   */
  async createEnrollmentSubscription(
    tenantId: string,
    enrollmentId: string,
    input: { value?: unknown; cycle?: unknown; nextDueDate?: unknown; endDate?: unknown; billingType?: unknown; description?: unknown; service?: unknown; discount?: unknown; interest?: unknown; fine?: unknown },
    userId: string,
  ) {
    const id = typeof enrollmentId === "string" ? enrollmentId.trim() : "";
    if (!UUID_ID.test(id)) throw new BadRequestException("Identificador de matrícula inválido.");

    const enrollment = await this.prisma.schoolEnrollment.findFirst({
      where: { id, tenantId },
      select: {
        id: true, classId: true, studentId: true, status: true, billingMode: true, billingPersonId: true,
        asaasCustomerId: true, asaasSubscriptionId: true,
        tuitionAmountCents: true, tuitionCycle: true, tuitionNextDueDate: true,
      },
    });
    if (!enrollment) throw new NotFoundException("Matrícula não encontrada nesta escola.");
    if (enrollment.asaasSubscriptionId) throw new BadRequestException("Esta matrícula já tem assinatura vinculada no Asaas.");
    if (enrollment.status !== "ACTIVE") throw new BadRequestException("Somente uma matrícula ativa pode gerar assinatura.");

    // A reserva do horário liga a matrícula à pré-matrícula que a originou.
    const reservation = await this.prisma.schoolScheduleReservation.findFirst({
      where: { tenantId, enrollmentId: enrollment.id },
      select: { submissionId: true },
    });
    const submission = reservation?.submissionId
      ? await this.prisma.schoolEnrollmentSubmission.findFirst({
        where: { id: reservation.submissionId, tenantId },
        select: { status: true, paymentMethod: true },
      })
      : null;
    if (submission && !SIGNED_SUBMISSION_STATUSES.includes(submission.status)) {
      throw new BadRequestException(
        "O contrato ainda não foi assinado. Gere e envie o contrato e a ficha, aguarde a confirmação da assinatura e só então crie a assinatura no Asaas.",
      );
    }

    const schoolClass = await this.prisma.schoolClass.findFirst({
      where: { id: enrollment.classId, tenantId },
      select: { id: true, courseId: true },
    });
    const course = schoolClass?.courseId
      ? await this.prisma.schoolCourse.findFirst({
        where: { id: schoolClass.courseId, tenantId },
        select: { id: true, name: true, tuitionAmountCents: true },
      })
      : null;

    // Duas assinaturas do mesmo aluno no mesmo curso cobrariam em dobro.
    if (schoolClass?.courseId) {
      const classIds = (await this.prisma.schoolClass.findMany({
        where: { tenantId, courseId: schoolClass.courseId },
        select: { id: true },
        take: 5000,
      })).map((item) => item.id);
      const duplicate = await this.prisma.schoolEnrollment.findFirst({
        where: {
          tenantId,
          studentId: enrollment.studentId,
          id: { not: enrollment.id },
          asaasSubscriptionId: { not: null },
          classId: { in: classIds },
        },
        select: { id: true },
      });
      if (duplicate) throw new BadRequestException("Este aluno já tem assinatura no Asaas para este curso. Cancele a anterior antes de criar outra.");
    }

    // GUARDIAN: o responsável é o cliente do Asaas; STUDENT: o próprio aluno.
    const billingPersonId = enrollment.billingMode === "GUARDIAN" && enrollment.billingPersonId
      ? enrollment.billingPersonId
      : enrollment.studentId;
    const person = await this.prisma.schoolPerson.findFirst({
      where: { id: billingPersonId, tenantId },
      select: { id: true, name: true, cpf: true, email: true, phone: true },
    });
    if (!person) throw new NotFoundException("Responsável pela cobrança não encontrado nesta escola.");

    const informed = Number(input?.value);
    const amountCents = Number.isFinite(informed) && informed > 0
      ? Math.round(informed * 100)
      : enrollment.tuitionAmountCents ?? course?.tuitionAmountCents ?? null;
    if (!amountCents || amountCents <= 0) {
      throw new BadRequestException("Informe a mensalidade da matrícula antes de criar a assinatura.");
    }

    const dueFromEnrollment = enrollment.tuitionNextDueDate
      ? enrollment.tuitionNextDueDate.toISOString().slice(0, 10)
      : null;
    const nextDueDate = typeof input?.nextDueDate === "string" && validIsoDate(input.nextDueDate)
      ? input.nextDueDate
      : dueFromEnrollment;
    // A forma escolhida na pré-matrícula vira o padrão, nunca uma cobrança nova.
    const paymentMethod = submission?.paymentMethod;
    const defaultBilling = paymentMethod === "PIX" ? "PIX" : paymentMethod === "BOLETO" ? "BOLETO" : "UNDEFINED";

        const serviceDescription = typeof input?.description === "string" && input.description.trim()
      ? input.description.trim().slice(0, 120)
      : typeof input?.service === "string" && input.service.trim()
        ? input.service.trim().slice(0, 120)
        : (course?.name || "Mensalidade escolar").slice(0, 120);
const result = await this.createSubscription(tenantId, {
      customerId: enrollment.asaasCustomerId || undefined,
      document: person.cpf || undefined,
      customerName: person.name,
      customerEmail: person.email || undefined,
      customerPhone: person.phone || undefined,
      service: serviceDescription,
      value: amountCents / 100,
      cycle: typeof input?.cycle === "string" && input.cycle ? input.cycle : enrollment.tuitionCycle || "MONTHLY",
      nextDueDate: nextDueDate || undefined,
      endDate: input?.endDate,
      billingType: typeof input?.billingType === "string" && input.billingType ? input.billingType : defaultBilling,
      userId,
      // Um desconto pontual não pode reescrever o preço do curso no catálogo.
      persistService: false,
      discount: input?.discount,
      interest: input?.interest,
      fine: input?.fine,
    });
    const { subscription } = result;

    const updated = await this.prisma.schoolEnrollment.update({
      where: { id: enrollment.id },
      data: {
        asaasCustomerId: subscription.customerId,
        asaasSubscriptionId: subscription.id,
        asaasSyncStatus: "LINKED",
        tuitionAmountCents: amountCents,
        tuitionCycle: subscription.cycle,
        ...(subscription.nextDueDate
          ? { tuitionNextDueDate: new Date(`${subscription.nextDueDate}T00:00:00.000Z`) }
          : {}),
      },
      select: {
        id: true, asaasCustomerId: true, asaasSubscriptionId: true, asaasSyncStatus: true,
        tuitionAmountCents: true, tuitionCycle: true, tuitionNextDueDate: true,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: "school.enrollment_subscription_created",
        entityType: "school_enrollment",
        entityId: enrollment.id,
        details: {
          subscriptionId: subscription.id,
          customerId: subscription.customerId,
          value: subscription.value,
          cycle: subscription.cycle,
          billingType: subscription.billingType,
          nextDueDate: subscription.nextDueDate,
          environment: subscription.environment,
          actorId: userId || null,
        },
      },
    });

    return {
      enrollment: updated,
      subscription,
      environment: subscription.environment,
      message: `Assinatura criada no Asaas e vinculada à matrícula. O primeiro vencimento está em ${subscription.nextDueDate}. Nenhuma cobrança foi paga com esta ação.`,
    };
  }

  /** Remove a assinatura no Asaas (e cobranças pendentes/vencidas) com confirmação e auditoria. */
  async removeSubscription(tenantId: string, subscriptionId: string, userId: string) {
    const id = typeof subscriptionId === "string" ? subscriptionId.trim() : "";
    if (!/^sub_[A-Za-z0-9_-]{4,}$/.test(id)) throw new BadRequestException("Identificador de assinatura inválido.");
    const environment = (await this.credentials(tenantId)).sandbox ? "SANDBOX" : "PRODUCTION";
    await this.request(tenantId, "/subscriptions/" + encodeURIComponent(id), { method: "DELETE" });
    await this.prisma.auditLog.create({ data: { tenantId, action: "payment.subscription_deleted", entityType: "asaas_subscription", entityId: id, details: { environment, actorId: userId || null, effect: "remove recorrência e cobranças pendentes/vencidas; pagamentos já confirmados permanecem" } } });
    return { deleted: true, subscriptionId: id, environment };
  }

  /** Remove o cliente no Asaas (e assinaturas/cobranças pendentes) e marca os contatos locais como excluídos. */
  async removeCustomer(tenantId: string, customerId: string, userId: string) {
    const id = typeof customerId === "string" ? customerId.trim() : "";
    if (!/^cus_[A-Za-z0-9_-]{4,}$/.test(id)) throw new BadRequestException("Identificador de cliente inválido.");
    const environment = (await this.credentials(tenantId)).sandbox ? "SANDBOX" : "PRODUCTION";
    await this.request(tenantId, "/customers/" + encodeURIComponent(id), { method: "DELETE" });
    const contacts = await this.prisma.contact.findMany({ where: { tenantId }, select: { id: true, metadata: true }, take: 5000 });
    const metadataOf = (value: unknown): Record<string, unknown> =>
      value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const affected = contacts.filter((contact) => metadataOf(metadataOf(contact.metadata).asaas).customerId === id).map((contact) => contact.id);
    const deletedAt = new Date().toISOString();
    await this.prisma.$transaction(async (tx) => {
      for (const contactId of affected) {
        const current = await tx.contact.findFirst({ where: { id: contactId, tenantId }, select: { metadata: true } });
        const metadata = metadataOf(current?.metadata);
        const asaas = metadataOf(metadata.asaas);
        const sync = metadataOf(metadata.asaasSync);
        await tx.contact.update({
          where: { id: contactId },
          data: { metadata: { ...metadata, asaas: { ...asaas, status: "DELETED" }, asaasSync: { ...sync, status: "DELETED", environment, deletedAt } } as Prisma.InputJsonObject },
        });
      }
      await tx.auditLog.create({ data: { tenantId, action: "payment.customer_deleted", entityType: "asaas_customer", entityId: id, details: { environment, actorId: userId || null, affectedContactIds: affected, effect: "remove cliente, assinaturas e cobranças pendentes/vencidas; pagamentos já confirmados permanecem" } } });
    });
    return { deleted: true, customerId: id, environment, affectedContacts: affected.length };
  }

  async debtsByDocument(tenantId:string,rawDocument:string){
    const document=documentDigits(rawDocument);
    if(!/^\d{11}$|^\d{14}$/.test(document)||!this.validDocument(document))throw new BadRequestException("CPF/CNPJ inválido.");
    const customers=await this.request<{data?:Array<{id:string;name:string;cpfCnpj?:string}>}>(tenantId,"/customers?"+new URLSearchParams({cpfCnpj:document,limit:"100"}));
    const matching=(customers.data||[]).filter(x=>x.cpfCnpj?.replace(/\D/g,"")===document);
    const debts: Array<{id:string;customerId:string;value:number;dueDate:string;status:string;description:string;invoiceUrl:string|null;bankSlipUrl:string|null}>=[];
    for(const customer of matching.slice(0,10)){
      let offset=0;for(let page=0;page<5;page++){
        const result=await this.request<{data?:Array<{id:string;value:number;dueDate:string;status:string;description?:string;invoiceUrl?:string;bankSlipUrl?:string}>;hasMore?:boolean}>(tenantId,"/payments?"+new URLSearchParams({customer:customer.id,limit:"100",offset:String(offset)}));
        for(const debt of result.data||[])if(["PENDING","OVERDUE"].includes(debt.status))debts.push({id:debt.id,customerId:customer.id,value:Number(debt.value),dueDate:debt.dueDate,status:debt.status,description:debt.description||"",invoiceUrl:debt.invoiceUrl||null,bankSlipUrl:debt.bankSlipUrl||null});
        if(!result.hasMore)break;offset+=100;
      }
    }
    const environment=(await this.credentials(tenantId)).sandbox?"SANDBOX":"PRODUCTION";
    return {customerName:matching[0]?.name||null,environment,debts,partial:matching.length>10||debts.length>=500};
  }

  async executiveDashboard(tenantId:string,months:number,fromDate?:string,toDate?:string,allTime=false){
    const credentials=await this.credentials(tenantId);
    const now=new Date(),start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-months+1,1));
    const first=allTime?"2000-01-01":fromDate||start.toISOString().slice(0,10),last=toDate||now.toISOString().slice(0,10);
    const items:Array<{id:string;value:number;status:string;dueDate:string;paymentDate?:string|null;billingType?:string;customer:string}>=[];
    let hasMore=true,offset=0;
    for(let page=0;page<200&&hasMore;page++){
      const query=new URLSearchParams({offset:String(offset),limit:"100"});query.set("dueDate[ge]",first);query.set("dueDate[le]",last);
      const result=await this.request<{data?:typeof items;hasMore?:boolean}>(tenantId,"/payments?"+query.toString());
      items.push(...(result.data||[]));hasMore=!!result.hasMore;offset+=100;
    }
    const paid=new Set(["RECEIVED","CONFIRMED","RECEIVED_IN_CASH"]),excluded=new Set(["CANCELLED","DELETED","REFUNDED"]);
    const valid=items.filter(x=>!excluded.has(x.status)),received=valid.filter(x=>paid.has(x.status)),open=valid.filter(x=>!paid.has(x.status)),overdue=open.filter(x=>x.status==="OVERDUE"||x.dueDate<last);
    const sum=(xs:typeof items)=>Math.round(xs.reduce((a,x)=>a+Number(x.value||0),0)*100)/100;
    const firstMonth=new Date(first+"T00:00:00.000Z"),lastMonth=new Date(last+"T00:00:00.000Z");const monthCount=Math.max(1,(lastMonth.getUTCFullYear()-firstMonth.getUTCFullYear())*12+lastMonth.getUTCMonth()-firstMonth.getUTCMonth()+1);const annual=monthCount>24;const bucketCount=annual?lastMonth.getUTCFullYear()-firstMonth.getUTCFullYear()+1:monthCount;
    const series=Array.from({length:bucketCount},(_,i)=>{const d=new Date(Date.UTC(firstMonth.getUTCFullYear()+(annual?i:0),annual?0:firstMonth.getUTCMonth()+i,1)),month=d.toISOString().slice(0,annual?4:7),rows=valid.filter(x=>x.dueDate?.startsWith(month));return {month,billed:sum(rows),paid:sum(rows.filter(x=>paid.has(x.status))),open:sum(rows.filter(x=>!paid.has(x.status))),overdue:sum(rows.filter(x=>!paid.has(x.status)&&(x.status==="OVERDUE"||x.dueDate<last)))};});
    const byStatus=Object.entries(valid.reduce<Record<string,{count:number;amount:number}>>((acc,x)=>{const group=acc[x.status]||(acc[x.status]={count:0,amount:0});group.count++;group.amount+=Number(x.value||0);return acc;},{})).map(([status,x])=>({status,count:x.count,amount:Math.round(x.amount*100)/100})).sort((a,b)=>b.amount-a.amount);
    const byBillingType=Object.entries(valid.reduce<Record<string,{count:number;amount:number}>>((acc,x)=>{const group=acc[x.billingType||"OTHER"]||(acc[x.billingType||"OTHER"]={count:0,amount:0});group.count++;group.amount+=Number(x.value||0);return acc;},{})).map(([type,x])=>({type,count:x.count,amount:Math.round(x.amount*100)/100})).sort((a,b)=>b.amount-a.amount);
    return {source:"ASAAS_LIVE",environment:credentials.sandbox?"SANDBOX":"PRODUCTION",partial:hasMore,from:first,to:last,months,annual,totals:{billed:sum(valid),paid:sum(received),open:sum(open),overdue:sum(overdue),count:valid.length,overdueCount:overdue.length,customers:new Set(valid.map(x=>x.customer)).size},collectionRate:sum(valid)>0?Math.round(sum(received)/sum(valid)*1000)/10:null,series,byStatus,byBillingType};
  }

  private digits(value: string): string { return value.replace(/\D/g, ""); }

  private validDocument(value: string): boolean {
    const doc = this.digits(value);
    if (!/^\d{11}$|^\d{14}$/.test(doc) || /^(\d)\1+$/.test(doc)) return false;
    const calc = (base: string, weights: number[]) => {
      const sum = [...base].reduce((total, digit, index) => total + Number(digit) * (weights[index] ?? 0), 0);
      const remainder = sum % 11;
      return remainder < 2 ? 0 : 11 - remainder;
    };
    if (doc.length === 11) {
      const a = calc(doc.slice(0, 9), [10,9,8,7,6,5,4,3,2]);
      const b = calc(doc.slice(0, 9) + a, [11,10,9,8,7,6,5,4,3,2]);
      return doc[9] === String(a) && doc[10] === String(b);
    }
    const a = calc(doc.slice(0, 12), [5,4,3,2,9,8,7,6,5,4,3,2]);
    const b = calc(doc.slice(0, 12) + a, [6,5,4,3,2,9,8,7,6,5,4,3,2]);
    return doc[12] === String(a) && doc[13] === String(b);
  }

  async verifyWebhookToken(tenantId: string, provided: string | undefined): Promise<boolean> {
    if (!provided) return false;
    const config = await this.settings(tenantId);
    if (config.enabled !== true || !config.encryptedWebhookToken) return false;
    try {
      const expected = Buffer.from(this.decrypt(config.encryptedWebhookToken));
      const actual = Buffer.from(provided);
      return expected.length === actual.length && timingSafeEqual(expected, actual);
    } catch { return false; }
  }

  async settleWebhook(tenantId: string, body: unknown) {
    if (!body || typeof body !== "object") return null;
    const envelope = body as { event?: unknown; payment?: { id?: unknown; value?: unknown; status?: unknown } };
    const event = String(envelope.event || "");
    const externalId = typeof envelope.payment?.id === "string" ? envelope.payment.id : "";
    if (!externalId) return null;
    const paid = event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED";
    const status = paid ? "PAID" : event === "PAYMENT_OVERDUE" ? "OVERDUE" : ["PAYMENT_DELETED", "PAYMENT_REFUNDED"].includes(event) ? "CANCELLED" : null;
    if (!status) return null;
    const existing = await this.prisma.payment.findFirst({ where: { tenantId, provider: "ASAAS", externalId }, include: { conversation: { include: { contact: true, channelConnection: true } } } });
    if (!existing) return null;
    const currentConfig = await this.settings(tenantId);
    const currentEnvironment = currentConfig.sandbox !== false ? "SANDBOX" : "PRODUCTION";
    if (existing.environment !== currentEnvironment) return null;
    if (paid && envelope.payment?.value !== undefined && Math.abs(Number(envelope.payment.value) - Number(existing.amount)) > 0.01) return null;
    if (existing.status === "PAID" && event !== "PAYMENT_REFUNDED") return null;
    if (existing.status === status) return null;

    // Make webhook reconciliation atomic: Asaas can retry or deliver events concurrently.
    // A stale OVERDUE/DELETED event must never overwrite a payment already marked PAID.
    const statusGuard = event === "PAYMENT_REFUNDED"
      ? { not: status }
      : paid
        ? { notIn: ["PAID", "CANCELLED"] }
        : { notIn: ["PAID", status] };
    const changed = await this.prisma.$transaction(async tx => {
      const result = await tx.payment.updateMany({
        where: { id: existing.id, tenantId, status: statusGuard },
        data: { status },
      });
      if (result.count) {
        await tx.auditLog.create({
          data: {
            tenantId,
            action: "payment.status_changed",
            entityType: "payment",
            entityId: existing.id,
            details: { provider: "ASAAS", externalId, event, fromStatus: existing.status, toStatus: status, environment: existing.environment },
          },
        });
      }
      return result;
    });
    if (!changed.count) return null;
    const updated = await this.prisma.payment.findFirst({
      where: { id: existing.id, tenantId },
      include: { conversation: { include: { contact: true, channelConnection: true } } },
    });
    if (!updated) return null;
    if (paid) {
      const amount = Number(updated.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
      await this.prisma.message.create({
        data: { tenantId, conversationId: updated.conversationId, direction: "INTERNAL", status: "RECEIVED", content: (updated.environment === "SANDBOX" ? "TESTE · " : "") + "Pagamento confirmado pelo Asaas · " + amount, contentType: "text", senderName: "Sistema financeiro", metadata: { provider: "ASAAS", paymentId: updated.id, event, environment: updated.environment } },
      });
    }
    return { payment: updated, conversation: existing.conversation, paid };
  }


  /**
   * Ensures a CRM-converted customer exists in the currently configured Asaas environment.
   * Matching is based only on exact document, email or phone values, never on name alone.
   * Failures remain visible as PENDING and are retried by the scheduler.
   */
  async syncCustomerByContact(tenantId: string, contactId: string): Promise<{ status: "SYNCED" | "PENDING"; customerId?: string; message?: string }> {
    const contact = await this.prisma.contact.findFirst({ where: { id: contactId, tenantId } });
    if (!contact) throw new BadRequestException("Cliente não encontrado nesta empresa.");
    const metadataOf = (value: unknown): Record<string, unknown> =>
      value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const existingMetadata = metadataOf(contact.metadata);
    const existingAsaas = metadataOf(existingMetadata.asaas);
    const existingSync = metadataOf(existingMetadata.asaasSync);
    const markPending = async (message: string) => {
      const latest = await this.prisma.contact.findFirst({ where: { id: contactId, tenantId }, select: { metadata: true } });
      const latestMetadata = metadataOf(latest?.metadata);
      await this.prisma.contact.update({
        where: { id: contactId },
        data: { metadata: {
          ...latestMetadata,
          asaasSync: { ...metadataOf(latestMetadata.asaasSync), status: "PENDING", lastAttemptAt: new Date().toISOString(), lastError: message },
        } as Prisma.InputJsonObject },
      });
      await this.auditCustomerSync(tenantId, contactId, "payment.customer_sync_pending", { status: "PENDING", message });
      return { status: "PENDING" as const, message };
    };

    try {
      const credentials = await this.credentials(tenantId);
      const environment = credentials.sandbox ? "SANDBOX" : "PRODUCTION";
      if (typeof existingAsaas.customerId === "string" && existingAsaas.customerId
          && existingAsaas.environment === environment) {
        await this.prisma.contact.update({
          where: { id: contactId },
          data: { metadata: {
            ...existingMetadata,
            asaas: { ...existingAsaas, status: "ACTIVE", syncedAt: new Date().toISOString() },
            asaasSync: { ...existingSync, status: "SYNCED", environment, lastError: null, syncedAt: new Date().toISOString() },
          } as Prisma.InputJsonObject },
        });
        await this.auditCustomerSync(tenantId, contactId, "payment.customer_sync_succeeded", { status: "SYNCED", customerId: existingAsaas.customerId, environment, source: "existing" });
        return { status: "SYNCED", customerId: existingAsaas.customerId };
      }

      const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");
      const document = digits(existingMetadata.document);
      const name = String(contact.name || "").trim();
      const email = String(contact.email || "").trim();
      const phone = String(contact.phone || "").trim();
      if (!name) return await markPending("O cliente precisa ter um nome antes de ser enviado ao Asaas.");
      if (!document && !email && !phone) {
        return await markPending("Informe CPF/CNPJ, e-mail ou telefone para evitar cadastro duplicado no Asaas.");
      }

      type AsaasCustomerRecord = { id: string; name?: string; email?: string | null; phone?: string | null; mobilePhone?: string | null; cpfCnpj?: string | null; externalReference?: string | null; deleted?: boolean };
      const lookupCustomers = async (filter: Record<string, string>) => {
        const query = new URLSearchParams({ ...filter, limit: "100", offset: "0" }).toString();
        const result = await this.request<{ data?: AsaasCustomerRecord[] }>(tenantId, "/customers?" + query);
        return (Array.isArray(result.data) ? result.data : []).filter((item) => typeof item.id === "string" && !item.deleted);
      };
      // Search narrowly instead of downloading the whole Asaas customer base for each CRM conversion.
      let matches = await lookupCustomers({ externalReference: "vexora:" + contactId });
      matches = matches.filter((item) => item.externalReference === "vexora:" + contactId);
      if (matches.length === 0 && document) {
        matches = await lookupCustomers({ cpfCnpj: document });
        matches = matches.filter((item) => digits(item.cpfCnpj) === document);
      }
      if (matches.length > 1) {
        return await markPending("Há mais de um cadastro compatível no Asaas. Revise os dados antes de sincronizar para evitar duplicidade.");
      }

      let remote: AsaasCustomerRecord;
      if (matches.length === 1) {
        remote = matches[0]!;
      } else {
        const payload: Record<string, string> = { name, externalReference: "vexora:" + contactId };
        if (document) payload.cpfCnpj = document;
        if (email) payload.email = email;
        if (phone) payload.mobilePhone = phone;
        remote = await this.request<AsaasCustomerRecord>(tenantId, "/customers", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        if (!remote?.id) throw new ServiceUnavailableException("O Asaas não retornou o identificador do novo cliente.");
      }

      const latest = await this.prisma.contact.findFirst({ where: { id: contactId, tenantId }, select: { metadata: true } });
      const latestMetadata = metadataOf(latest?.metadata);
      const syncedAt = new Date().toISOString();
      await this.prisma.contact.update({
        where: { id: contactId },
        data: { metadata: {
          ...latestMetadata,
          contactType: "CUSTOMER",
          asaas: {
            ...metadataOf(latestMetadata.asaas),
            customerId: remote.id,
            environment,
            source: matches.length === 1 ? "ASAAS_MATCH" : "VEXORA",
            status: remote.deleted ? "DELETED" : "ACTIVE",
            syncedAt,
          },
          asaasSync: { ...metadataOf(latestMetadata.asaasSync), status: "SYNCED", environment, lastError: null, syncedAt },
        } as Prisma.InputJsonObject },
      });
      await this.auditCustomerSync(tenantId, contactId, "payment.customer_sync_succeeded", { status: "SYNCED", customerId: remote.id, environment, source: matches.length === 1 ? "ASAAS_MATCH" : "VEXORA" });
      return { status: "SYNCED", customerId: remote.id };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao sincronizar cliente com o Asaas.";
      this.logger.warn("Asaas customer push pending tenant=" + tenantId + " contact=" + contactId + ": " + message);
      return await markPending(message);
    }
  }

  async syncPendingCustomers(tenantId: string): Promise<{ attempted: number; synced: number; pending: number }> {
    const contacts = await this.prisma.contact.findMany({
      where: { tenantId },
      select: { id: true, metadata: true },
      take: 5000,
    });
    const eligible = contacts.filter((contact) => {
      const metadata = contact.metadata && typeof contact.metadata === "object" && !Array.isArray(contact.metadata)
        ? contact.metadata as Record<string, unknown> : {};
      const finalization = metadata.crmFinalization && typeof metadata.crmFinalization === "object" && !Array.isArray(metadata.crmFinalization)
        ? metadata.crmFinalization as Record<string, unknown> : {};
      const asaas = metadata.asaas && typeof metadata.asaas === "object" && !Array.isArray(metadata.asaas)
        ? metadata.asaas as Record<string, unknown> : {};
      const sync = metadata.asaasSync && typeof metadata.asaasSync === "object" && !Array.isArray(metadata.asaasSync)
        ? metadata.asaasSync as Record<string, unknown> : {};
      return metadata.contactType === "CUSTOMER" && finalization.outcome === "WON"
        && !(typeof asaas.customerId === "string" && asaas.customerId)
        && sync.status !== "SYNCED";
    });
    let synced = 0;
    for (const contact of eligible) {
      const result = await this.syncCustomerByContact(tenantId, contact.id);
      if (result.status === "SYNCED") synced++;
    }
    return { attempted: eligible.length, synced, pending: eligible.length - synced };
  }

  async syncEnabledTenants(): Promise<void> {
    const tenants = await this.prisma.tenant.findMany({ select: { id: true, integrations: true } });
    for (const tenant of tenants) {
      const integrations = tenant.integrations && typeof tenant.integrations === "object" && !Array.isArray(tenant.integrations)
        ? tenant.integrations as Record<string, unknown> : {};
      const settings = integrations.asaas && typeof integrations.asaas === "object"
        ? integrations.asaas as AsaasSettings : {};
      if (settings.enabled !== true || !settings.encryptedApiKey) continue;
      try {
        const result = await this.syncCustomers(tenant.id);
        const pending = await this.syncPendingCustomers(tenant.id);
        this.logger.log("Asaas customer sync tenant=" + tenant.id + " environment=" + result.environment
          + " total=" + result.total + " created=" + result.created + " updated=" + result.updated
          + " notListed=" + result.notListed + " CRM-pending-attempted=" + pending.attempted
          + " CRM-synced=" + pending.synced + " CRM-pending=" + pending.pending);
      } catch (error) {
        this.logger.warn("Asaas customer sync failed tenant=" + tenant.id + ": "
          + (error instanceof Error ? error.message : "erro desconhecido"));
      }
    }
  }

  async syncCustomers(tenantId: string): Promise<{ created: number; updated: number; unchanged: number; notListed: number; pages: number; total: number; environment: string }> {
    const credentials = await this.credentials(tenantId);
    type AsaasCustomer = {
      id: string; name?: string; email?: string | null; phone?: string | null; mobilePhone?: string | null;
      cpfCnpj?: string | null; postalCode?: string | null; address?: string | null; addressNumber?: string | null;
      complement?: string | null; province?: string | null; city?: number | null; cityName?: string | null;
      state?: string | null; country?: string | null; personType?: string | null; dateCreated?: string | null; deleted?: boolean;
    };
    const customers: AsaasCustomer[] = [];
    const limit = 100;
    let offset = 0;
    let pages = 0;
    // Follow Asaas pagination until hasMore is false; cap total pages to avoid an accidental endless loop.
    for (let page = 0; page < 1000; page++) {
      const result = await this.request<{ data?: AsaasCustomer[]; hasMore?: boolean }>(
        tenantId, "/customers?limit=" + limit + "&offset=" + offset,
      );
      const batch = Array.isArray(result.data) ? result.data : [];
      pages++;
      customers.push(...batch.filter((customer) => typeof customer.id === "string" && customer.id.length > 0));
      if (!result.hasMore || batch.length === 0) break;
      offset += batch.length;
      if (page === 999) throw new ServiceUnavailableException("A sincronização excedeu o limite seguro de páginas do Asaas.");
    }

    const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");
    const normalizeEmail = (value: unknown) => String(value ?? "").trim().toLowerCase();
    const normalizePhone = (value: unknown) => {
      let phone = digits(value);
      if (phone.startsWith("55") && (phone.length === 12 || phone.length === 13)) phone = phone.slice(2);
      return phone.length === 11 && phone[2] === "9" ? phone.slice(0, 2) + phone.slice(3) : phone;
    };
    const counters = { created: 0, updated: 0, unchanged: 0, ambiguous: 0, notListed: 0, pages, total: customers.length, environment: credentials.sandbox ? "SANDBOX" : "PRODUCTION" };

    // Load the tenant's contacts once; a query per imported customer would become quadratic.
    const tenantContacts = await this.prisma.contact.findMany({
      where: { tenantId },
      select: { id: true, name: true, phone: true, email: true, source: true, metadata: true },
    });

    // Reconcile only unambiguous matches. Never merge two contacts because of a shared name.
    for (const customer of customers) {
      const document = digits(customer.cpfCnpj);
      const phone = customer.mobilePhone || customer.phone || null;
      const email = customer.email?.trim() || null;
      const address = [
        customer.address, customer.addressNumber, customer.complement, customer.province,
        customer.cityName, customer.state, customer.postalCode, customer.country,
      ].filter((part) => typeof part === "string" && part.trim()).join(", ");
      const incoming = {
        name: customer.name?.trim() || "",
        phone,
        email,
        source: "ASAAS",
        document: document || null,
        personType: document.length === 14 ? "PJ" : document.length === 11 ? "PF" : customer.personType || null,
        address: address || null,
        state: customer.state || null,
        customerId: customer.id,
        environment: counters.environment,
        status: typeof customer.deleted === "boolean" ? (customer.deleted ? "DELETED" : "ACTIVE") : "UNKNOWN",
        dateCreated: customer.dateCreated || null,
        syncedAt: new Date().toISOString(),
      };

      await this.prisma.$transaction(async (tx) => {
        const metadataOf = (value: unknown): Record<string, unknown> =>
          value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
        const asaasOf = (value: unknown): Record<string, unknown> => metadataOf(metadataOf(value).asaas);
        let matches = tenantContacts.filter((contact) => asaasOf(contact.metadata).customerId === customer.id);
        if (matches.length !== 1 && document) {
          const byDocument = tenantContacts.filter((contact) => digits(metadataOf(contact.metadata).document) === document);
          if (byDocument.length === 1) matches = byDocument;
        }
        if (matches.length !== 1 && phone) {
          const normalized = normalizePhone(phone);
          const byPhone = tenantContacts.filter((contact) => normalizePhone(contact.phone) === normalized && normalized.length >= 10);
          if (byPhone.length === 1) matches = byPhone;
        }
        if (matches.length !== 1 && email) {
          const byEmail = tenantContacts.filter((contact) => normalizeEmail(contact.email) === normalizeEmail(email));
          if (byEmail.length === 1) matches = byEmail;
        }

        if (matches.length > 1) {
          await tx.auditLog.create({ data: { tenantId, action: "payment.customer_reconciliation_ambiguous", entityType: "asaas_customer", entityId: customer.id, details: { candidateContactIds: matches.map((contact) => contact.id), environment: counters.environment } } });
          counters.ambiguous++;
          return;
        }
        if (matches.length === 1) {
          const existing = matches[0];
          if (!existing) throw new ServiceUnavailableException("Não foi possível reconciliar o cadastro Asaas com segurança.");
          const previous = metadataOf(existing.metadata);
          const previousAsaas = asaasOf(existing.metadata);
          const mergedAsaas = { ...previousAsaas, ...incoming };
          const nextMetadata = {
            ...previous,
            contactType: "CUSTOMER",
            document: document || previous.document || null,
            personType: incoming.personType || previous.personType || null,
            address: address || previous.address || null,
            asaas: mergedAsaas,
          };
          const nextName = incoming.name || existing.name;
          const nextPhone = incoming.phone || existing.phone;
          const nextEmail = incoming.email || existing.email;
          const stablePrevious = { ...previous, asaas: { ...previousAsaas, syncedAt: undefined } };
          const stableNext = { ...nextMetadata, asaas: { ...mergedAsaas, syncedAt: undefined } };
          const changed = nextName !== existing.name || nextPhone !== existing.phone || nextEmail !== existing.email
            || !existing.source || JSON.stringify(stablePrevious) !== JSON.stringify(stableNext);
          if (!changed) { counters.unchanged++; return; }
          const updated = await tx.contact.update({
            where: { id: existing.id },
            data: {
              name: nextName, phone: nextPhone, email: nextEmail,
              source: existing.source || "ASAAS", metadata: nextMetadata as Prisma.InputJsonObject,
            },
            select: { id: true, name: true, phone: true, email: true, source: true, metadata: true },
          });
          await tx.auditLog.create({ data: { tenantId, action: "payment.customer_reconciled", entityType: "contact", entityId: updated.id, details: { customerId: customer.id, environment: counters.environment, mode: "updated" } } });
          Object.assign(existing, updated);
          counters.updated++;
          return;
        }

        const metadata = {
          contactType: "CUSTOMER",
          document: document || null,
          personType: incoming.personType,
          address: address || null,
          asaas: mergedCustomerMetadata(incoming),
        };
        const created = await tx.contact.create({
          data: {
            tenantId,
            name: incoming.name || "Cliente Asaas",
            phone: incoming.phone,
            email: incoming.email,
            externalId: "asaas:" + customer.id,
            source: "ASAAS",
            metadata: metadata as Prisma.InputJsonObject,
          },
          select: { id: true, name: true, phone: true, email: true, source: true, metadata: true },
        });
        await tx.auditLog.create({ data: { tenantId, action: "payment.customer_reconciled", entityType: "contact", entityId: created.id, details: { customerId: customer.id, environment: counters.environment, mode: "created" } } });
        tenantContacts.push(created);
        counters.created++;
      });
    }
    // If a previously linked record no longer appears in a successful, non-empty full listing,
    // preserve the local contact but flag the Asaas link for review instead of deleting it.
    if (customers.length > 0) {
      const linkedContacts = await this.prisma.contact.findMany({
        where: { tenantId },
        select: { id: true, metadata: true },
      });
      const seen = new Set(customers.map((customer) => customer.id));
      for (const contact of linkedContacts) {
        const metadata = contact.metadata && typeof contact.metadata === "object" && !Array.isArray(contact.metadata)
          ? contact.metadata as Record<string, unknown> : {};
        const asaas = metadata.asaas && typeof metadata.asaas === "object" && !Array.isArray(metadata.asaas)
          ? metadata.asaas as Record<string, unknown> : {};
        const customerId = typeof asaas.customerId === "string" ? asaas.customerId : "";
        if (!customerId || seen.has(customerId) || ["NOT_LISTED", "DELETED"].includes(String(asaas.status))) continue;
        await this.prisma.contact.update({
          where: { id: contact.id },
          data: { metadata: { ...metadata, asaas: { ...asaas, status: "NOT_LISTED", syncedAt: new Date().toISOString() } } as Prisma.InputJsonObject },
        });
        counters.notListed++;
      }
    }
    return counters;
  }

  async openDebts(tenantId: string, document: string, whatsappPhone?: string): Promise<{ name: string; environment: string; debts: AsaasDebt[] }> {
    const doc = this.digits(document);
    if (!this.validDocument(doc)) throw new BadRequestException("CPF/CNPJ inválido. Confira os dígitos do documento. Pontos, traços e espaços são aceitos.");
    const credentials = await this.credentials(tenantId);
    const customers = await this.request<{ data?: Array<{ id: string; name: string; cpfCnpj: string; phone?: string; mobilePhone?: string }> }>(tenantId, "/customers?cpfCnpj=" + encodeURIComponent(doc) + "&limit=100");
    const found = (customers.data || []).filter((customer) => this.digits(customer.cpfCnpj) === doc).slice(0, 10);
    if (!found.length) return { name: "", environment: credentials.sandbox ? "SANDBOX" : "PRODUCTION", debts: [] };
    const normalizePhone = (value: string | undefined) => {
      let number = this.digits((value || "").split("@")[0] || "");
      if (number.startsWith("55") && (number.length === 12 || number.length === 13)) number = number.slice(2);
      const withoutNinth = (number: string) => number.length === 11 && number[2] === "9" ? number.slice(0, 2) + number.slice(3) : number;
      return withoutNinth(number);
    };
    const inbound = normalizePhone(whatsappPhone || "");
    const matched = found.filter((customer) => {
      const registered = [customer.mobilePhone || "", customer.phone || ""].map(normalizePhone).filter(Boolean);
      return inbound.length >= 10 && registered.some((phone) => phone.length >= 10 && phone === inbound);
    });
    if (matched.length !== 1) throw new BadRequestException("Não foi possível confirmar o telefone deste WhatsApp com o cadastro financeiro. O atendimento deve ser encaminhado ao Financeiro.");
    const debts: AsaasDebt[] = [];
    for (const customer of matched) {
      for (const status of ["OVERDUE", "PENDING"]) {
        const result = await this.request<{ data?: Array<AsaasDebt>; hasMore?: boolean }>(tenantId, "/payments?customer=" + encodeURIComponent(customer.id) + "&status=" + status + "&limit=100&offset=0");
        for (const payment of result.data || []) debts.push({ ...payment, id: payment.id, value: Number(payment.value) });
      }
    }
    debts.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    return { name: matched[0]?.name || "", environment: credentials.sandbox ? "SANDBOX" : "PRODUCTION", debts };
  }

  async paymentDetails(tenantId: string, paymentId: string) {
    if (!/^pay_[A-Za-z0-9_-]+$/.test(paymentId)) throw new BadRequestException("Identificador de cobrança inválido.");
    const payment = await this.request<any>(tenantId, "/payments/" + encodeURIComponent(paymentId));
    const [line, pix] = await Promise.all([
      this.request<any>(tenantId, "/payments/" + encodeURIComponent(paymentId) + "/identificationField").catch(() => null),
      this.request<any>(tenantId, "/payments/" + encodeURIComponent(paymentId) + "/pixQrCode").catch(() => null),
    ]);
    return {
      id: payment.id, value: Number(payment.value), status: payment.status, dueDate: payment.dueDate,
      invoiceUrl: payment.invoiceUrl || null, bankSlipUrl: payment.bankSlipUrl || null,
      identificationField: line?.identificationField || null, pixPayload: pix?.payload || null,
      environment: (await this.credentials(tenantId)).sandbox ? "SANDBOX" : "PRODUCTION",
    };
  }

  /**
   * Importa TODOS os clientes do Asaas (paginado, /customers) como alunos no
   * segmento escolar, sem criar fonte paralela: grava em school_people
   * kind=STUDENT, reutiliza asaasCustomerId para reconciliar e nunca duplica
   * por nome. Tenant-scoped; não toca CRM/contatos. Não afirma pagamento.
   *
   * `asaasSyncStatus` usa o vocabulário escolar aceito pela constraint
   * `school_people_asaas_sync_check`: PENDING, LINKED ou FAILED. O status
   * "SYNCED" pertence ao metadata do contato e é recusado pelo Postgres aqui.
   */
  async syncCustomersAsStudents(tenantId: string, actorUserId: string): Promise<{
    created: number; updated: number; unchanged: number; skipped: number; ambiguous: number;
    pages: number; total: number; environment: string;
  }> {
    const credentials = await this.credentials(tenantId);
    type AsaasCustomer = {
      id: string; name?: string; email?: string | null; phone?: string | null; mobilePhone?: string | null;
      cpfCnpj?: string | null; postalCode?: string | null; address?: string | null; addressNumber?: string | null;
      complement?: string | null; province?: string | null; cityName?: string | null; state?: string | null;
      country?: string | null; personType?: string | null; deleted?: boolean;
    };
    const customers: AsaasCustomer[] = [];
    const limit = 100;
    let offset = 0;
    let pages = 0;
    for (let page = 0; page < 1000; page++) {
      const result = await this.request<{ data?: AsaasCustomer[]; hasMore?: boolean }>(tenantId, "/customers?limit=" + limit + "&offset=" + offset);
      const batch = Array.isArray(result.data) ? result.data : [];
      pages++;
      customers.push(...batch.filter((customer) => typeof customer.id === "string" && customer.id.length > 0));
      if (!result.hasMore || batch.length === 0) break;
      offset += batch.length;
      if (page === 999) throw new ServiceUnavailableException("A sincronização excedeu o limite seguro de páginas do Asaas.");
    }

    const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");
    const normalizeEmail = (value: unknown) => String(value ?? "").trim().toLowerCase();
    const normalizePhone = (value: unknown) => {
      let phone = digits(value);
      if (phone.startsWith("55") && (phone.length === 12 || phone.length === 13)) phone = phone.slice(2);
      return phone.length === 11 && phone[2] === "9" ? phone.slice(0, 2) + phone.slice(3) : phone;
    };
    const environment = credentials.sandbox ? "SANDBOX" : "PRODUCTION";
    const counters = { created: 0, updated: 0, unchanged: 0, skipped: 0, ambiguous: 0, pages, total: customers.length, environment };

    const existing = await this.prisma.schoolPerson.findMany({
      where: { tenantId, kind: "STUDENT" },
      select: { id: true, name: true, email: true, phone: true, cpf: true, active: true, addressLine: true, metadata: true, asaasCustomerId: true },
      take: 5000,
    });
    const metadataOf = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

    for (const customer of customers) {
      const name = (customer.name || "").trim();
      // Sem nome não há aluno utilizável; não inventa dado.
      if (!name) { counters.skipped++; continue; }
      const document = digits(customer.cpfCnpj);
      const phone = customer.mobilePhone || customer.phone || null;
      const email = customer.email?.trim() || null;
      const addressLine = [
        customer.address, customer.addressNumber, customer.complement, customer.province,
        customer.cityName, customer.state, customer.postalCode, customer.country,
      ].filter((part) => typeof part === "string" && part.trim()).join(", ") || null;
      const active = customer.deleted !== true;
      const asaasMeta = {
        customerId: customer.id, environment, source: "ASAAS", syncedAt: new Date().toISOString(),
        personType: document.length === 14 ? "PJ" : document.length === 11 ? "PF" : customer.personType || null,
      };

      await this.prisma.$transaction(async (tx) => {
        let matches = existing.filter((student) => student.asaasCustomerId === customer.id);
        if (matches.length !== 1 && document) {
          const byDocument = existing.filter((student) => digits(student.cpf) === document);
          if (byDocument.length) matches = byDocument;
        }
        if (matches.length !== 1 && phone) {
          const normalized = normalizePhone(phone);
          const byPhone = existing.filter((student) => normalizePhone(student.phone) === normalized && normalized.length >= 10);
          if (byPhone.length) matches = byPhone;
        }
        if (matches.length !== 1 && email) {
          const byEmail = existing.filter((student) => normalizeEmail(student.email) === normalizeEmail(email));
          if (byEmail.length) matches = byEmail;
        }
        // Nunca mescla dois alunos só por causa de nome igual.
        if (matches.length > 1) { counters.ambiguous++; return; }

        if (matches.length === 1) {
          const current = matches[0]!;
          const nextName = name || current.name;
          const nextPhone = phone || current.phone;
          const nextEmail = email || current.email;
          const nextCpf = document || current.cpf || null;
          const nextAddress = addressLine || current.addressLine || null;
          const previousMeta = metadataOf(current.metadata);
          const nextMeta = { ...previousMeta, source: "ASAAS", asaas: { ...metadataOf(previousMeta.asaas), ...asaasMeta } };
          const changed = nextName !== current.name || nextPhone !== current.phone || nextEmail !== current.email
            || nextCpf !== current.cpf || nextAddress !== current.addressLine || active !== current.active
            || current.asaasCustomerId !== customer.id
            || JSON.stringify({ ...previousMeta, asaas: { ...metadataOf(previousMeta.asaas), syncedAt: undefined } })
              !== JSON.stringify({ ...nextMeta, asaas: { ...metadataOf(nextMeta.asaas), syncedAt: undefined } });
          if (!changed) { counters.unchanged++; return; }
          await tx.schoolPerson.update({
            where: { id: current.id },
            data: {
              name: nextName, phone: nextPhone, email: nextEmail, cpf: nextCpf, addressLine: nextAddress,
              active, asaasCustomerId: customer.id, asaasSyncStatus: "LINKED", metadata: nextMeta as Prisma.InputJsonObject,
            },
          });
          current.asaasCustomerId = customer.id;
          counters.updated++;
          return;
        }

        await tx.schoolPerson.create({
          data: {
            tenantId, createdById: actorUserId, kind: "STUDENT", name,
            phone: phone || null, email, cpf: document || null, addressLine,
            active, asaasCustomerId: customer.id, asaasSyncStatus: "LINKED",
            metadata: { source: "ASAAS", asaas: asaasMeta } as Prisma.InputJsonObject,
          },
        });
        counters.created++;
      });
    }
    return counters;
  }
}

