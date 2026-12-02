import fs from "node:fs";
import path from "node:path";
import { COURSE_COVER_FOLDER, defaultCoverFileName, isPlaceholderCourseImage, musicSchoolDefaultCourses } from "./music-school-defaults";

/**
 * O seed só pode trocar a capa de um curso quando ela é arte gerada pelo
 * produto. Foto enviada pelo dono nunca é sobrescrita.
 */
describe("isPlaceholderCourseImage", () => {
  it("reconhece as três gerações de arte antiga como substituíveis", () => {
    expect(isPlaceholderCourseImage("")).toBe(true);
    expect(isPlaceholderCourseImage(null)).toBe(true);
    expect(isPlaceholderCourseImage(undefined)).toBe(true);
    expect(isPlaceholderCourseImage("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe(true);
    expect(isPlaceholderCourseImage("data:image/svg+xml,<svg></svg>")).toBe(true);
    // Primeira versão da escola: texto do placehold.co.
    expect(isPlaceholderCourseImage("https://placehold.co/1200x675/fef3c7/b45309?text=Violao")).toBe(true);
  });

  it("preserva a capa publicada e qualquer foto escolhida pelo dono", () => {
    expect(isPlaceholderCourseImage("/courses/violao.jpg")).toBe(false);
    expect(isPlaceholderCourseImage("/api/backend/sites/assets/00000000-0000-4000-8000-000000000000/content")).toBe(false);
    expect(isPlaceholderCourseImage("https://cdn.exemplo.com/foto-do-curso.jpg")).toBe(false);
    expect(isPlaceholderCourseImage("data:image/png;base64,iVBORw0KGgo=")).toBe(false);
  });

  it("as nove capas atuais são arquivos do app, nunca placeholder", () => {
    const covers = musicSchoolDefaultCourses().map((course) => course.imageUrl);
    expect(covers).toHaveLength(9);
    expect(new Set(covers).size).toBe(9);
    for (const cover of covers) {
      expect(cover).toMatch(/^\/courses\/[a-z-]+\.jpg$/);
      expect(isPlaceholderCourseImage(cover)).toBe(false);
    }
  });
});

describe("capas padrão importadas para o drive da empresa", () => {
  it("reconhece o arquivo de cada capa do app", () => {
    expect(defaultCoverFileName("/courses/sax.jpg")).toBe("sax.jpg");
    expect(defaultCoverFileName(" /courses/musicalizacao-infantil.jpg ")).toBe("musicalizacao-infantil.jpg");
    expect(defaultCoverFileName("https://cdn.exemplo.com/sax.jpg")).toBeNull();
    expect(defaultCoverFileName("/api/backend/sites/assets/00000000-0000-4000-8000-000000000000/content")).toBeNull();
    expect(defaultCoverFileName("")).toBeNull();
  });

  it("tem os bytes de todas as capas no build da API", () => {
    for (const course of musicSchoolDefaultCourses()) {
      const file = defaultCoverFileName(course.imageUrl);
      expect(file).toBeTruthy();
      const source = path.join(process.cwd(), "src", "modules", "school", "course-cover-assets", file!);
      expect(fs.existsSync(source)).toBe(true);
      expect(fs.statSync(source).size).toBeGreaterThan(20_000);
    }
  });

  it("usa uma pasta visível e sem identidade de outra empresa", () => {
    expect(COURSE_COVER_FOLDER).toBe("/Escola/Capas dos cursos");
  });
});
