import {
  canAuthorMaterial,
  canReadMaterial,
  externalMaterialUrl,
  sanitizeMaterialHtml,
  type LibraryActor,
  type MaterialLike,
} from "./library-rules";

describe("sanitizeMaterialHtml", () => {
  it("remove script, handlers, javascript: e iframe, preservando conteúdo e style limpo", () => {
    const html = sanitizeMaterialHtml(
      `<html><head><title>Apostila</title><style>.slide{color:#111;background:url(https://evil.example/x.png)}@import "https://evil.example/a.css";</style><script>alert(1)</script></head>` +
        `<body><section class="slide" onclick="alert(2)"><h1>Escatologia</h1>` +
        `<a href="javascript:alert(3)">clique</a><a href="https://example.com/fonte">fonte</a>` +
        `<img src="x" onerror="alert(4)"><iframe src="https://evil.example"></iframe>` +
        `<form action="https://evil.example"><input name="senha"></form></section></body></html>`,
    );
    expect(html).toContain("<h1>Escatologia</h1>");
    expect(html).toContain(".slide{color:#111");
    expect(html).not.toMatch(/script|onclick|onerror|javascript:|iframe|form|input|@import|url\(/i);
    expect(html).not.toContain("Apostila</title>");
    expect(html).toContain('href="https://example.com/fonte"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("limpa style inline com url/expression e rejeita vazio ou só script", () => {
    const html = sanitizeMaterialHtml(`<p style="color:red;background:url(javascript:alert(1));width:expression(alert(2))">Texto</p>`);
    expect(html).toContain("color:red");
    expect(html).not.toMatch(/url\(|expression|javascript:/i);
    expect(() => sanitizeMaterialHtml("   ")).toThrow("HTML");
    expect(() => sanitizeMaterialHtml("<script>alert(1)</script>")).toThrow("sanitização");
  });

  it("aceita imagem data-uri de imagem e descarta data:text/html", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect(sanitizeMaterialHtml(`<img src="${png}" alt="figura">`)).toContain(png);
    expect(sanitizeMaterialHtml(`<img src="data:text/html;base64,PHNjcmlwdD4=" alt="x"><p>ok</p>`)).not.toContain("data:text/html");
  });
});

describe("externalMaterialUrl", () => {
  it("aceita https público e rejeita http, credencial e host privado", () => {
    expect(externalMaterialUrl("https://drive.google.com/file/d/abc/view")).toContain("drive.google.com");
    expect(() => externalMaterialUrl("http://example.com/a")).toThrow("HTTPS");
    expect(() => externalMaterialUrl("https://user:pass@example.com/a")).toThrow("usuário/senha");
    expect(() => externalMaterialUrl("https://192.168.0.10/a")).toThrow("público");
    expect(() => externalMaterialUrl("https://localhost/a")).toThrow("público");
  });
});

const material = (over: Partial<MaterialLike> = {}): MaterialLike => ({
  courseId: "curso-1",
  subjectId: "materia-2",
  visibility: "BOTH",
  active: true,
  createdById: "prof-1",
  ...over,
});
const actor = (over: Partial<LibraryActor> = {}): LibraryActor => ({
  role: "AGENT",
  userId: "user-1",
  isTeacher: false,
  isStudent: false,
  enrollments: [],
  ...over,
});
const onlineEnrollment = {
  courseId: "curso-1",
  modality: "ONLINE",
  subjectIds: ["materia-1", "materia-2"],
  unlockedSubjectIds: ["materia-1"],
};

describe("permissão da biblioteca", () => {
  it("responsável lê tudo; professor lê TEACHER/BOTH e só edita o próprio", () => {
    expect(canReadMaterial(actor({ role: "MANAGER" }), material({ visibility: "STUDENT" }))).toBe(true);
    const teacher = actor({ isTeacher: true, userId: "prof-2" });
    expect(canReadMaterial(teacher, material({ visibility: "TEACHER" }))).toBe(true);
    expect(canReadMaterial(teacher, material({ visibility: "STUDENT" }))).toBe(false);
    expect(canAuthorMaterial(teacher)).toBe(true);
    expect(canAuthorMaterial(teacher, material())).toBe(false);
    expect(canAuthorMaterial(actor({ isTeacher: true, userId: "prof-1" }), material())).toBe(true);
    expect(canAuthorMaterial(actor({ isStudent: true }))).toBe(false);
  });

  it("aluno online só lê matéria liberada por pagamento/conclusão", () => {
    const student = actor({ isStudent: true, enrollments: [onlineEnrollment] });
    expect(canReadMaterial(student, material({ subjectId: "materia-1" }))).toBe(true);
    expect(canReadMaterial(student, material({ subjectId: "materia-2" }))).toBe(false);
    expect(canReadMaterial(student, material({ visibility: "TEACHER", subjectId: "materia-1" }))).toBe(false);
    // Material geral do curso (sem matéria) e geral da biblioteca: matrícula ativa basta.
    expect(canReadMaterial(student, material({ subjectId: null }))).toBe(true);
    expect(canReadMaterial(student, material({ courseId: null, subjectId: null }))).toBe(true);
    // Outro curso / sem matrícula ativa: negado.
    expect(canReadMaterial(student, material({ courseId: "curso-9", subjectId: null }))).toBe(false);
    expect(canReadMaterial(actor({ isStudent: true }), material({ courseId: null, subjectId: null }))).toBe(false);
  });

  it("aluno presencial lê as matérias do curso da turma", () => {
    const student = actor({
      isStudent: true,
      enrollments: [{ ...onlineEnrollment, modality: "PRESENCIAL", unlockedSubjectIds: [] }],
    });
    expect(canReadMaterial(student, material({ subjectId: "materia-2" }))).toBe(true);
    expect(canReadMaterial(student, material({ subjectId: "materia-fora" }))).toBe(false);
  });
});
