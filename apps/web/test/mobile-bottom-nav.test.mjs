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
});
