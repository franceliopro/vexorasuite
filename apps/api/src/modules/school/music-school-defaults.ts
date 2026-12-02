/** Cursos padrão da modalidade Aulas particulares.
 * A lista é a sugestão inicial: Violão, Baixo, Teclado, Bateria, Sax, Canto,
 * Musicoterapia, Musicalização Infantil e Mentoria, Workshop e Oficinas.
 * Outros cursos entram depois, pelo catálogo. As capas ficam em
 * apps/web/public/courses e são exibidas em 16:9.
 * Nenhum dado de outra empresa é copiado: o seed é sempre tenant-scoped.
 */
export const MUSIC_SCHOOL_DEFAULT_COURSES = [
  {
    name: "Violão",
    kind: "COURSE",
    level: "Iniciante",
    durationLabel: "50 min",
    tuitionAmountCents: 38000,
    imageUrl: "/courses/violao.jpg",
    summary: "Acordes, ritmo e afinação para tocar as primeiras músicas com confiança.",
  },
  {
    name: "Baixo",
    kind: "COURSE",
    level: "Iniciante",
    durationLabel: "50 min",
    tuitionAmountCents: 38000,
    imageUrl: "/courses/baixo.jpg",
    summary: "Linha de baixo, tempo e groove para acompanhar a banda desde a primeira aula.",
  },
  {
    name: "Teclado",
    kind: "COURSE",
    level: "Iniciante",
    durationLabel: "50 min",
    tuitionAmountCents: 38000,
    imageUrl: "/courses/teclado.jpg",
    summary: "Notas, escalas e coordenação das mãos em canções simples e progressivas.",
  },
  {
    name: "Bateria",
    kind: "COURSE",
    level: "Iniciante",
    durationLabel: "50 min",
    tuitionAmountCents: 38000,
    imageUrl: "/courses/bateria.jpg",
    summary: "Postura, batidas básicas e independência para manter o ritmo da música.",
  },
  {
    name: "Sax",
    kind: "COURSE",
    level: "Iniciante",
    durationLabel: "50 min",
    tuitionAmountCents: 38000,
    imageUrl: "/courses/sax.jpg",
    summary: "Embocadura, respiração e as primeiras notas do saxofone com exercícios curtos.",
  },
  {
    name: "Canto",
    kind: "COURSE",
    level: "Iniciante",
    durationLabel: "50 min",
    tuitionAmountCents: 38000,
    imageUrl: "/courses/canto.jpg",
    summary: "Respiração, afinação e interpretação vocal com repertório adequado ao aluno.",
  },
  {
    name: "Musicoterapia",
    kind: "COURSE",
    level: "Todos os níveis",
    durationLabel: "50 min",
    tuitionAmountCents: 90000,
    imageUrl: "/courses/musicoterapia.jpg",
    summary: "Sessões musicais para bem-estar, comunicação, movimento e inclusão.",
  },
  {
    name: "Musicalização Infantil",
    kind: "COURSE",
    level: "Iniciante",
    durationLabel: "50 min",
    tuitionAmountCents: 43000,
    imageUrl: "/courses/musicalizacao-infantil.jpg",
    summary: "Sons, ritmo, cantigas e movimento para estimular a musicalidade na infância.",
  },
  {
    name: "Mentoria, Workshop e Oficinas",
    kind: "COURSE",
    level: "Todos os níveis",
    durationLabel: "1 hora",
    tuitionAmountCents: 70000,
    imageUrl: "/courses/mentoria.jpg",
    summary: "Mentoria individual, workshops e oficinas aplicadas para aprendizado prático. Valor 700,00/hora.",
  },
] as const;

export type MusicSchoolDefaultCourse = (typeof MUSIC_SCHOOL_DEFAULT_COURSES)[number];

export function musicSchoolDefaultCourses(): MusicSchoolDefaultCourse[] {
  return [...MUSIC_SCHOOL_DEFAULT_COURSES];
}

/** Capa gerada pelo próprio código ou ausente.
 * Serve só para atualizar o padrão antigo; nunca substitui foto enviada pelo dono.
 *
 * Versões anteriores da escola criaram capas em três formatos: SVG embutido em
 * data URI, imagem de texto do placehold.co (primeira versão) e o campo vazio.
 * Os três são arte de produto, então o seed pode trocá-los pela capa atual.
 * Qualquer outro valor (`/courses/...`, upload do tenant, https do dono) é
 * tratado como escolha do dono e fica intacto.
 */
export function isPlaceholderCourseImage(imageUrl: string | null | undefined): boolean {
  const value = (imageUrl ?? "").trim();
  if (value === "") return true;
  if (/^data:image\/svg\+xml/i.test(value)) return true;
  return /^https?:\/\/(?:[\w-]+\.)?placehold\.co\//i.test(value);
}

/** Pasta do drive da empresa onde as capas padrão ficam quando são importadas.
 * O nome é visível na pessoa, então não carrega id nem slug de outra empresa.
 */
export const COURSE_COVER_FOLDER = "/Escola/Capas dos cursos";

/** Nome do arquivo que a capa padrão usa no build do app (ex.: `sax.jpg`). */
const DEFAULT_COVER_FILE = /^\/courses\/([a-z0-9-]+)\.jpg$/;

export function defaultCoverFileName(imageUrl: string | null | undefined): string | null {
  const match = DEFAULT_COVER_FILE.exec((imageUrl ?? "").trim());
  return match ? `${match[1]}.jpg` : null;
}
