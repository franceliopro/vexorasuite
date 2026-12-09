/**
 * Núcleo puro do construtor visual de contratos/documentos.
 *
 * O corpo do modelo continua sendo o texto simples de sempre (com
 * `{{chave}}`), então modelos antigos abrem e geram o mesmo conteúdo.
 * Aqui só convertemos texto <-> blocos visuais e cuidamos do catálogo
 * de variáveis em linguagem simples. Nada fala com a rede.
 */

export type ContractVariableType = "text" | "longtext" | "date" | "money";

export type ContractVariable = {
  key: string;
  label: string;
  type: ContractVariableType;
  required?: boolean;
  group?: string;
  source?: string;
  /** Variável detectada na importação que ainda precisa de revisão. */
  unknown?: boolean;
};

/** Bloco de cabeçalho acima de todos os blocos: colunas configuráveis. */
export type DocumentHeader = {
  enabled: boolean;
  columns: 1 | 2 | 3;
  logoDataUrl: string;
  logoWidth: number;
  companyText: string;
  numberLabel: string;
  showNumber: boolean;
  /** Cores do cabeçalho; vazio = paleta da empresa vigente. */
  backgroundColor?: string;
  textColor?: string;
  accentColor?: string;
  showLogo?: boolean;
  logoAlign?: "left" | "center" | "right";
  textAlign?: "left" | "center" | "right";
  showName?: boolean;
  showSubtitle?: boolean;
  showContacts?: boolean;
  showAddress?: boolean;
  /** Escala da fonte do cabeçalho em % (80–140). */
  fontScale?: number;
};

export const DEFAULT_DOCUMENT_HEADER: DocumentHeader = {
  enabled: true,
  columns: 3,
  logoDataUrl: "",
  logoWidth: 120,
  companyText: "{{empresa_nome}}\n{{empresa_subtitulo}}\n{{empresa_contatos}}\n{{empresa_endereco}}",
  numberLabel: "Documento n.º",
  showNumber: true,
  backgroundColor: "",
  textColor: "",
  accentColor: "",
  showLogo: true,
  logoAlign: "left",
  textAlign: "left",
  showName: true,
  showSubtitle: true,
  showContacts: true,
  showAddress: true,
  fontScale: 100,
};

export type ContractBlockKind = "title" | "paragraph" | "section" | "signature";

export type ContractBlock = {
  id: string;
  kind: ContractBlockKind;
  text: string;
};

export type CatalogEntry = ContractVariable & {
  group: string;
  source: string;
  example: string;
  /** Preenchida sozinha (empresa/sistema): não vira campo do formulário. */
  automatic?: boolean;
};

export const VARIABLE_GROUPS = [
  { id: "empresa", label: "Empresa / Contratada" },
  { id: "cliente", label: "Cliente / Contratante" },
  { id: "objeto", label: "Objeto" },
  { id: "pagamento", label: "Pagamento" },
  { id: "datas", label: "Datas e prazos" },
  { id: "assinaturas", label: "Assinaturas" },
  { id: "formulario", label: "Campos do formulário" },
] as const;

export const groupLabel = (group: string | undefined) =>
  VARIABLE_GROUPS.find((item) => item.id === group)?.label ?? "Campos do formulário";

const SOURCE_LABELS: Record<string, string> = {
  empresa: "Automático, dos dados da empresa",
  contato: "Automático, do contato/cliente",
  catalogo: "Automático, do catálogo",
  sistema: "Automático, gerado pelo sistema",
  manual: "Preenchido ao gerar o documento",
  formulario: "Respondido no formulário do cliente",
};

export const sourceLabel = (source: string | undefined) =>
  SOURCE_LABELS[source ?? "manual"] ?? SOURCE_LABELS.manual;

/**
 * Catálogo em linguagem simples. As chaves são as mesmas que a API já
 * preenche sozinha (empresa/contato/catálogo/sistema) ou que os modelos
 * atuais já usam — nenhum campo novo é inventado fora do motor existente.
 */
