import { formatFieldValueBR } from "./br-masks";
import { BadRequestException } from "@nestjs/common";
import PDFDocument from "pdfkit";

/**
 * Núcleo de geração de documentos reutilizado pelo REST (/api/backend/documents)
 * e pelo MCP (create_document). Nada aqui fala com o mundo — só monta e persiste.
 */

export const KINDS = new Set(["QUOTE", "CONTRACT", "WORK_ORDER", "RECEIPT", "STUDENT_FORM", "CLIENT_FORM", "COURSE_CATALOG", "PRODUCT_CATALOG", "CERTIFICATE", "EJA_APPROVAL"]);
export const VARIABLE_TYPES = new Set(["text", "longtext", "date", "money"]);
export const VARIABLE_GROUPS = new Set(["empresa", "cliente", "objeto", "pagamento", "datas", "assinaturas", "formulario"]);
export const VARIABLE_SOURCES = new Set(["empresa", "contato", "catalogo", "sistema", "manual", "formulario"]);
/** Chaves preenchidas sozinhas (empresa/sistema): não precisam ser declaradas. */
export const AUTOMATIC_KEYS = new Set(["empresa_nome", "empresa_subtitulo", "empresa_cnpj", "empresa_contatos", "empresa_telefone", "empresa_celular", "empresa_email", "empresa_social", "empresa_site", "empresa_endereco", "empresa_cidade_uf", "empresa_uf", "empresa_mapa", "data", "documento", "protocolo"]);
export const AUTOMATIC_LABELS: Record<string, { label: string; group: string; source: string }> = {
  empresa_nome: { label: "Nome da instituição/empresa (contratada)", group: "empresa", source: "empresa" },
  empresa_subtitulo: { label: "Subtítulo da instituição", group: "empresa", source: "empresa" },
  empresa_cnpj: { label: "CNPJ da instituição/empresa", group: "empresa", source: "empresa" },
  empresa_contatos: { label: "Contatos da instituição (telefone, celular, e-mail, social e site)", group: "empresa", source: "empresa" },
  empresa_telefone: { label: "Telefone da instituição", group: "empresa", source: "empresa" },
  empresa_celular: { label: "Celular/WhatsApp da instituição", group: "empresa", source: "empresa" },
  empresa_email: { label: "E-mail da instituição", group: "empresa", source: "empresa" },
  empresa_social: { label: "Rede social da instituição", group: "empresa", source: "empresa" },
  empresa_site: { label: "Site da instituição", group: "empresa", source: "empresa" },
  empresa_endereco: { label: "Endereço da empresa", group: "empresa", source: "empresa" },
  empresa_cidade_uf: { label: "Cidade/UF da empresa", group: "empresa", source: "empresa" },
  empresa_uf: { label: "UF da empresa", group: "empresa", source: "empresa" },
  empresa_mapa: { label: "Mapa da empresa", group: "empresa", source: "empresa" },
  data: { label: "Data de hoje", group: "datas", source: "sistema" },
  documento: { label: "Número do documento", group: "datas", source: "sistema" },
  protocolo: { label: "Protocolo", group: "datas", source: "sistema" },
};
export const KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;
export const MAX_BODY = 40_000;

export const trim = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export const object = (value: unknown): Record<string, any> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};

/** Cabeçalho que aparece no PDF quando a empresa tem os dados configurados. */
export interface CompanyPdfHeader {
  title: string;
  subtitle?: string;
  line?: string;
  contacts?: string;
  logoDataUrl?: string;
  segment?: string;
}

/** Bloco de cabeçalho do modelo: colunas configuráveis acima do documento. */
export interface DocumentHeaderConfig {
  enabled: boolean;
  columns: 1 | 2 | 3;
  logoDataUrl: string;
  logoWidth: number;
  companyText: string;
  numberLabel: string;
  showNumber: boolean;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  showLogo: boolean;
  logoAlign: "left" | "center" | "right";
  textAlign: "left" | "center" | "right";
  showName: boolean;
  showSubtitle: boolean;
  showContacts: boolean;
  showAddress: boolean;
  fontScale: number;
}

const hexColor = (value: unknown) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : "";
const alignOf = (value: unknown): "left" | "center" | "right" => value === "center" || value === "right" ? value : "left";

