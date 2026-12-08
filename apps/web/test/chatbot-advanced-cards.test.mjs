import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
test("avançado: ajuda atrás de ? e transferência sem conexões de saída", () => {
  const workspace = read("../src/app/chatbot-workspace.tsx");
  assert.match(workspace, /\? O que esta etapa faz/);
  assert.match(workspace, /\["human\.handoff","assignment","department\.route"\]\.includes\(current\.kind\)\?null:stepIoCard/);
  assert.match(workspace, /includes\(current\.kind\)\?null:<section className=\{canvasGroup\}>.*Conexões de saída/s);
});
test("fluxos salvos em cards pequenos 4-5 colunas", () => {
  const workspace = read("../src/app/chatbot-workspace.tsx");
  assert.match(workspace, /sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-5/);
});
