import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const home = readFileSync(new URL("../src/app/school-faeter-home.tsx", import.meta.url), "utf8");
const experience = readFileSync(new URL("../src/app/school-experience.tsx", import.meta.url), "utf8");
const hero = readFileSync(new URL("../src/app/faeter-hero.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
const settings = readFileSync(new URL("../src/app/operations-settings.tsx", import.meta.url), "utf8");
const pkg = readFileSync(new URL("../package.json", import.meta.url), "utf8");

test("home Faeter mostra operação acadêmica real, sem cópia da Fermata", () => {
  for (const label of [
    "Turmas e chamada",
    "Turma 03/2025 – 2ª-feira",
    "Escatologia - Aula 2",
    "Alunos ativos",
    "Matérias pendentes",
    "Provas registradas",
    "Desistentes",
    "winback",
    "Mensalidades em atraso",
    "Cursos teológicos, EJA e documentos",
    "remarketing",
  ]) assert.match(home, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  for (const forbidden of ["Data e hora", "Clima", "Calendário", "Planos individuais", "Aulas restantes", "reposição", "Nova aula"]) {
    assert.doesNotMatch(home, new RegExp(forbidden, "i"), `home Faeter não pode conter "${forbidden}"`);
  }
});

test("Faeter usa home própria e poucos destinos; Fermata mantém a dela", () => {
  assert.match(experience, /academic \? \(\s*<>\s*<FaeterHome/);
  assert.match(experience, /<SchoolHomeWorkspace onOpenTeam=\{onOpenTeam\} \/>/);
  const academicNav = experience.slice(experience.indexOf("const navigation"), experience.indexOf("const navTiles"));
  assert.match(academicNav, /label: "Turmas"/);
  assert.match(academicNav, /label: "Mensalidades"/);
  // Destinos duplicados só no ramo da escola de música.
  const academicPart = academicNav.slice(0, academicNav.indexOf(": [", academicNav.indexOf("Mensalidades")));
  assert.doesNotMatch(academicPart, /label: "Aulas"|label: "Matrículas"|label: "Aula"/);
});

test("Matrículas/Aulas da Fermata não vazam para a Faeter", () => {
  assert.match(experience, /tab === "enrollments" && !academic \? <SchoolEnrollmentsWorkspace/);
  assert.match(experience, /tab === "history" && !academic/);
  assert.match(experience, /\(tab === "lesson" \|\| tab === "history" \|\| tab === "enrollments"\) && academic/);
});

test("Faeter volta ao branding original Véxora: Lucide, cards schoolTw, sem glifos/logo/fonte serifada", () => {
  assert.match(pkg, /"tailwindcss": "4\.3\.5"/);
  assert.match(pkg, /"@tailwindcss\/postcss": "4\.3\.5"/);
  assert.match(home, /from "lucide-react"/);
  assert.match(home, /schoolTw\.metric/);
  assert.doesNotMatch(home, /FaeterGlyph|faeter-glyphs|font-serif|logoDataUrl|linear-gradient/);
  assert.doesNotMatch(experience, /FaeterGlyph|faeter-glyphs|font-serif/);
  assert.match(experience, /schoolTw\.navTile/);
});

test("Hero fixo em todas as abas/módulos, foto cover 3:1, nome/subtítulo em texto sem logo", () => {
  assert.match(page, /<FaeterHero key=\{session\.tenant\.id\}[^>]*forceVisible=/);
  assert.match(hero, /data-testid="faeter-hero"/);
  assert.match(hero, /aspectRatio: "3 \/ 1"/);
  assert.match(hero, /object-cover object-center/);
  assert.match(hero, /heroImageDataUrl/);
  assert.doesNotMatch(hero, /logoDataUrl|<img[^>]*logo/i);
  assert.match(settings, /1920×640 px, proporção 3:1, JPG\/WebP/);
  assert.match(settings, /centro-direita/);
  assert.match(settings, /sem texto\/logo na foto|evite texto\/logo na foto/);
});

test("regressão: Hero configurado aparece na Visão geral e atualiza ao salvar", () => {
  assert.match(hero, /if \(!forceVisible && !institution\?\.heroImageDataUrl\) return null/);
  assert.match(hero, /vexora:organization-updated/);
  assert.match(settings, /dispatchEvent\(new Event\("vexora:organization-updated"\)\)/);
  assert.match(page, /forceVisible=\{segmentProfile\?\.id === "school" \|\| schoolProfile\}/);
});