export const VARIABLE_CATALOG: CatalogEntry[] = [
  { key: "empresa_nome", label: "Nome da empresa (contratada)", type: "text", group: "empresa", source: "empresa", example: "[Nome da empresa]", automatic: true },
  { key: "empresa_subtitulo", label: "Subtítulo da instituição", type: "text", group: "empresa", source: "empresa", example: "[Subtítulo da instituição]", automatic: true },
  { key: "empresa_contatos", label: "Contatos da instituição", type: "longtext", group: "empresa", source: "empresa", example: "[Contatos da instituição]", automatic: true },
  { key: "empresa_telefone", label: "Telefone da instituição", type: "text", group: "empresa", source: "empresa", example: "[Telefone da instituição]", automatic: true },
  { key: "empresa_celular", label: "Celular/WhatsApp da instituição", type: "text", group: "empresa", source: "empresa", example: "[Celular da instituição]", automatic: true },
  { key: "empresa_email", label: "E-mail da instituição", type: "text", group: "empresa", source: "empresa", example: "[E-mail da instituição]", automatic: true },
  { key: "empresa_social", label: "Rede social da instituição", type: "text", group: "empresa", source: "empresa", example: "[Rede social da instituição]", automatic: true },
  { key: "empresa_site", label: "Site da instituição", type: "text", group: "empresa", source: "empresa", example: "[Site da instituição]", automatic: true },
  { key: "empresa_cnpj", label: "CNPJ da empresa", type: "text", group: "empresa", source: "empresa", example: "12.345.678/0001-90", automatic: true },
  { key: "empresa_endereco", label: "Endereço da empresa", type: "longtext", group: "empresa", source: "empresa", example: "Rua Exemplo, 100 · Centro · Cuiabá/MT", automatic: true },
  { key: "empresa_cidade_uf", label: "Cidade/UF da empresa", type: "text", group: "empresa", source: "empresa", example: "Cuiabá/MT", automatic: true },
  { key: "empresa_uf", label: "UF da empresa", type: "text", group: "empresa", source: "empresa", example: "MT", automatic: true },
  { key: "nome_cliente", label: "Nome do cliente (contratante)", type: "text", required: true, group: "cliente", source: "contato", example: "Maria da Silva" },
  { key: "cpf_cnpj", label: "CPF/CNPJ do cliente", type: "text", group: "cliente", source: "contato", example: "123.456.789-00" },
  { key: "telefone", label: "Telefone do cliente", type: "text", group: "cliente", source: "contato", example: "(65) 99999-0000" },
  { key: "email", label: "E-mail do cliente", type: "text", group: "cliente", source: "contato", example: "maria@exemplo.com.br" },
  { key: "endereco", label: "Endereço do cliente", type: "longtext", group: "cliente", source: "contato", example: "Av. Exemplo, 200, Cuiabá/MT" },
  { key: "empresa", label: "Empresa do cliente", type: "text", group: "cliente", source: "contato", example: "Silva Comércio ME" },
  { key: "objetivo", label: "Objeto do contrato", type: "longtext", required: true, group: "objeto", source: "manual", example: "Prestação de serviços de marketing digital" },
  { key: "escopo", label: "Escopo / entregas", type: "longtext", required: true, group: "objeto", source: "manual", example: "Gestão de redes sociais e campanhas" },
  { key: "observacoes", label: "Observações", type: "longtext", group: "objeto", source: "manual", example: "Sem observações adicionais" },
  { key: "valor", label: "Valor", type: "money", required: true, group: "pagamento", source: "manual", example: "R$ 1.500,00" },
  { key: "forma_pagamento", label: "Forma de pagamento", type: "text", required: true, group: "pagamento", source: "manual", example: "Pix mensal, todo dia 10" },
  { key: "prazo", label: "Prazo / vigência", type: "text", required: true, group: "datas", source: "manual", example: "12 meses" },
  { key: "validade", label: "Validade", type: "text", group: "datas", source: "manual", example: "15 dias" },
  { key: "data", label: "Data de hoje", type: "date", group: "datas", source: "sistema", example: "08/12/2026", automatic: true },
  { key: "documento", label: "Número do documento", type: "text", group: "datas", source: "sistema", example: "123456", automatic: true },
  { key: "assinatura_contratante", label: "Assinatura do contratante", type: "text", group: "assinaturas", source: "manual", example: "______________________________" },
  { key: "assinatura_contratada", label: "Assinatura da contratada", type: "text", group: "assinaturas", source: "manual", example: "______________________________" },
];

export const catalogEntry = (key: string) =>
  VARIABLE_CATALOG.find((entry) => entry.key === key.toLowerCase());

export const AUTOMATIC_KEYS = new Set(
  VARIABLE_CATALOG.filter((entry) => entry.automatic).map((entry) => entry.key),
);

