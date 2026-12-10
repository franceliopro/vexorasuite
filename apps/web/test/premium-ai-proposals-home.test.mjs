import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const panel = readFileSync(new URL("../src/app/ai-action-proposals-panel.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");

test("propostas pendentes viram prioridade decidível na home", () => {
  assert.match(panel, /variant\?: "panel" \| "priority"/);
  assert.match(panel, /Prioridade: \$\{proposals\.length\}/);
  assert.match(panel, /onClick=\{\(\) => void decide\(proposal, "approve"\)\}/);
  assert.match(panel, /onClick=\{\(\) => void decide\(proposal, "reject"\)\}/);
  assert.match(page, /isOverview && canConfigure \? <AiActionProposalsPanel variant="priority" \/>/);
});

test("home sem pendência não ganha card decorativo e erro não vira vazio", () => {
  assert.match(panel, /variant === "priority" && !loading && !loadError && proposals\.length === 0/);
  assert.match(panel, /role="alert"/);
  assert.match(panel, /Tentar de novo/);
});
