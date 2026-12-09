/**
 * Regra central Faeter: participante de curso solto é Lead (sem login),
 * administrado fora da base de alunos do produto principal (Bacharel).
 * A elegibilidade de campanha é calculada do estado atual — nunca de
 * lista manual: matrícula ativa no principal suprime remarketing de
 * prospecto; desistência move para winback; retorno sai do winback.
 * Histórico de cursos soltos nunca é apagado nas transições.
 */

export type LooseCourseParticipation = {
  courseName: string;
  edition?: string;
  at: string;
  origin?: string;
  consent?: boolean;
  completedAt?: string;
};

export type MainEnrollmentState = {
  courseName: string;
  status: "ACTIVE" | "DROPOUT" | "COMPLETED";
  at: string;
};

export type LeadAudience = "prospect" | "student" | "winback" | "opted-out" | "none";

type Metadata = Record<string, unknown>;

const object = (value: unknown): Metadata =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Metadata) : {};

export function looseCourseParticipations(metadata: unknown): LooseCourseParticipation[] {
  const list = object(metadata).looseCourseParticipations;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const row = object(item);
    const courseName = typeof row.courseName === "string" ? row.courseName.trim() : "";
    if (!courseName) return [];
    return [{
      courseName,
      ...(typeof row.edition === "string" && row.edition.trim() ? { edition: row.edition.trim() } : {}),
      at: typeof row.at === "string" ? row.at : "",
      ...(typeof row.origin === "string" && row.origin.trim() ? { origin: row.origin.trim() } : {}),
      ...(typeof row.consent === "boolean" ? { consent: row.consent } : {}),
      ...(typeof row.completedAt === "string" && row.completedAt ? { completedAt: row.completedAt } : {}),
    }];
  });
}

export function mainEnrollment(metadata: unknown): MainEnrollmentState | null {
  const row = object(object(metadata).mainEnrollment);
  const courseName = typeof row.courseName === "string" ? row.courseName.trim() : "";
  const status = row.status === "ACTIVE" || row.status === "DROPOUT" || row.status === "COMPLETED" ? row.status : null;
  if (!courseName || !status) return null;
  return { courseName, status, at: typeof row.at === "string" ? row.at : "" };
}

/** Audiência calculada do estado atual da pessoa. */
export function leadAudience(metadata: unknown): LeadAudience {
  const meta = object(metadata);
  if (meta.campaignOptOut === true) return "opted-out";
  const main = mainEnrollment(meta);
  if (main?.status === "ACTIVE") return "student";
  if (main?.status === "DROPOUT") return "winback";
  if (looseCourseParticipations(meta).length) return "prospect";
  return "none";
}

export function campaignEligible(metadata: unknown, campaign: "prospect" | "winback"): boolean {
  return leadAudience(metadata) === campaign;
}

const timeline = (meta: Metadata, entry: Record<string, unknown>): Metadata => {
  const current = Array.isArray(meta.leadTimeline) ? meta.leadTimeline : [];
  return { ...meta, leadTimeline: [...current, entry].slice(-100) };
};

/** Registra participação deduplicada por curso+edição, sem exigir login. */
export function registerLooseCourseParticipation(
  metadata: unknown,
  participation: Omit<LooseCourseParticipation, "at"> & { at?: string },
): Metadata {
  const meta = object(metadata);
  const courseName = participation.courseName.trim();
  const edition = participation.edition?.trim() || undefined;
  const existing = looseCourseParticipations(meta);
  const duplicate = existing.some(
    (item) => item.courseName.toLocaleLowerCase("pt-BR") === courseName.toLocaleLowerCase("pt-BR")
      && (item.edition ?? "") === (edition ?? ""),
  );
  // Re-registro da mesma edição atualiza conclusão/consentimento sem duplicar:
  // é assim que a secretaria marca "concluiu" para o certificado em lote.
  const next = duplicate
    ? existing.map((item) => item.courseName.toLocaleLowerCase("pt-BR") === courseName.toLocaleLowerCase("pt-BR") && (item.edition ?? "") === (edition ?? "")
      ? { ...item, ...(participation.completedAt ? { completedAt: participation.completedAt } : {}), ...(typeof participation.consent === "boolean" ? { consent: participation.consent } : {}) }
      : item)
    : [...existing, {
      courseName,
      ...(edition ? { edition } : {}),
      at: participation.at ?? new Date().toISOString(),
      ...(participation.origin ? { origin: participation.origin } : {}),
      ...(typeof participation.consent === "boolean" ? { consent: participation.consent } : {}),
      ...(participation.completedAt ? { completedAt: participation.completedAt } : {}),
    }];
  return timeline(
    { ...meta, looseCourseParticipations: next, leadKind: "loose-course" },
    { type: "loose-course-participation", courseName, edition: edition ?? null, at: participation.at ?? new Date().toISOString() },
  );
}

function setMain(metadata: unknown, state: MainEnrollmentState): Metadata {
  const meta = object(metadata);
  return timeline(
    { ...meta, mainEnrollment: state },
    { type: `main-enrollment-${state.status.toLowerCase()}`, courseName: state.courseName, at: state.at },
  );
}

/** Conversão: vira aluno do principal e sai do remarketing de prospecto. */
export const enrollMainCourse = (metadata: unknown, courseName: string, at = new Date().toISOString()) =>
  setMain(metadata, { courseName: courseName.trim(), status: "ACTIVE", at });

/** Desistência do principal: entra na fila separada de winback. */
export const dropoutMainCourse = (metadata: unknown, courseName: string, at = new Date().toISOString()) =>
  setMain(metadata, { courseName: courseName.trim(), status: "DROPOUT", at });

/** Reativação/rematrícula: sai do winback e volta a aluno. */
export const reactivateMainCourse = enrollMainCourse;

export function setCampaignOptOut(metadata: unknown, optOut: boolean): Metadata {
  return { ...object(metadata), campaignOptOut: optOut };
}

/** Segmentação por curso/turma: só prospectos elegíveis daquele curso. */
export function prospectSegment<T extends { metadata: unknown }>(contacts: T[], courseName: string, edition?: string): T[] {
  const wanted = courseName.trim().toLocaleLowerCase("pt-BR");
  return contacts.filter((contact) =>
    campaignEligible(contact.metadata, "prospect")
    && looseCourseParticipations(contact.metadata).some(
      (item) => item.courseName.toLocaleLowerCase("pt-BR") === wanted && (!edition || item.edition === edition),
    ));
}
