import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  compileGuidedModel,
  decompileGuidedFlow,
  validateGuidedModel,
} from "../src/lib/guided-builder-model.ts";

const model = {
  name: "Atendimento inicial",
  welcome: "Olá!",
  askPreferredName: true,
  trigger: { kind: "keyword", keyword: "orçamento" },
  channelIds: ["canal-1"],
  cards: [
    { id: "passo-1", type: "message", message: "Que bom falar com você!" },
    { id: "passo-2", type: "ask", message: "Qual é o seu nome?", variable: "novo_nome" },
    {
      id: "passo-3",
      type: "options",
      message: "{{novo_nome}}, como podemos ajudar?",
      options: [
        {
          id: "passo-3-op-1",
          label: "Quero um orçamento",
          action: {
            type: "steps",
            steps: [
              { id: "passo-4", type: "tag", message: "", tagName: "Novo lead" },
              { id: "passo-5", type: "reminder", message: "", reminderTitle: "Retornar orçamento", reminderMinutes: 60 },
            ],
          },
        },
        { id: "passo-3-op-2", label: "Falar com uma pessoa", action: { type: "goto", cardId: "passo-6" } },
        { id: "passo-3-op-3", label: "Só passei para olhar", action: { type: "end" } },
      ],
    },
    { id: "passo-6", type: "handoff", message: "Vou te passar para nossa equipe.", targetMode: "QUEUE" },
  ],
};

test("compila cartões para o mesmo JSON do motor e decompila de volta", () => {
  const flow = compileGuidedModel(model);
  assert.equal(flow.name, "Atendimento inicial");
  assert.deepEqual(flow.triggers, [{ kind: "keyword", keyword: "orçamento" }]);
  assert.deepEqual(flow.channelIds, ["canal-1"]);
  const byId = Object.fromEntries(flow.steps.map((step) => [step.id, step]));
  assert.equal(byId["passo-1"].kind, "text");
  assert.equal(byId["passo-1"].transitions.Continuar, "passo-2");
  assert.equal(byId["passo-2"].kind, "input.text");
  assert.deepEqual(JSON.parse(byId["passo-2"].config), { variable: "novo_nome" });
  assert.equal(byId["passo-3"].kind, "buttons");
  assert.equal(byId["passo-3"].transitions["Quero um orçamento"], "passo-4");
  assert.equal(byId["passo-3"].transitions["Falar com uma pessoa"], "passo-6");
  assert.equal(byId["passo-3"].transitions["Só passei para olhar"], undefined);
  assert.equal(byId["passo-4"].kind, "tag");
  assert.equal(byId["passo-4"].transitions.Continuar, "passo-5");
  assert.equal(byId["passo-5"].kind, "task.reminder");
  assert.deepEqual(JSON.parse(byId["passo-5"].config), { title: "Retornar orçamento", minutes: "60" });
  assert.equal(byId["passo-5"].transitions.Continuar, "passo-6");
  assert.equal(byId["passo-6"].kind, "human.handoff");
  assert.equal(byId["passo-6"].action, "human.handoff");
  assert.ok(flow.steps.every((step) => step.position && Number.isFinite(step.position.x)));

  const back = decompileGuidedFlow(flow);
  assert.equal(back.ok, true, back.reason);
  assert.deepEqual(
    back.model.cards.map((card) => [card.id, card.type]),
    [["passo-1", "message"], ["passo-2", "ask"], ["passo-3", "options"], ["passo-6", "handoff"]],
  );
  const options = back.model.cards[2].options;
  assert.equal(options[0].action.type, "steps");
  assert.deepEqual(options[0].action.steps.map((card) => card.type), ["tag", "reminder"]);
  // Ir para o cartão seguinte e "continuar" são o mesmo caminho no grafo.
  assert.deepEqual(options[1].action, { type: "next" });
  assert.deepEqual(options[2].action, { type: "end" });
  // Recompilar o modelo decompilado preserva o grafo.
  const again = compileGuidedModel(back.model);
  const graph = (f) => f.steps.map((s) => [s.id, s.kind, s.message, s.options, s.transitions ?? {}]);
  assert.deepEqual(graph(again), graph(flow));
});

