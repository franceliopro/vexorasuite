import sanitizeHtml from "sanitize-html";

/**
 * Biblioteca HTML da escola (apostilas, slides, provas, aulas).
 *
 * Segurança em camadas — o HTML do autor NUNCA executa no domínio principal:
 * 1. Sanitização na escrita (este arquivo): remove script/iframe/object/embed/
 *    form/meta/base/link, handlers on*, URLs javascript:/data:text/html e CSS
 *    com url()/@import/expression(). O <style> da apostila é preservado (sem
 *    url()/@import) para não destruir o layout dos slides/apostila.
 * 2. Entrega: o conteúdo só é exibido em <iframe sandbox=""> (sem
 *    allow-scripts e sem allow-same-origin) via srcDoc na UI, e o endpoint de
 *    conteúdo responde com CSP `sandbox; default-src 'none'; ...`. Mesmo que
 *    algo escape do sanitizador, não há JS nem acesso à origem do Véxora.
 */

export const LIBRARY_KINDS = ["WORKBOOK", "SLIDES", "EXAM", "LESSON"] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];

export const LIBRARY_VISIBILITIES = ["STUDENT", "TEACHER", "BOTH"] as const;
export type LibraryVisibility = (typeof LIBRARY_VISIBILITIES)[number];

export const MANAGER_ROLES = ["OWNER", "ADMIN", "MANAGER"] as const;
export const isManagerRole = (role: string) => (MANAGER_ROLES as readonly string[]).includes(role);

export const MAX_HTML_CHARS = 3_000_000;
const MAX_DATA_URI = 2_000_000;
const IMAGE_DATA_URI = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;

/** Remove do CSS tudo que busca recurso externo ou executa: url(), @import, expression(), javascript:, behavior, -moz-binding. */
export function cleanCss(css: string): string {
  return css
    .replace(/@import[^;{}]*(?:;|$)/gi, "")
    .replace(/url\s*\([^)]*\)/gi, "none")
    .replace(/expression\s*\([^)]*\)/gi, "none")
    .replace(/javascript\s*:/gi, "")
    .replace(/behavior\s*:[^;}]*/gi, "")
    .replace(/-moz-binding\s*:[^;}]*/gi, "")
    .replace(/<\/?\s*style[^>]*>/gi, "");
}

function cleanAttribs(attribs: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [name, value] of Object.entries(attribs)) {
    const key = name.toLowerCase();
    if (key.startsWith("on") || key === "srcdoc" || key === "formaction" || key === "xlink:href") continue;
    next[key] = key === "style" ? cleanCss(value) : value;
  }
  return next;
}

const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "div", "span", "section", "article",
  "header", "footer", "main", "nav", "aside", "br", "hr", "b", "strong", "i",
  "em", "u", "s", "strike", "del", "ins", "code", "pre", "blockquote", "ul",
  "ol", "li", "dl", "dt", "dd", "a", "img", "figure", "figcaption", "table",
  "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
  "small", "sub", "sup", "mark", "abbr", "cite", "q", "time", "details",
  "summary", "picture", "source",
];

/**
 * Sanitiza o HTML enviado (documento completo ou fragmento). O <style> é
 * extraído, limpo e recolocado no início; <head>/<title>/<script> somem.
 * Lança erro se vazio ou acima do limite — nunca grava HTML cru.
 */
export function sanitizeMaterialHtml(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Envie o HTML do material ou um link externo.");
  }
  if (value.length > MAX_HTML_CHARS) {
    throw new Error(`O HTML excede o limite de ${MAX_HTML_CHARS} caracteres.`);
  }
  const styles: string[] = [];
  const withoutStyles = value.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_m, css: string) => {
    const cleaned = cleanCss(css).trim();
    if (cleaned) styles.push(cleaned);
    return "";
  });
  // Descarta head/title/meta/link/base inteiros (o style já foi extraído).
  const bodyOnly = withoutStyles
    .replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi, "")
    .replace(/<\/?(?:html|body)\b[^>]*>/gi, "");

  const clean = sanitizeHtml(bodyOnly, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      "*": ["class", "id", "style", "title", "lang", "dir"],
      a: ["href", "target", "rel", "class", "id", "style", "title"],
      img: ["src", "alt", "title", "class", "id", "style", "width", "height", "loading"],
      source: ["src", "type"],
      td: ["colspan", "rowspan", "class", "id", "style"],
      th: ["colspan", "rowspan", "scope", "class", "id", "style"],
      col: ["span", "class", "style"],
      ol: ["start", "type", "class", "id", "style"],
      li: ["value", "class", "id", "style"],
      time: ["datetime", "class", "id", "style"],
      abbr: ["title", "class", "id", "style"],
    },
    allowedSchemes: ["https", "mailto", "tel"],
    allowedSchemesByTag: { a: ["https", "mailto", "tel"], img: ["https", "data"], source: ["https"] },
    allowedSchemesAppliedToAttributes: ["href", "src"],
    allowProtocolRelative: false,
    transformTags: {
      "*": (_tagName, attribs) => ({ tagName: _tagName, attribs: cleanAttribs(attribs) }),
      a: (tagName, attribs) => {
        const next = cleanAttribs(attribs);
        if (next.href) {
          next.target = "_blank";
          next.rel = "noopener noreferrer";
        }
        return { tagName, attribs: next };
      },
      img: (tagName, attribs) => {
        const next = cleanAttribs(attribs);
        const src = next.src || "";
        if (src.startsWith("data:") && (!IMAGE_DATA_URI.test(src) || src.length > MAX_DATA_URI)) {
          return { tagName: "span", attribs: {} };
        }
        if (!src) return { tagName: "span", attribs: {} };
        return { tagName, attribs: { ...next, loading: "lazy" } };
      },
      source: (tagName, attribs) => {
        const next = cleanAttribs(attribs);
        if (!next.src || !/^https:\/\//i.test(next.src)) return { tagName: "span", attribs: {} };
        return { tagName, attribs: next };
      },
    },
  }).trim();

  if (!clean && !styles.length) throw new Error("O HTML enviado não tem conteúdo aproveitável após a sanitização.");
  const styleBlock = styles.length ? `<style>${styles.join("\n")}</style>` : "";
  return styleBlock + clean;
}

