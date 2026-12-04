import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const sheet = read("../src/app/school-ui.tsx");
const brand = read("../src/app/quick-brand-panel.tsx");
const page = read("../src/app/page.tsx");

test("a janela de detalhes usa portal, camada alta e altura limitada", () => {
  assert.ok(sheet.includes('import { createPortal } from "react-dom";'), "o portal não foi importado");
  assert.ok(sheet.includes("return createPortal("), "a janela não usa portal");
  assert.ok(sheet.includes("zIndex: 260"), "o backdrop ficou abaixo da topbar");
  assert.ok(sheet.includes("zIndex: 261"), "o painel ficou abaixo do backdrop");
  assert.ok(sheet.includes('maxHeight: "calc(100dvh - max(16px, env(safe-area-inset-top)) - max(12px, env(safe-area-inset-bottom)))"'), "a janela não limita a altura nem considera as áreas seguras do mobile");
  assert.ok(sheet.includes('top: "max(calc(var(--top, 0px) + 8px), env(safe-area-inset-top))"'), "a janela não respeita a topbar e a área segura");
  assert.ok(sheet.includes('"position: sticky"') || sheet.includes("position: \"sticky\", bottom: 0"), "o rodapé não fica visível");
});

test("os painéis de aparência rolam até o fim e mostram o logo do tema", () => {
  assert.ok(brand.includes("overflow-y-auto overscroll-contain"), "o painel rápido não rola por inteiro");
  assert.ok(brand.includes("sticky bottom-0 z-10"), "o rodapé do painel rápido não fica visível");
  assert.ok(brand.includes('theme === "light" ? draft.logoLight : draft.logoDark'), "o logo do tema não aparece no painel rápido");
  assert.ok(brand.includes("maxHeight: `calc(100dvh - ${top}px - 16px)`"), "a altura do painel rápido não acompanha a âncora");
  assert.ok(page.includes("fixed z-[260] grid w-80 gap-3 overflow-y-auto overscroll-contain"), "o popover da sidebar não rola por inteiro");
  assert.ok(page.includes("sticky bottom-0 z-10 flex items-center justify-between gap-2.5 border-t border-gray-200 bg-zinc-100"), "o rodapé do popover não fica visível");
  assert.ok(page.includes('alt="Logo da empresa"'), "o logo não aparece no popover da sidebar");
  assert.ok(page.includes("maxHeight: `calc(100dvh - ${sidebarColorMenu.y}px - 16px)`"), "a altura do popover não acompanha a âncora");
});