test("fluxo legado representável abre no guiado sem perder passos", () => {
  const legacy = {
    name: "Legado",
    welcome: "Oi",
    steps: [
      { id: "menu", title: "Menu", kind: "buttons", message: "Escolha", options: ["Suporte", "Vendas"], transitions: { Suporte: "sup", Vendas: "ven" }, position: { x: 0, y: 0 } },
      { id: "sup", title: "Suporte", kind: "human.handoff", action: "human.handoff", message: "Passando ao suporte", config: JSON.stringify({ targetMode: "DEPARTMENT", departmentKey: "SUPORTE" }), options: [], transitions: {} },
      { id: "ven", title: "Vendas", kind: "text", message: "Obrigado!", options: [], transitions: {} },
    ],
    channelIds: [],
    triggers: [{ kind: "message" }],
  };
  const result = decompileGuidedFlow(legacy);
  assert.equal(result.ok, true, result.reason);
  const flow = compileGuidedModel(result.model);
  assert.deepEqual(flow.steps.map((s) => s.id).sort(), ["menu", "sup", "ven"]);
  const menu = flow.steps.find((s) => s.id === "menu");
  assert.equal(menu.transitions.Suporte, "sup");
  assert.equal(menu.transitions.Vendas, "ven");
  const sup = flow.steps.find((s) => s.id === "sup");
  assert.deepEqual(JSON.parse(sup.config), { targetMode: "DEPARTMENT", departmentKey: "SUPORTE" });
});

test("fluxo avançado não é representável e nada é descartado", () => {
  const advanced = {
    name: "Avançado",
    welcome: "",
    steps: [
      { id: "a", title: "Verificar nome", kind: "condition", message: "", config: JSON.stringify({ variable: "nome_identificado", value: "" }), options: ["Sim", "Não"], transitions: { Sim: "b", Não: "b" } },
      { id: "b", title: "Fim", kind: "text", message: "Oi", options: [], transitions: {} },
    ],
    triggers: [{ kind: "message" }],
  };
  const before = JSON.stringify(advanced);
  const result = decompileGuidedFlow(advanced);
  assert.equal(result.ok, false);
  assert.match(result.reason, /Modo avançado/);
  assert.equal(JSON.stringify(advanced), before);

  const orphan = {
    name: "Órfão", welcome: "",
    steps: [
      { id: "a", title: "Oi", kind: "text", message: "Oi", options: [], transitions: {} },
      { id: "b", title: "Perdido", kind: "text", message: "Ninguém chega aqui", options: [], transitions: {} },
    ],
    triggers: [{ kind: "message" }],
  };
  const orphanResult = decompileGuidedFlow(orphan);
  assert.equal(orphanResult.ok, false);
  assert.match(orphanResult.reason, /não é alcançado/);

  const dm = { ...orphan, steps: [orphan.steps[0]], triggers: [{ kind: "dm" }] };
  assert.equal(decompileGuidedFlow(dm).ok, false);
});

test("renomear opção mantém o destino", () => {
  const renamed = structuredClone(model);
  renamed.cards[2].options[0].label = "Pedir orçamento agora";
  const flow = compileGuidedModel(renamed);
  const options = flow.steps.find((step) => step.id === "passo-3");
  assert.equal(options.transitions["Pedir orçamento agora"], "passo-4");
  assert.equal(options.transitions["Quero um orçamento"], undefined);
  const back = decompileGuidedFlow(flow);
  assert.equal(back.ok, true, back.reason);
  assert.equal(back.model.cards[2].options[0].label, "Pedir orçamento agora");
  assert.equal(back.model.cards[2].options[0].action.type, "steps");
});