export function parseDocumentHeader(input: unknown): DocumentHeaderConfig | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const logo = typeof raw.logoDataUrl === "string" ? raw.logoDataUrl.trim() : "";
  if (logo && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(logo)) {
    throw new BadRequestException("Logotipo deve ser imagem PNG ou JPEG enviada pelo construtor.");
  }
  if (logo.length > 400_000) throw new BadRequestException("Logotipo muito grande. Use uma imagem menor.");
  const columns = raw.columns === 1 || raw.columns === 2 ? raw.columns : 3;
  const width = Number(raw.logoWidth);
  return {
    enabled: raw.enabled !== false,
    columns: columns as 1 | 2 | 3,
    logoDataUrl: logo,
    logoWidth: Number.isFinite(width) ? Math.min(220, Math.max(40, Math.round(width))) : 120,
    companyText: trim(raw.companyText, 600),
    numberLabel: trim(raw.numberLabel, 40),
    showNumber: raw.showNumber === true,
    backgroundColor: hexColor(raw.backgroundColor),
    textColor: hexColor(raw.textColor),
    accentColor: hexColor(raw.accentColor),
    showLogo: raw.showLogo !== false,
    logoAlign: alignOf(raw.logoAlign),
    textAlign: alignOf(raw.textAlign),
    showName: raw.showName !== false,
    showSubtitle: raw.showSubtitle !== false,
    showContacts: raw.showContacts !== false,
    showAddress: raw.showAddress !== false,
    fontScale: Number.isFinite(Number(raw.fontScale)) ? Math.min(140, Math.max(80, Math.round(Number(raw.fontScale)))) : 100,
  };
}

export function companyHeader(integrations: unknown, tenantName: string): CompanyPdfHeader | null {
  const root = object(integrations);
  const org = object(root.organization);
  // Cadastro da Instituição: nome exibido da empresa vence; razão social só
  // entra quando não há nome cadastrado. Nunca cai para a marca da plataforma.
  const title = trim(tenantName, 120) || trim(org.legalName, 120);
  if (!title) return null;
  const cnpj = trim(org.cnpj, 18);
  const addressLine = [[org.address, org.city, org.state].filter((v) => typeof v === "string" && v.trim()).join(" · "), trim(org.zipCode, 10)].filter(Boolean).join(" · ");
  const subtitle = trim(org.subtitle, 160) || (cnpj ? `CNPJ: ${cnpj}` : undefined);
  const contacts = [org.phone, org.mobile, org.email, org.social, org.website]
    .filter((v) => typeof v === "string" && v.trim()).map((v) => String(v).trim()).join(" · ") || undefined;
  const logoDataUrl = typeof org.logoDataUrl === "string" && /^data:image\/(png|jpeg);base64,/.test(org.logoDataUrl) ? org.logoDataUrl : undefined;
  return { title, line: addressLine || undefined, subtitle, contacts, logoDataUrl, segment: trim(org.segmentId, 60) || trim(org.segment, 60) || undefined };
}

/** Variáveis exclusivas da empresa (nome, CNPJ, endereço…) para auto-preenchimento. */
export function companyAutofill(integrations: unknown, tenantName: string): Record<string, string> {
  const root = object(integrations);
  const org = object(root.organization);
  const out: Record<string, string> = {};
  const legal = trim(tenantName, 160) || trim(org.legalName, 160);
  if (legal) out.empresa_nome = legal;
  const subtitle = trim(org.subtitle, 160);
  if (subtitle) out.empresa_subtitulo = subtitle;
  const cnpj = trim(org.cnpj, 18);
  if (cnpj) out.empresa_cnpj = cnpj;
  const contactFields: Array<[string, unknown]> = [["empresa_telefone", org.phone], ["empresa_celular", org.mobile], ["empresa_email", org.email], ["empresa_social", org.social], ["empresa_site", org.website]];
  for (const [key, value] of contactFields) { const text = trim(value, 160); if (text) out[key] = text; }
  const contacts = contactFields.map(([, value]) => trim(value, 160)).filter(Boolean).join(" · ");
  if (contacts) out.empresa_contatos = contacts;
  const address = [org.address, org.city, org.state].filter((v: unknown) => typeof v === "string" && (v as string).trim()).join(" · ").slice(0, 200);
  if (address) out.empresa_endereco = address;
  const uf = trim(org.state, 2);
  if (uf) out.empresa_uf = uf;
  const cityState = [org.city, org.state].filter((v: unknown) => typeof v === "string" && (v as string).trim()).join("/").slice(0, 80);
  if (cityState) out.empresa_cidade_uf = cityState;
  if (org.mapsUrl) out.empresa_mapa = String(org.mapsUrl).slice(0, 300);
  return out;
}

export type DocumentVariable = {
  key: string;
  label: string;
  type: string;
  required: boolean;
  group?: string;
  source?: string;
}

