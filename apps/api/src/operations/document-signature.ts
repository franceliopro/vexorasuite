import { createHash } from "node:crypto";
import { object, trim } from "./document-helpers";

/**
 * Assinatura genérica dentro do documento visual (Fatia 3).
 * Funções puras: estado, nomes padrão dos signatários e validação da
 * entrada. As primitivas seguras (token só hash, normalização de campos,
 * imagem do canvas e PDF final com auditoria) são reutilizadas de
 * modules/school-enrollments/signature, sem alterar o fluxo escolar.
 */

export type SignatureState =
  | "WAITING_CONTRACTOR"
  | "WAITING_CONTRACTED"
  | "COMPLETED"
  | "CANCELLED"
  | "EXPIRED";

export const SIGNATURE_STATE_LABELS: Record<SignatureState, string> = {
  WAITING_CONTRACTOR: "Aguardando contratante",
  WAITING_CONTRACTED: "Aguardando contratado",
  COMPLETED: "Assinado pelas duas partes",
  CANCELLED: "Assinatura cancelada",
  EXPIRED: "Assinatura expirada",
};

export const SIGNATURE_BLOCKED_MESSAGES: Partial<Record<SignatureState, string>> = {
  CANCELLED: "Esta assinatura foi cancelada pela empresa. Peça um novo link para continuar.",
  EXPIRED: "Este link de assinatura expirou. Peça um novo link à empresa.",
};

/** Estado efetivo: expiração é calculada, nunca fingida como concluída. */
export function signatureState(
  request: { status: string; expiresAt?: Date | string | null; cancelledAt?: Date | string | null },
  now: Date = new Date(),
): SignatureState {
  if (request.status === "COMPLETED") return "COMPLETED";
  if (request.status === "CANCELLED" || request.cancelledAt) return "CANCELLED";
  if (request.expiresAt && new Date(request.expiresAt).getTime() <= now.getTime()) return "EXPIRED";
  return request.status === "WAITING_CONTRACTED" ? "WAITING_CONTRACTED" : "WAITING_CONTRACTOR";
}

export function isSignatureActive(state: SignatureState): boolean {
  return state === "WAITING_CONTRACTOR" || state === "WAITING_CONTRACTED";
}

/** Hash do texto congelado que será assinado (mesmo critério do fluxo escolar). */
export function documentBodyHash(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}

export type SignerNames = {
  contractorName: string;
  contractorEmail: string | null;
  contractedName: string;
  contractedEmail: string | null;
};

/**
 * Nomes padrão a partir do documento gerado: contratante é o cliente
 * (contato/respostas do formulário) e contratado é a empresa. A equipe
 * confere e pode corrigir antes de preparar — nada é inventado em silêncio.
 */
export function defaultSignerNames(
  document: { contactName?: string | null; values?: unknown },
  tenantName: string,
): SignerNames {
  const values = object(document.values);
  const contractorName =
    trim(document.contactName, 160) ||
    trim(values.nome_cliente, 160) ||
    trim(values.empresa, 160) ||
    "Contratante";
  const contractedName =
    trim(values.empresa_nome, 160) || trim(tenantName, 160) || "Contratado";
  const email = (value: unknown) => {
    const clean = trim(value, 200);
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) ? clean : null;
  };
  return {
    contractorName,
    contractorEmail: email(values.email),
    contractedName,
    contractedEmail: null,
  };
}

/** Limpa/valida nomes e e-mails informados pela equipe. */
export function cleanSignerNames(
  input: unknown,
  defaults: SignerNames,
): { signers: SignerNames; errors: string[] } {
  const raw = object(input);
  const errors: string[] = [];
  const name = (value: unknown, fallback: string, label: string) => {
    const clean = trim(value, 160);
    if (value !== undefined && value !== null && String(value).trim() && !clean) {
      errors.push(label);
      return fallback;
    }
    return clean || fallback;
  };
  const email = (value: unknown, fallback: string | null, label: string) => {
    if (value === undefined || value === null || !String(value).trim()) return fallback;
    const clean = trim(value, 200);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      errors.push(label);
      return fallback;
    }
    return clean;
  };
  const signers: SignerNames = {
    contractorName: name(raw.contractorName, defaults.contractorName, "nome do contratante"),
    contractorEmail: email(raw.contractorEmail, defaults.contractorEmail, "e-mail do contratante"),
    contractedName: name(raw.contractedName, defaults.contractedName, "nome do contratado"),
    contractedEmail: email(raw.contractedEmail, defaults.contractedEmail, "e-mail do contratado"),
  };
  if (!signers.contractorName) errors.push("nome do contratante");
  if (!signers.contractedName) errors.push("nome do contratado");
  return { signers, errors: [...new Set(errors)] };
}

export type SignInput = { method: "TYPED" | "DRAWN"; typedName: string };

/** Validação pura do ato de assinar: consentimento explícito é obrigatório. */
export function cleanSignInput(
  input: unknown,
): { value: SignInput | null; error: string | null } {
  const raw = object(input);
  if (raw.consent !== true) {
    return { value: null, error: "Confirme o consentimento para assinar." };
  }
  const method = raw.method === "TYPED" ? "TYPED" : raw.method === "DRAWN" ? "DRAWN" : null;
  if (!method) {
    return { value: null, error: "Escolha assinar com nome cursivo ou desenhando." };
  }
  const typedName = trim(raw.typedName, 160);
  if (method === "TYPED" && typedName.split(/\s+/).filter(Boolean).length < 2) {
    return { value: null, error: "Digite seu nome completo para assinar em fonte cursiva." };
  }
  return { value: { method, typedName }, error: null };
}

/** Próximo passo honesto depois de assinar: pagamento não é fingido. */
export function signatureNextStep(state: SignatureState): string {
  if (state === "COMPLETED") {
    return "Contrato assinado pelas duas partes e PDF final gerado com hash e trilha de auditoria. Pagamento, se houver, continua sendo um passo separado.";
  }
  if (state === "WAITING_CONTRACTED") {
    return "Contratante já assinou. Falta o contratado assinar pelo link dele.";
  }
  if (state === "WAITING_CONTRACTOR") {
    return "Falta o contratante assinar pelo link dele. Nada está assinado ainda.";
  }
  return SIGNATURE_BLOCKED_MESSAGES[state] ?? "";
}