test("validação em linguagem simples aponta cartão e opção", () => {
  const broken = {
    name: "",
    welcome: "",
    trigger: { kind: "keyword", keyword: "" },
    channelIds: [],
    cards: [
      { id: "passo-1", type: "message", message: "  " },
      {
        id: "passo-2", type: "options", message: "Escolha",
        options: [
          { id: "op-1", label: "Sim", action: { type: "goto", cardId: "sumiu" } },
          { id: "op-2", label: "sim", action: { type: "next" } },
          { id: "op-3", label: "", action: { type: "end" } },
        ],
      },
      { id: "passo-3", type: "tag", message: "", tagName: "" },
    ],
  };
  const issues = validateGuidedModel(broken);
  assert.ok(issues.some((issue) => issue.cardId === "passo-1"));
  assert.ok(issues.some((issue) => issue.optionId === "op-1" && /não existe/.test(issue.message)));
  assert.ok(issues.some((issue) => issue.optionId === "op-2" && /repetida/.test(issue.message)));
  assert.ok(issues.some((issue) => issue.optionId === "op-3"));
  assert.ok(issues.some((issue) => issue.cardId === "passo-3"));
  assert.ok(issues.some((issue) => /palavra exata/.test(issue.message)));
  assert.deepEqual(validateGuidedModel(model), []);
});

/** Interpreta o JSON compilado como o motor: segue transições por opção. */
function simulate(flow, replies) {
  const byId = Object.fromEntries(flow.steps.map((step) => [step.id, step]));
  const variables = {};
  const visited = [];
  const messages = [];
  let step = byId.menu ?? flow.steps[0];
  const queue = [...replies];
  while (step) {
    visited.push(step.id);
    const kind = step.action || step.kind;
    if (step.message) messages.push(step.message.replace(/\{\{(\w+)\}\}/g, (_, key) => variables[key] ?? ""));
    if (kind === "human.handoff") break;
    if (!step.options?.length) break;
    let option = step.options[0];
    if (kind === "input.text") {
      const config = JSON.parse(step.config || "{}");
      variables[config.variable || "resposta"] = queue.shift() ?? "";
    } else if (kind === "buttons") {
      option = queue.shift();
      assert.ok(step.options.includes(option), `opção inválida: ${option}`);
    }
    const target = step.transitions?.[option];
    step = target ? byId[target] : null;
  }
  return { visited, messages, variables };
}

test("ponta a ponta: palavra-chave → mensagem → pergunta → opção → tag → lembrete → pessoa", () => {
  const flow = compileGuidedModel(model);
  assert.equal(flow.triggers[0].keyword, "orçamento");
  const run = simulate(flow, ["Maria", "Quero um orçamento"]);
  assert.deepEqual(run.visited, ["passo-1", "passo-2", "passo-3", "passo-4", "passo-5", "passo-6"]);
  assert.equal(run.variables.novo_nome, "Maria");
  assert.match(run.messages[2], /Maria, como podemos ajudar\?/);
  const direct = simulate(flow, ["João", "Falar com uma pessoa"]);
  assert.deepEqual(direct.visited, ["passo-1", "passo-2", "passo-3", "passo-6"]);
  const ended = simulate(flow, ["Ana", "Só passei para olhar"]);
  assert.deepEqual(ended.visited, ["passo-1", "passo-2", "passo-3"]);
});

test("interface guiada é o padrão e o canvas vira Modo avançado", () => {
  const workspace = fs.readFileSync(new URL("../src/app/chatbot-workspace.tsx", import.meta.url), "utf8");
  const builder = fs.readFileSync(new URL("../src/app/chatbot-guided-builder.tsx", import.meta.url), "utf8");
  assert.match(workspace, /Modo guiado/);
  assert.match(workspace, /Modo avançado/);
  assert.match(workspace, /ChatbotGuidedBuilder/);
  assert.match(builder, /Quando acontecer/);
  assert.match(builder, /Então…/);
  assert.match(builder, /Como fazer/);
  assert.doesNotMatch(builder, /JSON|zoom|minimapa/i);
});