export function parseVariables(input: unknown): DocumentVariable[] {
  if (!Array.isArray(input)) throw new BadRequestException("As variáveis devem ser uma lista.");
  if (input.length > 40) throw new BadRequestException("No máximo 40 variáveis por modelo.");
  const seen = new Set<string>();
  return input.map((raw: any) => {
    const key = typeof raw?.key === "string" ? raw.key.trim().toLowerCase() : "";
    const label = trim(raw?.label, 80);
    const type = typeof raw?.type === "string" && VARIABLE_TYPES.has(raw.type) ? raw.type : "text";
    const required = raw?.required === true;
    if (!KEY_RE.test(key)) {
      throw new BadRequestException(
        `Variável inválida: "${String(raw?.key ?? "")}". Use minúsculas, números e underscore (ex.: nome_cliente).`,
      );
    }
    if (seen.has(key)) throw new BadRequestException(`Variável duplicada: "${key}".`);
    seen.add(key);
    if (!label) throw new BadRequestException(`A variável "${key}" precisa de um rótulo.`);
    // group/source são opcionais e retrocompatíveis: modelo antigo sem
    // eles continua válido e é devolvido no mesmo formato de antes.
    const group = typeof raw?.group === "string" && VARIABLE_GROUPS.has(raw.group) ? raw.group : undefined;
    const source = typeof raw?.source === "string" && VARIABLE_SOURCES.has(raw.source) ? raw.source : undefined;
    return { key, label, type, required, ...(group ? { group } : {}), ...(source ? { source } : {}) };
  });
}

export function extractVariableKeys(body: string): string[] {
  const keys: string[] = [];
  for (const match of body.matchAll(/\{\{([a-z][a-z0-9_]{0,39})\}\}/gi)) {
    const key = String(match[1]).toLowerCase();
    if (!keys.includes(key)) keys.push(key);
  }
  return keys;
}

/**
 * Corpo e variáveis não podem divergir: chave usada no texto precisa estar
 * declarada (ou ser automática da empresa/sistema) e variável declarada
 * precisa aparecer no texto.
 */
export function validateTemplateSync(body: string, variables: Array<{ key: string; label?: string }>) {
  const declared = new Set(variables.map((variable) => variable.key.toLowerCase()));
  const inBody = extractVariableKeys(body);
  const undeclared = inBody.filter((key) => !declared.has(key) && !AUTOMATIC_KEYS.has(key));
  if (undeclared.length) {
    throw new BadRequestException(
      `O texto usa variáveis não declaradas: ${undeclared.join(", ")}. Adicione-as aos campos do modelo ou remova-as do texto.`,
    );
  }
  const unused = variables.filter((variable) => !inBody.includes(variable.key.toLowerCase()));
  if (unused.length) {
    throw new BadRequestException(
      `Variáveis declaradas mas não usadas no texto: ${unused.map((variable) => variable.label || variable.key).join(", ")}. Insira-as no texto ou remova-as dos campos.`,
    );
  }
}

export function renderTemplate(body: string, values: Record<string, string>) {
  // Variável opcional vazia (ou desconhecida) nunca vaza a chave literal
  // para o documento/PDF: vira texto vazio. Obrigatória faltante é
  // barrada antes, na geração.
  return body.replace(/\{\{([a-z0-9_]{1,40})\}\}/gi, (_, key: string) => {
    const k=String(key).toLowerCase(); return formatFieldValueBR(k, values[k] ?? "");
  });
}

/** Prévia sem gravar: texto final, faltantes e origem de cada chave. */
export function documentPreview(
  body: string,
  variables: Array<{ key: string; label?: string; required?: boolean; group?: string; source?: string }>,
  values: Record<string, string>,
  origins: Record<string, string> = {},
) {
  const byKey = new Map(variables.map((variable) => [variable.key.toLowerCase(), variable]));
  const missing = missingKeys(body, values).map((key) => ({
    key,
    label: byKey.get(key)?.label ?? AUTOMATIC_LABELS[key]?.label ?? key,
    required: byKey.get(key)?.required === true,
  }));
  const sources = extractVariableKeys(body).map((key) => {
    const variable = byKey.get(key);
    const automatic = AUTOMATIC_LABELS[key];
    return {
      key,
      label: variable?.label ?? automatic?.label ?? key,
      group: variable?.group ?? automatic?.group ?? "formulario",
      source: origins[key] ?? variable?.source ?? automatic?.source ?? "manual",
      value: values[key] ?? "",
      filled: Boolean(values[key]?.trim()),
    };
  });
  return { content: renderTemplate(body, values), missing, sources };
}

