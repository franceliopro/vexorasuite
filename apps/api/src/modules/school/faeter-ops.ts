import PDFDocument from "pdfkit";

/**
 * Regras puras da operação Faeter: aprovação EJA e certificado em lote.
 * Sem banco e sem canal — o controller resolve tenant/modelo/WhatsApp e
 * grava o histórico (school_document_issuances) com estas chaves.
 */

export const EJA_COURSES = ["Ensino Médio", "Completo"] as const;
export type EjaCourse = (typeof EJA_COURSES)[number];

/** Aceita só os dois cursos EJA combinados; qualquer outro é erro explícito. */
export function normalizeEjaCourse(input: unknown): EjaCourse {
  const value = String(input ?? "").trim().toLocaleLowerCase("pt-BR")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (value === "ensino medio" || value === "medio") return "Ensino Médio";
  if (value === "completo") return "Completo";
  throw new Error("Curso EJA deve ser Ensino Médio ou Completo.");
}

/** Competência AAAA-MM (mês da aprovação); padrão: mês corrente. */
export function normalizeCompetence(input: unknown, now = new Date()): string {
  const value = String(input ?? "").trim();
  if (!value) return now.toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new Error("Competência deve ser AAAA-MM.");
  return value;
}

const slug = (value: string) => value.trim().toLocaleLowerCase("pt-BR")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Idempotência EJA: um envio por aluno + curso + competência. */
export const ejaApprovalKey = (subjectId: string, course: EjaCourse, competence: string) =>
  `eja-approval:${subjectId}:${slug(course)}:${competence}`;

/** Anti-duplicação de certificado: um por participante + curso + turma/edição. */
export const certificateKey = (subjectKind: string, subjectId: string, courseName: string, cohort: string) =>
  `certificate:${subjectKind}:${subjectId}:${slug(courseName)}:${slug(cohort || "sem-turma")}`;

/**
 * Concluído para certificado: matrícula COMPLETED (se um dia existir) ou
 * todas as matérias registradas como COMPLETED. Desistente nunca conclui.
 * Participante de curso solto conclui pelo completedAt da participação.
 */
export function isCompletedEnrollment(status: string, progressStatuses: string[]): boolean {
  if (status === "DROPPED_OUT" || status === "SUSPENDED") return false;
  if (status === "COMPLETED") return true;
  return progressStatuses.length > 0 && progressStatuses.every((item) => item === "COMPLETED");
}

export type CertificateCalibration = {
  paper: "A4" | "A5" | "LETTER";
  orientation: "portrait" | "landscape";
  xMm: number;
  yMm: number;
  widthMm: number;
  fontSize: number;
  align: "left" | "center" | "right";
  font: "helvetica" | "times" | "courier";
  bold: boolean;
};

export const PAPER_MM: Record<CertificateCalibration["paper"], { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  LETTER: { width: 216, height: 279 },
};

export const DEFAULT_CALIBRATION: CertificateCalibration = {
  paper: "A4", orientation: "landscape", xMm: 25, yMm: 70, widthMm: 247,
  fontSize: 16, align: "center", font: "times", bold: false,
};

const num = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** Calibragem em mm validada contra o papel; fora da página é erro, não corte silencioso. */
export function normalizeCalibration(input: unknown): CertificateCalibration {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const paper = ["A4", "A5", "LETTER"].includes(String(raw.paper)) ? String(raw.paper) as CertificateCalibration["paper"] : DEFAULT_CALIBRATION.paper;
  const orientation = raw.orientation === "portrait" ? "portrait" : "landscape";
  const page = pageSizeMm({ paper, orientation });
  const calibration: CertificateCalibration = {
    paper,
    orientation,
    xMm: num(raw.xMm, DEFAULT_CALIBRATION.xMm),
    yMm: num(raw.yMm, DEFAULT_CALIBRATION.yMm),
    widthMm: num(raw.widthMm, Math.min(DEFAULT_CALIBRATION.widthMm, page.width - 50)),
    fontSize: Math.min(72, Math.max(6, num(raw.fontSize, DEFAULT_CALIBRATION.fontSize))),
    align: ["left", "center", "right"].includes(String(raw.align)) ? String(raw.align) as CertificateCalibration["align"] : "center",
    font: ["helvetica", "times", "courier"].includes(String(raw.font)) ? String(raw.font) as CertificateCalibration["font"] : "times",
    bold: raw.bold === true,
  };
  if (calibration.xMm < 0 || calibration.yMm < 0) throw new Error("Posição do certificado não pode ser negativa (mm).");
  if (calibration.widthMm < 20) throw new Error("Largura do texto do certificado deve ter ao menos 20 mm.");
  if (calibration.xMm + calibration.widthMm > page.width) {
    throw new Error(`Texto do certificado ultrapassa a largura do papel (${page.width} mm): ajuste posição/largura.`);
  }
  if (calibration.yMm >= page.height) throw new Error(`Posição vertical ultrapassa a altura do papel (${page.height} mm).`);
  return calibration;
}

export function pageSizeMm(calibration: Pick<CertificateCalibration, "paper" | "orientation">) {
  const paper = PAPER_MM[calibration.paper];
  return calibration.orientation === "landscape"
    ? { width: paper.height, height: paper.width }
    : { width: paper.width, height: paper.height };
}

const MM_TO_PT = 72 / 25.4;
const FONT_NAME: Record<CertificateCalibration["font"], { regular: string; bold: string }> = {
  helvetica: { regular: "Helvetica", bold: "Helvetica-Bold" },
  times: { regular: "Times-Roman", bold: "Times-Bold" },
  courier: { regular: "Courier", bold: "Courier-Bold" },
};

/**
 * PDF multipágina, 1 aluno por página, SOMENTE o texto variável do modelo
 * na posição calibrada — para imprimir sobre o papel pré-impresso. Nenhuma
 * arte, cabeçalho ou moldura é desenhada aqui.
 */
export function buildCertificatePdf(pages: string[], calibration: CertificateCalibration): Promise<Buffer> {
  if (!pages.length) return Promise.reject(new Error("Nenhum participante para gerar certificado."));
  const page = pageSizeMm(calibration);
  const doc = new PDFDocument({
    size: [page.width * MM_TO_PT, page.height * MM_TO_PT],
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    info: { Title: "Certificados — texto variável" },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  pages.forEach((text, index) => {
    if (index > 0) doc.addPage();
    doc.font(FONT_NAME[calibration.font][calibration.bold ? "bold" : "regular"])
      .fontSize(calibration.fontSize)
      .fillColor("#000000")
      .text(text, calibration.xMm * MM_TO_PT, calibration.yMm * MM_TO_PT, {
        width: calibration.widthMm * MM_TO_PT,
        align: calibration.align,
      });
  });
  doc.end();
  return done;
}
