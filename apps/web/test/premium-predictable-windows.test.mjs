import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const ui = readFileSync(new URL("../src/app/school-ui.tsx", import.meta.url), "utf8");
const dlg = readFileSync(new URL("../src/app/vexora-dialog.tsx", import.meta.url), "utf8");
const ai = readFileSync(new URL("../src/app/ai-agents-workspace.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
test("janelas previsíveis: detalhe lateral, formulário curto modal, processo longo em página", () => {
  assert.match(ui, /data-window="detail-panel"/);
  assert.match(ui, /useModalDialog\(true, panelRef, onClose\)/);
  assert.match(ui, /fixed right-3 bottom-3 top-3/);
  assert.match(dlg, /data-window="modal"/);
  assert.match(dlg, /aria-describedby=\{subtitle\?subtitleId:undefined\}/);
});
test("assistente pessoal acessível sem remover a função", () => {
  assert.match(ai, /data-window="assistant-panel" role="dialog" aria-modal="false"/);
  assert.match(ai, /questionRef\.current\?\.focus\(\)/);
  assert.match(ai, /event\.key==="Escape"/);
  assert.match(page, /aria-haspopup="dialog" aria-expanded=\{assistantOpen\}/);
});
