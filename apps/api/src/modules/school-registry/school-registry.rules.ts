import { BadRequestException } from "@nestjs/common";

function text(value: unknown, label: string, max = 255): string {
  if (typeof value !== "string") throw new BadRequestException(`${label} é obrigatório.`);
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (!cleaned) throw new BadRequestException(`${label} é obrigatório.`);
  if (cleaned.length > max) throw new BadRequestException(`${label} deve ter no máximo ${max} caracteres.`);
  return cleaned;
}

function optionalText(value: unknown, label: string, max = 255): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") throw new BadRequestException(`${label} inválido.`);
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  if (cleaned.length > max) throw new BadRequestException(`${label} deve ter no máximo ${max} caracteres.`);
  return cleaned;
}

function optionalLongText(value: unknown, label: string, max = 5000): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") throw new BadRequestException(`${label} inválido.`);
  const cleaned = value.replace(/\r\n/g, "\n").trim();
  if (!cleaned) return null;
  if (cleaned.length > max) throw new BadRequestException(`${label} deve ter no máximo ${max} caracteres.`);
  return cleaned;
}

function optionalEmail(value: unknown): string | null | undefined {
  const email = optionalText(value, "E-mail", 320);
  if (email === undefined || email === null) return email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException("E-mail inválido.");
  return email.toLowerCase();
}

function optionalCents(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100_000_000) {
    throw new BadRequestException("Mensalidade inválida.");
  }
  return parsed;
}

function optionalHttpsUrl(value: unknown, label: string): string | null | undefined {
  const url = optionalText(value, label, 2000);
  if (url === undefined || url === null) return url;
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new BadRequestException(`${label} inválido.`); }
  if (parsed.protocol !== "https:") throw new BadRequestException(`${label} deve usar HTTPS.`);
  return parsed.toString();
}

function optionalBool(value: unknown, fallback = true): boolean {
  if (value === undefined) return fallback;
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new BadRequestException("Situação inválida.");
}

export function parseRegistryStudent(body: Record<string, unknown>) {
  return {
    name: text(body?.name, "Nome do aluno", 120),
    email: optionalEmail(body?.email),
    phone: optionalText(body?.phone, "Telefone", 40),
    cpf: optionalText(body?.cpf, "CPF", 40),
    addressLine: optionalText(body?.addressLine, "Endereço", 500),
    notes: optionalLongText(body?.notes, "Observações", 5000),
    active: optionalBool(body?.active, true),
  };
}

export function parseRegistryCourse(body: Record<string, unknown>) {
  return {
    name: text(body?.name, "Nome do curso", 120),
    summary: optionalLongText(body?.summary, "Descrição", 2000),
    whatWillBeTaught: optionalLongText(body?.whatWillBeTaught, "O que será ensinado", 5000),
    level: optionalText(body?.level, "Nível", 80),
    durationLabel: optionalText(body?.durationLabel, "Duração", 80),
    tuitionAmountCents: optionalCents(body?.tuitionAmountCents),
    imageUrl: optionalHttpsUrl(body?.imageUrl, "Imagem do curso"),
    active: optionalBool(body?.active, true),
  };
}

export function parseRegistryTeacher(body: Record<string, unknown>) {
  return {
    name: text(body?.name, "Nome do professor", 120),
    email: optionalEmail(body?.email),
    phone: optionalText(body?.phone, "Telefone", 40),
    cpf: optionalText(body?.cpf, "CPF", 40),
    formation: optionalText(body?.formation, "Formação", 255),
    notes: optionalLongText(body?.notes, "Observações", 5000),
    active: optionalBool(body?.active, true),
  };
}