export function missingKeys(body: string, values: Record<string, string>) {
  const missing = new Set<string>();
  const matches = body.matchAll(/\{\{([a-z0-9_]{1,40})\}\}/gi);
  for (const match of matches) {
    const key = String(match[1]).toLowerCase();
    if (!values[key]?.trim()) missing.add(key);
  }
  return [...missing];
}

export function contactAutofill(contact: any): Record<string, string> {
  const meta = object(contact?.metadata);
  const digits = (value: unknown) => (typeof value === "string" ? value.replace(/\D/g, "") : "");
  const out: Record<string, string> = {};
  if (contact?.name) out.nome_cliente = String(contact.name);
  if (contact?.phone) out.telefone = String(contact.phone);
  if (contact?.email) out.email = String(contact.email);
  const asaas = object(meta.asaas);
  const document = digits(meta.document) || digits(asaas.cpfCnpj) || digits(asaas.document);
  if (document) out.cpf_cnpj = document;
  const company =
    trim(asaas.companyName, 160) || trim(asaas.company, 160) || trim(meta.company, 160) || trim(meta.razaoSocial, 160);
  if (company) out.empresa = company;
  const address =
    trim(asaas.address, 240) || trim(meta.endereco, 240) || trim(meta.address, 240) || trim(asaas.addressLine1, 240);
  if (address) out.endereco = address;
  // Campos de ficha já capturados no cadastro (formulário/matrícula)
  // autopreenchem documentos sem redigitação.
  for (const key of ["data_nascimento","sexo","naturalidade","nacionalidade","nome_mae","nome_pai","estado_civil","rg","orgao_expedidor","cep","numero_apto","bairro","cidade","uf","ministerio","quem_indicou","responsavel","cpf_responsavel","telefone_responsavel","curso","modalidade"]) {
    const value = trim(meta[key], 240);
    if (value) out[key] = value;
  }
  return out;
}

function parseFaeterForm(content: string): { course: string; fields: Record<string, string> } | null {
  if (!/FORMULÁRIO DE MATRÍCULA/i.test(content) || !/Nome Completo:/i.test(content) || !/Ministério a que pertence:/i.test(content)) return null;
  const fields: Record<string, string> = {};
  let course = "";
  for (const rawLine of content.split(/\n/)) {
    const line = rawLine.trim();
    const courseMatch = line.match(/^CURSO:\s*(.*)$/i);
    if (courseMatch) { course = courseMatch[1]!.trim(); continue; }
    const match = line.match(/^([^:]{2,60}):\s*(.*)$/);
    if (match) fields[match[1]!.trim().toLocaleLowerCase("pt-BR")] = match[2]!.trim();
  }
  return { course, fields };
}