const PRIVATE_HOST =
  /^(?:localhost|.*\.local|.*\.internal|127(?:\.\d{1,3}){3}|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|169\.254(?:\.\d{1,3}){2}|0\.0\.0\.0|\[?::1\]?|\[?f[cd][0-9a-f:]*\]?)$/i;

/**
 * Link externo controlado: só HTTPS público, sem credencial embutida e sem
 * host privado/local (evita apontar a biblioteca para a rede interna).
 */
export function externalMaterialUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 2000) {
    throw new Error("Informe o link externo (https) do material.");
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("O link externo deve ser uma URL válida.");
  }
  if (url.protocol !== "https:") throw new Error("O link externo deve usar HTTPS.");
  if (url.username || url.password) throw new Error("O link externo não pode conter usuário/senha.");
  if (!url.hostname.includes(".") || PRIVATE_HOST.test(url.hostname)) {
    throw new Error("O link externo deve apontar para um site público.");
  }
  return url.toString();
}

export function parseLibraryKind(value: unknown): LibraryKind {
  if (typeof value === "string" && (LIBRARY_KINDS as readonly string[]).includes(value)) {
    return value as LibraryKind;
  }
  throw new Error(`Tipo de material inválido. Use ${LIBRARY_KINDS.join(", ")}.`);
}

export function parseLibraryVisibility(value: unknown): LibraryVisibility {
  if (value === undefined || value === null || value === "") return "BOTH";
  if (typeof value === "string" && (LIBRARY_VISIBILITIES as readonly string[]).includes(value)) {
    return value as LibraryVisibility;
  }
  throw new Error(`Visibilidade inválida. Use ${LIBRARY_VISIBILITIES.join(", ")}.`);
}

export interface MaterialLike {
  courseId: string | null;
  subjectId: string | null;
  visibility: string;
  active: boolean;
  createdById: string;
}

export interface EnrollmentAccess {
  /** Curso da turma da matrícula ativa. */
  courseId: string;
  modality: string;
  /** Matérias do currículo do curso (ids), em ordem curricular. */
  subjectIds: string[];
  /** Matérias liberadas: online = pagas/concluídas; presencial = todas. */
  unlockedSubjectIds: string[];
}

export interface LibraryActor {
  role: string;
  userId: string;
  isTeacher: boolean;
  isStudent: boolean;
  enrollments: EnrollmentAccess[];
}

/** Quem pode enviar/editar: OWNER/ADMIN/MANAGER ou professor vinculado. Professor só edita o que ele criou. */
export function canAuthorMaterial(actor: LibraryActor, material?: MaterialLike): boolean {
  if (isManagerRole(actor.role)) return true;
  if (!actor.isTeacher) return false;
  return !material || material.createdById === actor.userId;
}

/**
 * Leitura:
 * - responsável (OWNER/ADMIN/MANAGER): tudo do tenant;
 * - professor vinculado: visibilidade TEACHER/BOTH (e o que ele mesmo criou);
 * - aluno: visibilidade STUDENT/BOTH + matrícula ATIVA compatível. Material de
 *   matéria em turma ONLINE só com a matéria liberada (mensalidade paga ou
 *   concluída); material só de curso (sem matéria) é geral do curso; material
 *   sem curso/matéria é geral da biblioteca para aluno com matrícula ativa.
 */
export function canReadMaterial(actor: LibraryActor, material: MaterialLike): boolean {
  if (isManagerRole(actor.role)) return true;
  if (!material.active) return material.createdById === actor.userId && actor.isTeacher;
  if (actor.isTeacher && (material.visibility === "TEACHER" || material.visibility === "BOTH" || material.createdById === actor.userId)) {
    return true;
  }
  if (!actor.isStudent) return false;
  if (material.visibility !== "STUDENT" && material.visibility !== "BOTH") return false;
  if (!actor.enrollments.length) return false;
  if (!material.courseId && !material.subjectId) return true;
  return actor.enrollments.some((enrollment) => {
    if (material.subjectId) {
      if (!enrollment.subjectIds.includes(material.subjectId)) return false;
      if (material.courseId && material.courseId !== enrollment.courseId) return false;
      return enrollment.modality !== "ONLINE" || enrollment.unlockedSubjectIds.includes(material.subjectId);
    }
    return material.courseId === enrollment.courseId;
  });
}