const KEY_PATTERN = /\{\{([a-z][a-z0-9_]{0,39})\}\}/gi;

export function extractVariableKeys(body: string): string[] {
  const keys: string[] = [];
  for (const match of body.matchAll(KEY_PATTERN)) {
    const key = (match[1] ?? "").toLowerCase();
    if (!keys.includes(key)) keys.push(key);
  }
  return keys;
}

let blockSequence = 0;
const nextBlockId = () => `bloco-${++blockSequence}`;

const isShouting = (line: string) => {
  const letters = line.replace(/[^A-Za-zÀ-ÿ]/g, "");
  return letters.length >= 3 && letters === letters.toUpperCase();
};

function classifyBlock(text: string, index: number): ContractBlockKind {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  if (/_{4,}/.test(text) && /(contratante|contratada|assinatura|cliente|responsável)/i.test(text)) {
    return "signature";
  }
  if (/^#{1,3}\s/.test(first)) return index === 0 ? "title" : "section";
  if (/^\d{1,2}[.)]\s+\S/.test(first) && isShouting(first.replace(/^\d{1,2}[.)]\s+/, ""))) return "section";
  if (lines.length === 1 && isShouting(first)) return index === 0 ? "title" : "section";
  if (index === 0 && lines.length === 1 && first.length <= 90) return "title";
  return "paragraph";
}

/** Texto do modelo -> blocos visuais (parágrafos separados por linha em branco). */
export function parseBodyToBlocks(body: string): ContractBlock[] {
  const chunks = body.replace(/\r\n?/g, "\n").split(/\n{2,}/).map((chunk) => chunk.trim()).filter(Boolean);
  if (!chunks.length) return [{ id: nextBlockId(), kind: "title", text: "" }];
  return chunks.map((text, index) => ({
    id: nextBlockId(),
    kind: classifyBlock(text, index),
    text: text.replace(/^#{1,3}\s+/, ""),
  }));
}

/** Blocos visuais -> texto do modelo (mesmo formato de sempre). */
export function blocksToBody(blocks: ContractBlock[]): string {
  return blocks.map((block) => block.text.trim()).filter(Boolean).join("\n\n");
}

export function moveBlock(blocks: ContractBlock[], from: number, to: number): ContractBlock[] {
  if (from === to || from < 0 || to < 0 || from >= blocks.length || to >= blocks.length) return blocks;
  const next = [...blocks];
  const [moved] = next.splice(from, 1);
  if (!moved) return blocks;
  next.splice(to, 0, moved);
  return next;
}

export const variableToken = (key: string) => `{{${key}}}`;

export function appendVariable(text: string, key: string): string {
  const token = variableToken(key);
  if (!text.trim()) return token;
  return /\s$/.test(text) ? text + token : `${text} ${token}`;
}

export function slugifyKey(label: string): string {
  const slug = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^([0-9])/, "campo_$1")
    .slice(0, 40)
    .replace(/_+$/g, "");
  return slug || "campo";
}

const humanizeKey = (key: string) => {
  const words = key.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
};

/** Grupo/rótulo/tipo prováveis para uma chave detectada na importação. */
export function inferVariable(key: string): ContractVariable & { example: string; automatic?: boolean } {
  const known = catalogEntry(key);
  if (known) return { ...known };
  const k = key.toLowerCase();
  const base = { key: k, label: humanizeKey(k), required: false, example: `[${humanizeKey(k)}]` };
  if (/assinatura|assinante/.test(k)) return { ...base, type: "text", group: "assinaturas", source: "manual" };
  if (/empresa|contratada|prestador|cnpj_empresa/.test(k)) return { ...base, type: "text", group: "empresa", source: "manual" };
  if (/valor|preco|mensalidade|total|investimento/.test(k)) return { ...base, type: "money", group: "pagamento", source: "manual" };
  if (/pagamento|parcela|vencimento_forma|forma/.test(k)) return { ...base, type: "text", group: "pagamento", source: "manual" };
  if (/data|validade|vigencia|prazo|inicio|termino|vencimento/.test(k)) {
    return { ...base, type: /data/.test(k) ? "date" : "text", group: "datas", source: "manual" };
  }
  if (/objeto|objetivo|escopo|servico|descricao|observa/.test(k)) {
    return { ...base, type: "longtext", group: "objeto", source: "manual" };
  }
  if (/cliente|contratante|cpf|telefone|email|endereco|responsavel|aluno/.test(k)) {
    return { ...base, type: /endereco/.test(k) ? "longtext" : "text", group: "cliente", source: "manual" };
  }
  return { ...base, type: "text", group: "formulario", source: "formulario", unknown: true };
}