function drawFaeterEnrollmentPdf(doc: any, _name: string, content: string, header?: CompanyPdfHeader | null, options?: { headerConfig?: DocumentHeaderConfig | null; values?: Record<string, string> }) {
  const parsed = parseFaeterForm(content)!;
  const values = options?.values ?? {};
  const headerConfig = options?.headerConfig?.enabled ? options.headerConfig : null;
  const institution = values.empresa_nome || header?.title || "Instituição";
  const logo = headerConfig?.logoDataUrl || header?.logoDataUrl || "";
  const left = 42; const width = 511; const top = 42;
  // Folha do modelo oficial: cartão branco, cabeçalho azul-marinho em
  // degradê, filete dourado, faixa do curso e grade de campos.
  doc.roundedRect(left, top, width, 758, 18).fillAndStroke("#ffffff", "#e2e8f0");
  doc.save();
  doc.roundedRect(left, top, width, 112, 18).clip();
  try {
    const gradient = doc.linearGradient(left, top, left + width, top + 112);
    gradient.stop(0, "#162a45").stop(1, "#1f3b61");
    doc.rect(left, top, width, 112).fill(gradient);
  } catch {
    doc.rect(left, top, width, 112).fill("#162a45");
  }
  doc.restore();
  doc.rect(left, top + 109, width, 3).fill("#c59b27");
  // Selo do logotipo translúcido, como no HTML (54x54, raio 14).
  doc.save();
  doc.fillOpacity(0.12).roundedRect(left + 22, top + 16, 54, 54, 14).fill("#ffffff");
  doc.restore();
  doc.save();
  doc.strokeOpacity(0.25).roundedRect(left + 22, top + 16, 54, 54, 14).stroke("#ffffff");
  doc.restore();
  if (logo) {
    try {
      const buffer = Buffer.from(logo.split(",")[1] ?? "", "base64");
      doc.image(buffer, left + 25, top + 19, { fit: [48, 48], align: "center", valign: "center" });
    } catch { /* logo inválida não quebra a ficha */ }
  } else {
    doc.fillColor("#f8e3a1").font("Helvetica-Bold").fontSize(11).text("LOGO", left + 22, top + 37, { width: 54, align: "center" });
  }
  const headerText = headerConfig?.companyText ? renderTemplate(headerConfig.companyText, values).split(/\n/).map((line) => line.trim()).filter(Boolean) : [];
  const displayTitle = headerText[0] || institution;
  // No modelo, a linha sob o nome é o endereço da instituição.
  const displaySubtitle = values.empresa_endereco || headerText[3] || values.empresa_subtitulo || header?.subtitle || "";
  const titleX = left + 90;
  doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(15).text(displayTitle, titleX, top + 24, { width: width - (titleX - left) - 22 });
  if (displaySubtitle) doc.fillColor("#cbd5e1").font("Helvetica-Bold").fontSize(7.5).text(displaySubtitle.toUpperCase(), titleX, top + 46, { width: width - (titleX - left) - 22 });
  const contactItems = [
    ["Tel", values.empresa_telefone], ["Cel", values.empresa_celular],
    ["E-mail", values.empresa_email], ["REDES SOCIAIS", values.empresa_social],
    ["SITE", values.empresa_site],
  ].filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
  const contacts = contactItems.join("   ") || values.empresa_contatos || header?.contacts || "";
  if (contacts) {
    doc.save();
    doc.strokeOpacity(0.14).lineWidth(0.7).moveTo(left + 22, top + 82).lineTo(left + width - 22, top + 82).stroke("#ffffff");
    doc.restore();
    doc.fillColor("#e2e8f0").font("Helvetica").fontSize(7.5).text(contacts, left + 22, top + 90, { width: width - 44 });
  }
  // Faixa do curso em largura total, como no HTML.
  let y = top + 112;
  doc.rect(left, y, width, 62).fill("#eef2f7");
  doc.strokeColor("#e2e8f0").lineWidth(0.7).moveTo(left, y + 62).lineTo(left + width, y + 62).stroke();
  doc.fillColor("#1f3b61").font("Helvetica-Bold").fontSize(10).text((parsed.course || values.curso || "Curso").toUpperCase(), left + 22, y + 13, { width: width - 44, align: "center" });
  doc.fillColor("#162a45").font("Helvetica-Bold").fontSize(15).text("Formulário de Matrícula", left + 22, y + 29, { width: width - 44, align: "center" });
  y += 62 + 16;
  const f = parsed.fields;
  const get = (...labels: string[]) => labels.map((label) => f[label.toLocaleLowerCase("pt-BR")] || "").find(Boolean) || "";
  const rows: Array<Array<{ label: string; value: string; weight: number; height?: number; dashed?: boolean }>> = [
    [{ label: "Nome Completo", value: get("Nome Completo"), weight: 1 }],
    [
      { label: "Sexo", value: get("Sexo"), weight: 1 },
      { label: "Data de Nascimento", value: get("Data de Nascimento"), weight: 1 },
      { label: "Naturalidade", value: get("Naturalidade"), weight: 1 },
    ],
    [
      { label: "Nacionalidade", value: get("Nacionalidade"), weight: 1 },
      { label: "Estado Civil", value: get("Estado Civil"), weight: 1 },
    ],
    [
      { label: "Nome da Mãe", value: get("Nome da Mãe"), weight: 1 },
      { label: "Nome do Pai", value: get("Nome do Pai"), weight: 1 },
    ],
    [
      { label: "RG/Órgão Expedidor", value: get("RG/Órgão Expedidor"), weight: 1.5 },
      { label: "CPF/CNPJ", value: get("CPF/CNPJ", "CPF"), weight: 1 },
      { label: "CEP", value: get("CEP"), weight: 0.7 },
    ],
    [
      { label: "Endereço", value: get("Endereço"), weight: 1.6 },
      { label: "N°/Apto", value: get("N°/Apto", "Número/apto"), weight: 0.7 },
      { label: "Bairro", value: get("Bairro"), weight: 1.2 },
    ],
    [
      { label: "Cidade", value: get("Cidade"), weight: 1 },
      { label: "UF", value: get("UF"), weight: 1.4 },
    ],
    [
      { label: "WhatsApp", value: get("WhatsApp"), weight: 1 },
      { label: "E-mail", value: get("E-mail"), weight: 1 },
    ],
    [
      { label: "Ministério a que pertence", value: get("Ministério a que pertence"), weight: 1 },
      { label: "Nome de quem te indicou", value: get("Nome de quem te indicou", "Quem indicou"), weight: 1 },
    ],
    [
      { label: "Assinatura", value: get("Assinatura"), weight: 1, height: 72, dashed: true },
      { label: "Obs:", value: get("Obs", "Observações"), weight: 1.35, height: 72 },
    ],
  ];
  const innerLeft = left + 18; const innerWidth = width - 36; const gap = 8;
  for (const row of rows) {
    const height = Math.max(...row.map((cell) => cell.height || 44));
    const totalWeight = row.reduce((sum, cell) => sum + cell.weight, 0);
    let x = innerLeft;
    for (const cell of row) {
      const cellWidth = (innerWidth - gap * (row.length - 1)) * (cell.weight / totalWeight);
      if (cell.dashed) {
        doc.roundedRect(x, y, cellWidth, height, 14).fill("#f9fafc");
        doc.save();
        doc.dash(3, { space: 3 }).roundedRect(x, y, cellWidth, height, 14).stroke("#cbd5e1");
        doc.restore();
        if (cell.value) doc.fillColor("#1e293b").font("Helvetica").fontSize(9.5).text(cell.value, x + 12, y + 12, { width: cellWidth - 24, align: "center" });
        doc.strokeColor("#475569").lineWidth(1.1).moveTo(x + 14, y + height - 24).lineTo(x + cellWidth - 14, y + height - 24).stroke();
        doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.5).text("ASSINATURA", x + 10, y + height - 18, { width: cellWidth - 20, align: "center" });
      } else {
        doc.roundedRect(x, y, cellWidth, height, 12).fillAndStroke("#f9fafc", "#e2e8f0");
        doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(6.5).text(cell.label.toUpperCase(), x + 11, y + 8, { width: cellWidth - 22 });
        if (cell.value) doc.fillColor("#1e293b").font("Helvetica").fontSize(9.5).text(cell.value, x + 11, y + 20, { width: cellWidth - 22, height: height - 24 });
      }
      x += cellWidth + gap;
    }
    y += height + gap;
  }
}

