import { createHash, randomBytes } from "node:crypto";
import { AUTOMATIC_KEYS, documentPreview, renderTemplate, trim } from "./document-helpers";

/**
 * Formulário público do cliente ligado ao modelo visual (Fatia 2).
 * Funções puras: token, perguntas derivadas das variáveis, estado do link
 * e montagem dos valores. Nada aqui fala com o banco.
 *
 * Regra de ouro: o cliente só responde o que é dele. Dado da empresa,
 * do sistema, do catálogo ou definido pela equipe (manual) nunca vira
 * pergunta; dado do contato só é perguntado quando ainda não existe.
 */

export type FormVariable = {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
  group?: string;
  source?: string;
};

export type FormQuestion = {
  key: string;
  label: string;
  type: string;
  required: boolean;
  group: string;
};

/** Chaves clássicas do cliente em modelos antigos sem `source` declarado. */
export const CLIENT_KEYS = new Set([
  "nome_cliente", "cpf_cnpj", "telefone", "email", "endereco", "empresa",
]);

export function createFormToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Só o hash é persistido; o token puro aparece uma única vez, na criação. */
export function hashFormToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isFormTokenShape(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{40,64}$/.test(token);
}

/**
 * Fonte efetiva da variável. Modelo antigo sem `source`: chave clássica do
 * cliente é respondida por ele; o resto é definido pela equipe ao gerar o
 * link (valor, objeto, prazo não são inventados pelo cliente).
 */
export function effectiveSource(variable: FormVariable): string {
  if (variable.source) return variable.source;
  return CLIENT_KEYS.has(variable.key.toLowerCase()) ? "contato" : "manual";
}

const filledValue = (filled: Record<string, string>, key: string) =>
  Boolean(filled[key.toLowerCase()]?.trim());

/**
 * Perguntas do formulário público: só variáveis do cliente/formulário que
 * ainda não têm valor (empresa/contato/catálogo/equipe/sistema). Assinatura
 * nunca é pergunta de texto — é o próximo passo, depois do envio.
 */
export function formQuestions(
  variables: FormVariable[],
  filled: Record<string, string>,
): FormQuestion[] {
  return variables
    .filter((variable) => {
      const key = variable.key.toLowerCase();
      if (AUTOMATIC_KEYS.has(key)) return false;
      if (variable.group === "assinaturas") return false;
      const source = effectiveSource(variable);
      if (source !== "formulario" && source !== "contato") return false;
      return !filledValue(filled, key);
    })
    .map((variable) => ({
      key: variable.key.toLowerCase(),
      label: variable.label,
      type: variable.type || "text",
      required: variable.required === true,
      group: variable.group || "formulario",
    }));
}

/**
 * Variáveis obrigatórias que a equipe precisa definir antes de gerar o
 * link (manual/catálogo/empresa sem valor). Sem isso o cliente receberia
 * um contrato com buraco — ou teria que inventar o valor.
 */
export function missingTeamValues(
  variables: FormVariable[],
  filled: Record<string, string>,
): FormVariable[] {
  return variables.filter((variable) => {
    const key = variable.key.toLowerCase();
    if (AUTOMATIC_KEYS.has(key) || variable.group === "assinaturas") return false;
    if (variable.required !== true) return false;
    const source = effectiveSource(variable);
    if (source === "formulario" || source === "contato") return false;
    return !filledValue(filled, key);
  });
}

export type FormLinkState = "ACTIVE" | "SUBMITTED" | "REVOKED" | "EXPIRED";

export function formLinkState(
  link: { status: string; expiresAt?: Date | string | null; revokedAt?: Date | string | null },
  now: Date = new Date(),
): FormLinkState {
  if (link.status === "SUBMITTED") return "SUBMITTED";
  if (link.status === "REVOKED" || link.revokedAt) return "REVOKED";
  if (link.expiresAt && new Date(link.expiresAt).getTime() <= now.getTime()) return "EXPIRED";
  return "ACTIVE";
}