/**
 * Mantém corpo e variáveis em sincronia: variável declarada que saiu do
 * texto é removida; chave nova no texto entra com grupo/rótulo inferidos.
 * Chaves automáticas (empresa/sistema) não viram campo do formulário.
 */
export function syncVariables(body: string, current: ContractVariable[]): ContractVariable[] {
  const keysInBody = extractVariableKeys(body).filter((key) => !AUTOMATIC_KEYS.has(key));
  return keysInBody.map((key) => {
    const existing = current.find((variable) => variable.key.toLowerCase() === key);
    if (existing) {
      const inferred = inferVariable(key);
      return {
        ...existing,
        key,
        group: existing.group ?? inferred.group,
        source: existing.source ?? inferred.source,
      };
    }
    const inferred = inferVariable(key);
    const { example: _example, automatic: _automatic, ...variable } = inferred;
    return variable;
  });
}

export function unknownVariableKeys(body: string, current: ContractVariable[]): string[] {
  const declared = new Set(current.map((variable) => variable.key.toLowerCase()));
  return extractVariableKeys(body).filter(
    (key) => !AUTOMATIC_KEYS.has(key) && !declared.has(key) && !catalogEntry(key),
  );
}

export function exampleValues(body: string, variables: ContractVariable[], companyValues: Record<string, string> = {}): Record<string, string> {
  const values: Record<string, string> = {};
  for (const key of extractVariableKeys(body)) {
    const inferred = inferVariable(key);
    if (!inferred.unknown) values[key] = inferred.example;
  }
  for (const variable of variables) {
    if (!values[variable.key] && variable.label) values[variable.key] = `[${variable.label}]`;
  }
  // Empresa vigente vence o exemplo: prévia mostra o tenant atual.
  for (const [key, value] of Object.entries(companyValues)) {
    if (value?.trim()) values[key.toLowerCase()] = value.trim();
  }
  return values;
}

export type PreviewSegment = { text: string; key?: string; missing?: boolean };

/** Segmentos da prévia: valor preenchido ou marcador de faltante. */
export function previewSegments(
  body: string,
  values: Record<string, string>,
  variables: ContractVariable[],
): { segments: PreviewSegment[]; missing: string[] } {
  const segments: PreviewSegment[] = [];
  const missing: string[] = [];
  let last = 0;
  for (const match of body.matchAll(KEY_PATTERN)) {
    const key = (match[1] ?? "").toLowerCase();
    const index = match.index ?? 0;
    if (index > last) segments.push({ text: body.slice(last, index) });
    const value = values[key]?.trim();
    if (value) {
      segments.push({ text: value, key });
    } else {
      const label = variables.find((variable) => variable.key === key)?.label ?? inferVariable(key).label;
      segments.push({ text: `⟦falta: ${label}⟧`, key, missing: true });
      if (!missing.includes(key)) missing.push(key);
    }
    last = index + match[0].length;
  }
  if (last < body.length) segments.push({ text: body.slice(last) });
  return { segments, missing };
}

/** Prévia em texto puro; variável vazia nunca vaza a chave literal. */
export function renderPreviewText(body: string, values: Record<string, string>): string {
  return body.replace(KEY_PATTERN, (_match, key: string) => values[key.toLowerCase()] ?? "");
}

const decodeEntities = (text: string) =>
  text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr)>/gi, "\n\n")
      .replace(/<h[1-3][^>]*>/gi, "\n\n# ")
      .replace(/<\/h[1-3]>/gi, "\n\n")
      .replace(/<[^>]+>/g, ""),
  );
}

/**
 * Importa texto colado ou arquivo .txt/.md/.html lido no navegador.
 * Detecta `{{chave}}`, `{chave}` e marcadores `[Rótulo do campo]`,
 * propondo grupo/rótulo para revisão antes de salvar.
 */
