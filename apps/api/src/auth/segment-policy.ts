/**
 * Isolamento por segmento escolar no backend.
 *
 * O módulo SCHOOL é compartilhado pela escola de música (music-school,
 * ex.: Fermata) e pela escola acadêmica (school, ex.: Faeter), mas as
 * capacidades exclusivas de cada segmento não são: turma/prova/mensalidade
 * InfinitePay são da acadêmica; plano individual/catálogo de música/
 * assinatura Asaas da matrícula são da escola de música. Sem esta trava,
 * qualquer empresa com SCHOOL chamava o endpoint do outro segmento só
 * montando a URL — a separação existia apenas no menu.
 *
 * Rotas compartilhadas legítimas (snapshot, cadastros, matrículas por link,
 * registros genéricos, prontuário) continuam liberadas para os dois.
 * Segmentos não escolares (vehicle-tracking, genérico) não são afetados:
 * Asaas da Rastreabem e demais empresas segue intacto.
 */

export const MUSIC_SCHOOL_SEGMENT = "music-school";
export const ACADEMIC_SCHOOL_SEGMENT = "school";

/** Segmento efetivo: o gravado; legado sem segmento com SCHOOL contratado é acadêmico (mesma regra de resolveSegmentProfile). */
export function effectiveSegmentId(segmentId: string, tenantModules: readonly string[]): string {
  if (segmentId === MUSIC_SCHOOL_SEGMENT || segmentId === ACADEMIC_SCHOOL_SEGMENT) return segmentId;
  // SCHOOL contratado é explícito: segmento ausente/desconhecido resolve
  // acadêmico em vez de liberar os dois segmentos escolares. Segmentos
  // conhecidos não escolares preservam o próprio perfil.
  if (tenantModules.includes("SCHOOL") && !["vehicle-tracking", "generic"].includes(segmentId)) return ACADEMIC_SCHOOL_SEGMENT;
  return segmentId;
}

/** Registros individuais da escola de música (plano/aula individual e seu financeiro). */
const MUSIC_ONLY_RECORD_KINDS = new Set([
  "CLASS",
  "SESSION",
  "LESSON_PLAN",
  "LESSON_SUMMARY",
  "PAYMENT_RECEIPT",
  "MARK_OVERDUE",
  "CANCELLATION_DECISION",
]);
/** Registros acadêmicos (matéria da turma). */
const ACADEMIC_ONLY_RECORD_KINDS = new Set(["SUBJECT", "GRADE"]);

const MUSIC_ONLY_PATHS: RegExp[] = [
  /^music-school(?:\/|$)/,
  /^school\/(?:default-courses|seed-default-courses)(?:\/|$)/,
  /^school-enrollments\/templates\/fermata(?:\/|$)/,
  /^school\/reminders(?:\/|$)/,
  // Assinatura Asaas da matrícula é o financeiro da escola de música.
  /^school\/enrollments\/[^/]+\/subscription(?:\/|$)/,
  /^integrations\/asaas(?:\/|$)/,
];

const ACADEMIC_ONLY_PATHS: RegExp[] = [
  /^school\/(?:cohorts|cohort-lessons)(?:\/|$)/,
  /^school\/enrollments\/[^/]+\/(?:subject-progress|dropout|reactivate|tuition-charge)(?:\/|$)/,
  /^school\/tuition-charges(?:\/|$)/,
  // Painel do professor/provas/apresentação são da escola acadêmica.
  // presentation-public é público por código e nem chega ao guard autenticado.
  /^school-teacher\/(?!presentation-public(?:\/|$))/,
  /^school-library(?:\/|$)/,
  /^integrations\/infinitepay(?:\/|$)/,
];

export interface SegmentRouteInput {
  path: string;
  method?: string;
  /** body.kind quando a rota é school/records. */
  recordKind?: unknown;
  /** body.paired quando a rota é school/attendances. */
  pairedAttendance?: unknown;
  /** ?provider= nas rotas finance/*. */
  financeProvider?: unknown;
}

/**
 * Devolve a mensagem de negação quando a rota é exclusiva do outro
 * segmento escolar; null quando liberada.
 */
export function segmentRouteDenial(segmentId: string, input: SegmentRouteInput): string | null {
  if (segmentId !== MUSIC_SCHOOL_SEGMENT && segmentId !== ACADEMIC_SCHOOL_SEGMENT) return null;
  const p = input.path.replace(/^\/api\//, "").replace(/^\//, "").split("?")[0] ?? "";
  const music = segmentId === MUSIC_SCHOOL_SEGMENT;

  if (music && ACADEMIC_ONLY_PATHS.some((re) => re.test(p))) {
    return "Este recurso é da escola acadêmica e não está disponível para aulas particulares.";
  }
  if (!music && MUSIC_ONLY_PATHS.some((re) => re.test(p))) {
    return "Este recurso é da escola de música e não está disponível para a escola acadêmica.";
  }

  if (/^school\/records$/.test(p) && typeof input.recordKind === "string") {
    if (!music && MUSIC_ONLY_RECORD_KINDS.has(input.recordKind)) {
      return "Registro de aula individual é da escola de música e não está disponível para a escola acadêmica.";
    }
    if (music && ACADEMIC_ONLY_RECORD_KINDS.has(input.recordKind)) {
      return "Registro acadêmico (matéria/nota de turma) não está disponível para aulas particulares.";
    }
  }

  // Presença pareada aluno+professor é a aula individual da escola de música;
  // a acadêmica registra chamada coletiva em cohort-lessons.
  if (!music && /^school\/attendances$/.test(p) && input.pairedAttendance === true) {
    return "Presença de aula individual é da escola de música; use a chamada coletiva da turma.";
  }

  if (/^finance(?:\/|$)/.test(p) && typeof input.financeProvider === "string") {
    const provider = input.financeProvider.trim().toUpperCase();
    if (!music && provider === "ASAAS") {
      return "Financeiro Asaas não está disponível para a escola acadêmica (InfinitePay).";
    }
    if (music && provider === "INFINITEPAY") {
      return "Financeiro InfinitePay não está disponível para aulas particulares (Asaas).";
    }
  }

  return null;
}
