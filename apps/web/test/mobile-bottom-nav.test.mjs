import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../src/app/vexora.css", import.meta.url), "utf8");

test("a barra inferior mobile é única, visível e com cor da sidebar", () => {
  assert.doesNotMatch(page, /schoolMobileNavigation/, "a navegação escolar duplicada ainda existe no app");
  assert.match(page, /<nav className=\{mobileNavClass\(active === "Visão geral"\)\}/);
  assert.doesNotMatch(page, /schoolProfile \? null : \(\s*<nav className=\{mobileNavClass\(/, "o dock mobile nǜo deve sumir no perfil escolar");
  assert.doesNotMatch(css, /grid-auto-columns:auto!important/);
  assert.doesNotMatch(css, /column-gap:max\(24px,8vw\)/);
  assert.doesNotMatch(css, /grid-auto-columns:minmax\(84px,120px\)/);
  assert.match(css, /\.mobile-bottom-nav\{[^}]*background:var\(--sb-bg\)!important/);
  assert.doesNotMatch(css, /\.mobile-bottom-nav\{[^}]*backdrop-filter:blur/);
  assert.match(css, /\.mobile-bottom-nav button span\{max-width:100%!important/);
  assert.match(page, /<span>Conversas<\/span>/, "dock mobile deve exibir Conversas quando inbox visível");
  assert.match(page, /\{ id: "lesson", label: "Aula", icon: "book-open" \}/, "dock Fermata deve abrir Aula");
  assert.match(page, /\{ id: "history", label: "Aulas", icon: "calendar" \}/, "dock Fermata deve abrir Aulas");
  assert.match(page, /\{ id: "enrollments", label: "Matrículas", icon: "link" \}/, "dock Fermata deve exibir Matrículas");
});

test("o dock escolar aparece em todas as telas e o atalho ativo usa a cor da marca", () => {
  assert.match(page, /segmentProfile\?\.id === "school" \? ACADEMIC_DOCK_ITEMS : SCHOOL_DOCK_ITEMS/);
  assert.match(page, /\{ id: "lesson", label: "Turmas", icon: "book-open" \}/, "dock Faeter deve abrir Turmas");
  assert.match(page, /\{ id: "finance", label: "Mensalidades", icon: "wallet" \}/, "dock Faeter deve abrir Mensalidades");
  assert.match(page, /className=\{isOverview && schoolTab === item\.id \? "active" : ""\}/);
  assert.doesNotMatch(page, /schoolProfile \? null/);
  assert.match(css, /\.mobile-bottom-nav button\.active\{[^}]*background:var\(--primary\)!important;color:var\(--primary-contrast\)!important/);
});