export function importTextToTemplate(raw: string, filename = ""): {
  body: string;
  blocks: ContractBlock[];
  variables: ContractVariable[];
  unknownKeys: string[];
} {
  let text = /\.html?$/i.test(filename) || /<\/?(p|div|h[1-3]|br)\b/i.test(raw) ? htmlToText(raw) : raw;
  text = text.replace(/\r\n?/g, "\n");
  // {chave} simples vira {{chave}} (sem tocar nas que já são duplas).
  text = text.replace(/(?<!\{)\{([a-z][a-z0-9_]{1,39})\}(?!\})/gi, "{{$1}}");
  // [Rótulo do campo] vira variável com chave derivada do rótulo.
  text = text.replace(/\[([^\]\n]{2,60})\]/g, (_match, label: string) => {
    const clean = label.trim();
    if (/^x$/i.test(clean)) return _match;
    return variableToken(slugifyKey(clean));
  });
  const body = text
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const variables = syncVariables(body, []);
  return {
    body,
    blocks: parseBodyToBlocks(body),
    variables,
    unknownKeys: variables.filter((variable) => variable.unknown).map((variable) => variable.key),
  };
}

/** Linha de campo "Rótulo: resposta" para bloco bonito na prévia. */
export function parseFieldLine(line: string): { label: string; value: string } | null {
  const match = line.trim().match(/^([^:\n]{2,60}):\s+(\S.*)$/);
  if (!match) return null;
  const label = (match[1] ?? "").trim();
  if (/^(https?|www)$/i.test(label) || label.split(/\s+/).length > 7) return null;
  return { label, value: (match[2] ?? "").trim() };
}