/** Linha de campo "Rótulo: resposta" -> bloco bonito no PDF/prévia. */
export function parseFieldLine(line: string): { label: string; value: string } | null {
  const match = line.trim().match(/^([^:\n]{2,60}):\s+(\S.*)$/);
  if (!match) return null;
  const label = match[1]!.trim();
  if (/^(https?|www)$/i.test(label) || label.split(/\s+/).length > 7) return null;
  return { label, value: match[2]!.trim() };
}

/** Corpo: colunas [largura] a || b e rich text seguro (**negrito** *itálico* ++sublinhado++ # título - lista [center] [size:lg] [color:#hex]). */
export function drawDocumentBody(doc: any, content: string) {
  const left = 52; const width = 491; const gap = 10;
  const drawSegment = (raw: string, x: number, w: number, y: number): number => {
    let rest = raw.trim(); let align = "left"; let size = 10.5; let color = "#1f2a44";
    const a = rest.match(/^\[(left|center|right)\]\s*/i); if (a) { align = a[1]!.toLowerCase(); rest = rest.slice(a[0].length); }
    const sz = rest.match(/^\[size:(sm|md|lg|xl)\]\s*/i); if (sz) { size = { sm: 9, md: 10.5, lg: 13, xl: 16 }[sz[1]!.toLowerCase() as "sm"] ?? size; rest = rest.slice(sz[0].length); }
    const c = rest.match(/^\[color:(#[0-9a-f]{6})\]\s*/i); if (c) { color = c[1]!; rest = rest.slice(c[0].length); }
    const heading = rest.startsWith("# "); const section = rest.startsWith("## ");
    if (heading || section) rest = rest.replace(/^#{1,2}\s+/, "");
    if (rest.startsWith("- ")) rest = `• ${rest.slice(2)}`;
    const bold = heading || section || /\*\*[^*]+\*\*/.test(rest);
    const italic = !bold && /\*[^*]+\*/.test(rest);
    const underline = /\+\+[^+]+\+\+/.test(rest);
    const clean = rest.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1").replace(/\+\+([^\+]+)\+\+/g, "$1");
    const field = parseFieldLine(clean);
    const font = bold ? "Helvetica-Bold" : italic ? "Helvetica-Oblique" : "Helvetica";
    if (field && !heading && !section) {
      doc.font("Helvetica").fontSize(size);
      const h = Math.max(38, doc.heightOfString(field.value, { width: w - 24, lineGap: 2 }) + 28);
      doc.roundedRect(x, y, w, h, 10).fillAndStroke("#f9fafc", "#e2e8f0");
      doc.fillColor("#64748b").font("Helvetica-Bold").fontSize(7.5).text(field.label.toUpperCase(), x + 12, y + 8, { width: w - 24 });
      doc.fillColor(color).font(font).fontSize(size).text(field.value, x + 12, y + 20, { width: w - 24, lineGap: 2, underline });
      return h;
    }
    doc.fillColor(heading || section ? "#16243a" : color).font(font).fontSize(heading ? 15 : section ? 12 : size);
    const h = doc.heightOfString(clean, { width: w, lineGap: 3 }) + 4;
    doc.text(clean, x, y, { width: w, align, lineGap: 3, underline });
    return h;
  };
  for (const paragraph of content.split(/\n{2,}/)) {
    for (const line of paragraph.split(/\n/).map((l) => l.trim()).filter(Boolean)) {
      if (/^CURSO:/i.test(line)) continue;
      const segments = line.split(/\s*\|\|\s*/);
      const widths = segments.map((seg) => { const m = seg.match(/^\[(\d{1,2})\]\s*/); return m ? Number(m[1]) : Math.floor(12 / segments.length); });
      const total = widths.reduce((sum, w) => sum + w, 0) || 12;
      if (doc.y > 720) doc.addPage();
      const y = doc.y; let x = left; let maxH = 0;
      segments.forEach((seg, idx) => {
        const w = (width - gap * (segments.length - 1)) * (widths[idx]! / total);
        const text = seg.replace(/^\[\d{1,2}\]\s*/, "");
        maxH = Math.max(maxH, drawSegment(text, x, w, y));
        x += w + gap;
      });
      doc.x = left; doc.y = y + maxH + 8;
    }
    doc.y += 4;
  }
}

/** Paleta da empresa vigente para o padrão visual único dos documentos. */
export function documentPalette(segment?: string) {
  if (segment === "music-school") return { from: "#111111", to: "#2b2b2b", accent: "#ffffff", banner: "#f4f4f5" };
  if (segment === "vehicle-tracking") return { from: "#0b1e3a", to: "#1d4ed8", accent: "#f97316", banner: "#fff7ed" };
  if (segment === "school") return { from: "#162a45", to: "#1f3b61", accent: "#c59b27", banner: "#eef2f7" };
  return { from: "#1e3a8a", to: "#2563eb", accent: "#93c5fd", banner: "#eff6ff" };
}

/** Cabeçalho em faixa (mesmo padrão da ficha) + banner do título no PDF. */
function drawSheetHeader(doc: any, name: string, header?: CompanyPdfHeader | null, headerConfig?: DocumentHeaderConfig | null, values?: Record<string, string>) {
  const palette = documentPalette(header?.segment || values?.empresa_segmento);
  const cfg = headerConfig?.enabled ? headerConfig : null;
  const bg = cfg?.backgroundColor || palette.from;
  const bgTo = cfg?.backgroundColor || palette.to;
  const fg = cfg?.textColor || "#ffffff";
  const accent = cfg?.accentColor || palette.accent;
  const scale = (cfg?.fontScale ?? 100) / 100;
  const align = cfg?.textAlign ?? "left";
  const x = 36; const width = 523; const top = 36; const height = 92;
  try {
    const gradient = doc.linearGradient(x, top, x + width, top + height);
    gradient.stop(0, bg).stop(1, bgTo);
    doc.roundedRect(x, top, width, height, 14).fill(gradient);
  } catch { doc.roundedRect(x, top, width, height, 14).fill(bg); }
  doc.rect(x, top + height - 3, width, 3).fill(accent);
  const showLogo = cfg?.showLogo !== false;
  const logo = showLogo ? (cfg?.logoDataUrl || header?.logoDataUrl || "") : "";
  const logoSize = Math.min(72, Math.max(36, Math.round((cfg?.logoWidth ?? 120) / 2)));
  const logoX = cfg?.logoAlign === "right" ? x + width - 24 - logoSize : cfg?.logoAlign === "center" ? x + (width - logoSize) / 2 : x + 24;
  let drewLogo = false;
  if (logo) {
    try { doc.image(Buffer.from(logo.split(",")[1] ?? "", "base64"), logoX, top + 18, { width: logoSize, height: logoSize }); drewLogo = true; } catch { /* logo inválido não quebra */ }
  }
  if (showLogo && !drewLogo) {
    doc.roundedRect(logoX, top + 18, logoSize, logoSize, 12).fillOpacity(0.14).fill("#ffffff").fillOpacity(1);
    doc.fillColor(accent).font("Helvetica-Bold").fontSize(11).text("LOGO", logoX, top + 18 + logoSize / 2 - 6, { width: logoSize, align: "center" });
  }
  const textX = showLogo && cfg?.logoAlign !== "center" ? (cfg?.logoAlign === "right" ? x + 24 : x + 24 + logoSize + 14) : x + 24;
  const textW = showLogo && cfg?.logoAlign !== "center" ? width - 48 - logoSize - 14 : width - 48;
  const hiddenKeys = [
    ...(cfg?.showName === false ? ["empresa_nome"] : []),
    ...(cfg?.showSubtitle === false ? ["empresa_subtitulo"] : []),
    ...(cfg?.showContacts === false ? ["empresa_contatos", "empresa_telefone", "empresa_celular", "empresa_email", "empresa_social", "empresa_site"] : []),
    ...(cfg?.showAddress === false ? ["empresa_endereco"] : []),
  ];
  const companyLines = cfg?.companyText
    ? renderTemplate(cfg.companyText, values ?? {}).split(/\n/).map((l) => l.trim()).filter(Boolean)
        .filter((_, i) => !hiddenKeys.some((k) => (cfg.companyText.split(/\n/)[i] ?? "").includes(`{{${k}}}`)))
    : [];
  let ty = top + 16;
  if (companyLines.length) {
    companyLines.slice(0, 4).forEach((line, i) => {
      const bold = i === 0 || /\*\*/.test(line);
      const clean = line.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1").replace(/\+\+([^\+]+)\+\+/g, "$1").replace(/^\[(left|center|right)\]\s*/i, "").replace(/^\[size:(sm|md|lg|xl)\]\s*/i, "").replace(/^\[color:#[0-9a-f]{6}\]\s*/i, "");
      doc.fillColor(fg).font(bold ? "Helvetica-Bold" : "Helvetica").fontSize((i === 0 ? 15 : 8.5) * scale)
        .text(i === 0 ? clean : clean, textX, ty, { width: textW, align });
      ty = doc.y + 2;
    });
  } else {
    if (cfg?.showName !== false) {
      doc.fillColor(fg).font("Helvetica-Bold").fontSize(15 * scale).text(values?.empresa_nome || header?.title || name, textX, ty, { width: textW, align });
      ty = doc.y + 2;
    }
    const sub = cfg?.showAddress === false ? (cfg?.showSubtitle === false ? "" : values?.empresa_subtitulo || header?.subtitle || "")
      : values?.empresa_endereco || header?.line || (cfg?.showSubtitle === false ? "" : header?.subtitle || "");
    if (sub) { doc.fillColor(fg).font("Helvetica").fontSize(8 * scale).text(sub.toUpperCase(), textX, ty, { width: textW, align }); ty = doc.y + 2; }
    const contacts = cfg?.showContacts === false ? "" : values?.empresa_contatos || header?.contacts || "";
    if (contacts) doc.fillColor(fg).fontSize(8.5 * scale).text(contacts, textX, Math.min(ty, top + height - 20), { width: textW, align });
  }
  if (cfg?.showNumber && (cfg.numberLabel || values?.documento)) {
    doc.fillColor(fg).font("Helvetica-Bold").fontSize(8 * scale)
      .text(`${cfg.numberLabel} ${values?.documento ?? ""}`.trim(), x + 24, top + height - 18, { width: width - 48, align: "right" });
  }
  const bannerY = top + height;
  doc.rect(x, bannerY, width, 44).fill(palette.banner);
  doc.fillColor(palette.from).font("Helvetica-Bold").fontSize(14).text(name, x + 24, bannerY + 14, { width: width - 48, align: "center" });
  doc.x = 52; doc.y = bannerY + 58;
}

export async function buildPdf(name: string, content: string, header?: CompanyPdfHeader | null, options?: { headerConfig?: DocumentHeaderConfig | null; values?: Record<string, string> }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const isFaeterForm = Boolean(parseFaeterForm(content));
    const doc = new PDFDocument({ size: "A4", margins: isFaeterForm ? { top: 0, bottom: 0, left: 0, right: 0 } : { top: 56, bottom: 56, left: 52, right: 52 }, info: { Title: name } });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    if (isFaeterForm) {
      drawFaeterEnrollmentPdf(doc, name, content, header, options);
      doc.end();
      return;
    }
    drawSheetHeader(doc, name, header, options?.headerConfig?.enabled ? options.headerConfig : null, options?.values);
    drawDocumentBody(doc, content);
    doc.moveDown(1);
    doc.fontSize(9).fillColor("#5a6b86").text("Documento gerado em " + new Date().toLocaleDateString("pt-BR"), { align: "left" });
    doc.end();
  });
}