export const FORM_LINK_MESSAGES: Record<Exclude<FormLinkState, "ACTIVE">, string> = {
  SUBMITTED: "Este formulário já foi enviado e recebido. Não é preciso enviar de novo.",
  REVOKED: "Este link foi cancelado pela empresa. Peça um novo link para continuar.",
  EXPIRED: "Este link expirou. Peça um novo link para continuar.",
};

/**
 * Limpa e valida as respostas contra as perguntas reais do modelo.
 * Resposta para chave que não é pergunta é ignorada (não sobrescreve
 * valor da empresa/equipe). Devolve os rótulos obrigatórios faltantes.
 */
export function cleanFormAnswers(
  questions: FormQuestion[],
  input: unknown,
): { answers: Record<string, string>; missing: string[]; invalid: string[] } {
  const raw = input && typeof input === "object" && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
  const answers: Record<string, string> = {};
  const missing: string[] = [];
  const invalid: string[] = [];
  for (const question of questions) {
    const value = trim(raw[question.key], 4000);
    if (value) answers[question.key] = value;
    else if (question.required) missing.push(question.label);
    if (value && question.key === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      invalid.push(question.label);
    }
    if (value && question.key === "telefone" && value.replace(/\D/g, "").length < 8) {
      invalid.push(question.label);
    }
  }
  return { answers, missing, invalid };
}

/** Número estável do documento por link: prévia e gerado mostram o mesmo. */
export function formDocumentNumber(linkId: string): string {
  const digest = createHash("sha256").update("document-form:" + linkId, "utf8").digest();
  return String(100000 + (digest.readUInt32BE(0) % 900000));
}

export type FormValuesInput = {
  variables: FormVariable[];
  company: Record<string, string>;
  contact: Record<string, string>;
  preset: Record<string, string>;
  answers: Record<string, string>;
  linkId: string;
  now?: Date;
};

/**
 * Monta valores + origem de cada chave na mesma ordem da geração interna:
 * contato, empresa, equipe (preset) e por último as respostas do cliente
 * (que só contêm chaves de pergunta). Prévia e documento gerado usam esta
 * mesma montagem, então o texto conferido é o texto gravado.
 */
export function buildFormValues(input: FormValuesInput) {
  const merged: Record<string, string> = {};
  const origins: Record<string, string> = {};
  const apply = (values: Record<string, string>, source: string) => {
    for (const [key, value] of Object.entries(values)) {
      const clean = trim(value, 4000);
      if (clean) {
        merged[key.toLowerCase()] = clean;
        origins[key.toLowerCase()] = source;
      }
    }
  };
  apply(input.contact, "contato");
  apply(input.preset, "equipe");
  apply(input.answers, "formulario");
  // Empresa vigente por último: preset/resposta nunca sobrescreve empresa_*.
  apply(input.company, "empresa");
  const now = input.now ?? new Date();
  if (!merged.data) {
    merged.data = now.toLocaleDateString("pt-BR");
    origins.data = "sistema";
  }
  const number = formDocumentNumber(input.linkId);
  if (!merged.documento) {
    merged.documento = number;
    origins.documento = "sistema";
  }
  if (!merged.protocolo) {
    merged.protocolo = number;
    origins.protocolo = "sistema";
  }
  return { merged, origins };
}

export function formPreview(
  body: string,
  input: FormValuesInput,
) {
  const { merged, origins } = buildFormValues(input);
  return { ...documentPreview(body, input.variables, merged, origins), values: merged, origins };
}

export function renderFormDocument(body: string, input: FormValuesInput) {
  const { merged, origins } = buildFormValues(input);
  return { content: renderTemplate(body, merged), values: merged, origins };
}

/** Próximo passo honesto: recebido não é assinado nem pago. */
export function formNextStep(kind: string): string {
  if (kind === "CONTRACT") {
    return "Contrato gerado e recebido pela equipe. Assinatura e pagamento ainda estão pendentes: a empresa prepara a assinatura dentro do documento e envia o link de cada parte. Nada foi assinado ou pago ainda.";
  }
  return "Documento gerado e recebido pela equipe. O próximo passo (assinatura ou pagamento, se houver) é enviado pela empresa. Nada foi assinado ou pago ainda.";
}