/** Layout/rich text seguro (sem HTML): [largura] segmento || segmento; **negrito** *itálico* ++sublinhado++ # título - lista [center] [size:lg] [color:#162a45] */
/** Larguras que somam 12 para 1–8 colunas lado a lado (grade do preview/PDF/assinatura). */
export function columnWidths(columns: number): number[] {
  const cols = Math.min(8, Math.max(1, Math.round(columns) || 1));
  const base = Math.floor(12 / cols);
  const rest = 12 - base * cols;
  return Array.from({ length: cols }, (_, i) => base + (i < rest ? 1 : 0));
}
export function setBlockColumns(text: string, columns: number): string {
  const items = text.split(/\n/).flatMap((line) => line.split(/\s*\|\|\s*/)).map((s) => s.replace(/^\[\d{1,2}\]\s*/, "").trim()).filter(Boolean);
  const cols = Math.min(8, Math.max(1, Math.round(columns) || 1));
  const rows: string[] = [];
  for (let i = 0; i < items.length; i += cols) {
    const slice = items.slice(i, i + cols);
    const widths = columnWidths(slice.length);
    rows.push(slice.map((s, j) => `[${widths[j]}] ${s}`).join(" || "));
  }
  return rows.join("\n");
}
/** Adiciona um elemento ao lado na última linha (máx. 8); se cheia, abre linha nova. */
export function addSegmentBeside(text: string, label = "Novo campo: "): string {
  const lines = text.split(/\n/).filter((l) => l.trim());
  if (!lines.length) return `[12] ${label}`;
  const last = lines[lines.length - 1]!;
  const parts = last.split(/\s*\|\|\s*/).filter(Boolean);
  if (parts.length >= 8) return [...lines, `[12] ${label}`].join("\n");
  const clean = parts.map((s) => s.replace(/^\[\d{1,2}\]\s*/, "").trim());
  const widths = columnWidths(clean.length + 1);
  lines[lines.length - 1] = [...clean, label].map((s, j) => `[${widths[j]}] ${s}`).join(" || ");
  return lines.join("\n");
}
export function moveSegment(text: string, row: number, segment: number, direction: -1 | 1): string {
  const lines = text.split(/\n/);
  const parts = (lines[row] ?? "").split(/\s*\|\|\s*/);
  const target = segment + direction;
  if (!parts[segment] || target < 0 || target >= parts.length) return text;
  [parts[segment], parts[target]] = [parts[target]!, parts[segment]!];
  lines[row] = parts.join(" || ");
  return lines.join("\n");
}
export function removeSegment(text: string, row: number, segment: number): string {
  const lines = text.split(/\n/);
  const parts = (lines[row] ?? "").split(/\s*\|\|\s*/);
  if (!parts[segment]) return text;
  parts.splice(segment, 1);
  if (!parts.length) lines.splice(row, 1);
  else {
    const widths = columnWidths(parts.length);
    lines[row] = parts.map((s, j) => `[${widths[j]}] ${s.replace(/^\[\d{1,2}\]\s*/, "").trim()}`).join(" || ");
  }
  return lines.join("\n");
}
export function adjustSegmentWidth(text: string, row: number, segment: number, delta: number): string {
  const parts = (text.split(/\n/)[row] ?? "").split(/\s*\|\|\s*/).filter(Boolean);
  if (!parts[segment]) return text;
  const m = parts[segment].match(/^\[(\d{1,2})\]/);
  const width = m ? Number(m[1]) : Math.floor(12 / parts.length);
  return parts.length < 2 ? text : resizeSegment(text, row, segment, width + delta);
}
export type RichAction = "bold" | "italic" | "underline" | "heading" | "list" | "left" | "center" | "right" | "bigger" | "smaller";
export function applyRich(text: string, action: RichAction, color?: string): string {
  const clean = text.replace(/^\[(left|center|right)\]\s*/i, "").replace(/^\[size:(sm|md|lg|xl)\]\s*/i, "").replace(/^\[color:#[0-9a-f]{6}\]\s*/i, "");
  if (action === "bold") return `**${clean}**`;
  if (action === "italic") return `*${clean}*`;
  if (action === "underline") return `++${clean}++`;
  if (action === "heading") return clean.split(/\n/).map((l) => l.startsWith("#") ? l : `## ${l}`).join("\n");
  if (action === "list") return clean.split(/\n/).map((l) => l.startsWith("- ") ? l : `- ${l}`).join("\n");
  if (action === "left" || action === "center" || action === "right") return `[${action}] ${clean}`;
  if (action === "bigger") return `[size:lg] ${clean}`;
  if (action === "smaller") return `[size:sm] ${clean}`;
  return color && /^#[0-9a-f]{6}$/i.test(color) ? `[color:${color}] ${clean}` : text;
}
export function applyColor(text: string, color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `[color:${color}] ${text.replace(/^\[color:#[0-9a-f]{6}\]\s*/i, "")}` : text;
}

/** Largura mínima (grade 12) pelo campo: UF estreita, Cidade/nome largos. */
export function minWidthForSegment(segment: string): number {
  const key = segment.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  if (/\buf\b|estado/.test(key)) return 1;
  if (/cep|data|numero|n[ºo]\b/.test(key)) return 2;
  if (/cidade|nome|email|endereco|rua|bairro|responsavel|aluno|cliente|professor/.test(key)) return 3;
  if (/cpf|cnpj|telefone|celular|whatsapp|valor/.test(key)) return 3;
  return 1;
}
/**
 * Arrastar a divisória: fixa a nova largura da parte e redistribui o restante
 * proporcionalmente entre as demais, respeitando os mínimos de cada campo.
 * Soma sempre 12; até 8 partes.
 */
export function resizeSegment(text: string, row: number, segment: number, newWidth: number): string {
  const lines = text.split(/\n/);
  const parts = (lines[row] ?? "").split(/\s*\|\|\s*/).filter(Boolean);
  if (!parts[segment] || parts.length < 2) return text;
  const clean = parts.map((s) => s.replace(/^\[\d{1,2}\]\s*/, "").trim());
  const current = parts.map((s, j) => { const m = s.match(/^\[(\d{1,2})\]/); return m ? Number(m[1]) : columnWidths(parts.length)[j]!; });
  const mins = clean.map(minWidthForSegment);
  const othersMin = mins.reduce((a, b, j) => a + (j === segment ? 0 : b), 0);
  const target = Math.max(mins[segment]!, Math.min(12 - othersMin, Math.round(newWidth)));
  const rest = 12 - target;
  const othersCurrent = current.reduce((a, b, j) => a + (j === segment ? 0 : b), 0) || 1;
  const widths = current.map((w, j) => j === segment ? target : Math.max(mins[j]!, Math.round((w / othersCurrent) * rest)));
  let diff = 12 - widths.reduce((a, b) => a + b, 0);
  for (let j = 0; diff !== 0 && j < widths.length * 3; j++) {
    const i = j % widths.length;
    if (i === segment) continue;
    if (diff > 0) { widths[i]!++; diff--; }
    else if (widths[i]! > mins[i]!) { widths[i]!--; diff++; }
  }
  lines[row] = clean.map((s, j) => `[${widths[j]}] ${s}`).join(" || ");
  return lines.join("\n");
}
