/**
 * Modelo linear do construtor guiado do chatbot.
 *
 * O usuário monta cartões em linguagem simples ("Quando acontecer…" e
 * "Então…"); este módulo compila os cartões para o mesmo GuidedFlow JSON
 * que o motor já executa e decompila um fluxo existente de volta para
 * cartões. Nenhum formato novo é persistido: API, banco e motor não mudam.
 *
 * Decompilação honesta: se qualquer passo não couber nos cartões simples,
 * o resultado é { ok: false, reason } e nada é descartado nem alterado —
 * o fluxo continua abrindo no Modo avançado (canvas).
 */
import type { GuidedFlow, GuidedStep } from "./guided-flow";

export type GuidedTriggerKind = "message" | "keyword" | "first_message";

export type GuidedCardType =
  | "message"
  | "ask"
  | "options"
  | "handoff"
  | "end"
  | "tag"
  | "reminder";

export type GuidedOptionAction =
  | { type: "next" }
  | { type: "end" }
  | { type: "goto"; cardId: string }
  | { type: "steps"; steps: GuidedCard[] };

export type GuidedOption = { id: string; label: string; action: GuidedOptionAction };

export type GuidedCard = {
  id: string;
  type: GuidedCardType;
  /** Título interno preservado do fluxo original; o cliente não vê. */
  title?: string;
  message: string;
  /** ask: onde a resposta fica guardada (nome interno, não exibido). */
  variable?: string;
  validation?: string;
  options?: GuidedOption[];
  /** handoff */
  targetMode?: string;
  departmentKey?: string;
  userId?: string;
  /** tag */
  tagName?: string;
  tagColor?: string;
  /** reminder */
  reminderTitle?: string;
  reminderMinutes?: number;
  reminderUserId?: string;
};

export type GuidedBuilderModel = {
  name: string;
  welcome: string;
  askPreferredName?: boolean;
  trigger: { kind: GuidedTriggerKind; keyword?: string; enabled?: boolean; action?: "flow" | "human" };
  channelIds: string[];
  cards: GuidedCard[];
};

export type GuidedIssue = { cardId?: string; optionId?: string; message: string };

export type DecompileResult =
  | { ok: true; model: GuidedBuilderModel }
  | { ok: false; reason: string };

export const guidedCardLabels: Record<GuidedCardType, string> = {
  message: "Enviar mensagem",
  ask: "Perguntar e guardar a resposta",
  options: "Oferecer opções",
  handoff: "Transferir para uma pessoa",
  end: "Encerrar a conversa",
  tag: "Adicionar tag",
  reminder: "Criar lembrete/tarefa",
};

export function collectGuidedCardIds(cards: readonly GuidedCard[]): string[] {
  const ids: string[] = [];
  for (const card of cards) {
    ids.push(card.id);
    for (const option of card.options ?? []) {
      if (option.action.type === "steps") ids.push(...collectGuidedCardIds(option.action.steps));
    }
  }
  return ids;
}

function freshId(prefix: string, taken: ReadonlySet<string>): string {
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

export function newGuidedCard(type: GuidedCardType, existingIds: readonly string[]): GuidedCard {
  const id = freshId("passo", new Set(existingIds));
  const base: GuidedCard = { id, type, title: guidedCardLabels[type], message: "" };
  switch (type) {
    case "ask": {
      const taken = new Set(existingIds);
      let n = 1;
      while (taken.has(`resposta-${n}`)) n += 1;
      return { ...base, variable: `resposta_${n}` };
    }
    case "options":
      return {
        ...base,
        options: [
          { id: `${id}-op-1`, label: "Opção 1", action: { type: "next" } },
          { id: `${id}-op-2`, label: "Opção 2", action: { type: "next" } },
        ],
      };
    case "handoff":
      return { ...base, message: "Vou te passar para uma pessoa da nossa equipe. Um instante!", targetMode: "QUEUE" };
    case "tag":
      return { ...base, tagName: "" };
    case "reminder":
      return { ...base, reminderTitle: "", reminderMinutes: 30 };
    default:
      return base;
  }
}

/** Cópia profunda com ids novos; destinos internos apontam para a cópia. */
export function cloneGuidedCard(card: GuidedCard, existingIds: readonly string[]): GuidedCard {
  const taken = new Set(existingIds);
  const remap = new Map<string, string>();
  const clone = (source: GuidedCard): GuidedCard => {
    const id = freshId("passo", taken);
    taken.add(id);
    remap.set(source.id, id);
    const copy: GuidedCard = { ...source, id };
    if (source.options) {
      copy.options = source.options.map((option, index) => ({
        ...option,
        id: `${id}-op-${index + 1}`,
        action:
          option.action.type === "steps"
            ? { type: "steps", steps: option.action.steps.map(clone) }
            : option.action,
      }));
    }
    return copy;
  };
  const copy = clone(card);
  const fixGotos = (cards: GuidedCard[]) => {
    for (const item of cards) {
      for (const option of item.options ?? []) {
        if (option.action.type === "goto" && remap.has(option.action.cardId)) {
          option.action = { type: "goto", cardId: remap.get(option.action.cardId)! };
        }
        if (option.action.type === "steps") fixGotos(option.action.steps);
      }
    }
  };
  fixGotos([copy]);
  return copy;
}

export function guidedCardSummary(card: GuidedCard): string {
  const detail =
    card.type === "tag"
      ? card.tagName
      : card.type === "reminder"
        ? card.reminderTitle
        : card.message;
  const text = (detail ?? "").trim().replace(/\s+/g, " ");
  return text ? `${guidedCardLabels[card.type]}: ${text.slice(0, 60)}` : guidedCardLabels[card.type];
}

/* ------------------------------------------------------------------ */
/* Compilação: cartões -> GuidedFlow (mesmo JSON do motor)             */
/* ------------------------------------------------------------------ */

export function compileGuidedModel(model: GuidedBuilderModel): GuidedFlow {
  const stepsById = new Map<string, GuidedStep>();
  const order: string[] = [];

  const recordOrder = (cards: readonly GuidedCard[]) => {
    for (const card of cards) {
      order.push(card.id);
      for (const option of card.options ?? []) {
        if (option.action.type === "steps") recordOrder(option.action.steps);
      }
    }
  };
  recordOrder(model.cards);

  const compileList = (cards: readonly GuidedCard[], continuationId: string | null): string | null => {
    let nextId = continuationId;
    for (let index = cards.length - 1; index >= 0; index -= 1) {
      const card = cards[index]!;
      const step = compileCard(card, nextId, compileList);
      stepsById.set(card.id, step);
      nextId = card.id;
    }
    return nextId;
  };

  const compileCard = (
    card: GuidedCard,
    nextId: string | null,
    compileNested: typeof compileList,
  ): GuidedStep => {
    const title = card.title?.trim() || guidedCardLabels[card.type];
    const continueTransitions: Record<string, string> = nextId ? { Continuar: nextId } : {};
    switch (card.type) {
      case "message":
        return { id: card.id, title, kind: "text", message: card.message, options: ["Continuar"], transitions: continueTransitions };
      case "end":
        return { id: card.id, title, kind: "text", message: card.message, options: [], transitions: {} };
      case "ask":
        return {
          id: card.id, title, kind: "input.text", message: card.message,
          config: JSON.stringify({ variable: card.variable || "resposta", ...(card.validation ? { validation: card.validation } : {}) }),
          options: ["Continuar"], transitions: continueTransitions,
        };
      case "options": {
        const options = card.options ?? [];
        const transitions: Record<string, string> = {};
        for (const option of options) {
          const label = option.label.trim();
          if (!label) continue;
          let target: string | null = null;
          if (option.action.type === "next") target = nextId;
          else if (option.action.type === "goto") target = option.action.cardId || null;
          else if (option.action.type === "steps") target = compileNested(option.action.steps, nextId) ?? nextId;
          if (target) transitions[label] = target;
        }
        return {
          id: card.id, title, kind: "buttons", message: card.message,
          options: options.map((option) => option.label.trim()).filter(Boolean),
          transitions,
        };
      }
      case "handoff":
        return {
          id: card.id, title, kind: "human.handoff", action: "human.handoff", message: card.message,
          config: JSON.stringify({
            targetMode: card.targetMode || "QUEUE",
            ...(card.departmentKey ? { departmentKey: card.departmentKey } : {}),
            ...(card.userId ? { userId: card.userId } : {}),
          }),
          options: [], transitions: {},
        };
      case "tag":
        return {
          id: card.id, title, kind: "tag", message: "",
          config: JSON.stringify({ name: card.tagName ?? "", ...(card.tagColor ? { color: card.tagColor } : {}) }),
          options: ["Continuar"], transitions: continueTransitions,
        };
      case "reminder":
        return {
          id: card.id, title, kind: "task.reminder", message: "",
          config: JSON.stringify({
            title: card.reminderTitle ?? "",
            minutes: String(card.reminderMinutes ?? 30),
            ...(card.reminderUserId ? { reminderUserId: card.reminderUserId } : {}),
          }),
          options: ["Continuar"], transitions: continueTransitions,
        };
    }
  };

  compileList(model.cards, null);

  const steps = order
    .map((id, index) => {
      const step = stepsById.get(id);
      if (!step) return null;
      return { ...step, position: { x: 65 + (index % 4) * 330, y: 105 + Math.floor(index / 4) * 210 } };
    })
    .filter((step): step is GuidedStep & { position: { x: number; y: number } } => step !== null);

  return {
    name: model.name,
    welcome: model.welcome,
    ...(model.askPreferredName !== undefined ? { askPreferredName: model.askPreferredName } : {}),
    steps,
    channelIds: [...model.channelIds],
    triggers: [
      {
        kind: model.trigger.kind,
        ...(model.trigger.enabled === false ? { enabled: false } : {}),
        ...(model.trigger.action === "human" ? { action: "human" as const } : {}),
        ...(model.trigger.kind === "keyword" && model.trigger.keyword
          ? { keyword: model.trigger.keyword }
          : {}),
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Decompilação: GuidedFlow -> cartões (ou motivo honesto)             */
/* ------------------------------------------------------------------ */

const fail = (reason: string): DecompileResult => ({ ok: false, reason });

function parseConfig(step: GuidedStep): Record<string, string> | null {
  if (!step.config) return {};
  try {
    const parsed: unknown = JSON.parse(step.config);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const entries = Object.entries(parsed as Record<string, unknown>);
    if (entries.some(([, value]) => typeof value !== "string")) return null;
    return Object.fromEntries(entries) as Record<string, string>;
  } catch {
    return null;
  }
}

type WalkResult = { cards: GuidedCard[]; visited: Set<string> } | { error: string };

export function decompileGuidedFlow(flow: GuidedFlow): DecompileResult {
  const triggers = flow.triggers ?? [];
  if (triggers.length > 1) {
    return fail("Este fluxo tem mais de um gatilho de início, o que só o Modo avançado mostra.");
  }
  const trigger = triggers[0];
  if (trigger && trigger.kind === "dm") {
    return fail("Este fluxo começa por mensagem direta (DM), o que só o Modo avançado mostra.");
  }
  const modelTrigger: GuidedBuilderModel["trigger"] = {
    kind: trigger?.kind === "keyword" || trigger?.kind === "first_message" ? trigger.kind : "message",
    ...(trigger?.keyword ? { keyword: trigger.keyword } : {}),
    ...(trigger?.enabled === false ? { enabled: false } : {}),
    ...(trigger?.action === "human" ? { action: "human" as const } : {}),
  };

  const steps = flow.steps ?? [];
  const byId = new Map<string, GuidedStep>();
  for (const step of steps) {
    if (byId.has(step.id)) return fail("Este fluxo tem passos repetidos e precisa do Modo avançado.");
    byId.set(step.id, step);
  }
  if (!steps.length) {
    return {
      ok: true,
      model: {
        name: flow.name ?? "", welcome: flow.welcome ?? "",
        ...(flow.askPreferredName !== undefined ? { askPreferredName: flow.askPreferredName } : {}),
        trigger: modelTrigger, channelIds: [...(flow.channelIds ?? [])], cards: [],
      },
    };
  }
  const entry = byId.get("menu") ?? steps[0]!;

  const advancedStep = (step: GuidedStep) =>
    `O passo “${step.title || step.id}” usa um recurso que só o Modo avançado mostra. Nada foi alterado.`;

  const walkChain = (
    startId: string | null,
    stopIds: ReadonlySet<string>,
    visitedIn: ReadonlySet<string>,
    depth: number,
  ): WalkResult => {
    const visited = new Set(visitedIn);
    const cards: GuidedCard[] = [];
    let currentId = startId;
    while (currentId && !stopIds.has(currentId)) {
      if (currentId === "__start__") {
        return { error: "Este fluxo volta ao início no meio do caminho, o que só o Modo avançado mostra." };
      }
      const step = byId.get(currentId);
      if (!step) return { error: "Uma opção aponta para um passo que não existe mais. Confira no Modo avançado." };
      if (visited.has(step.id)) {
        return { error: `O passo “${step.title || step.id}” é alcançado por mais de um caminho, o que só o Modo avançado mostra.` };
      }
      visited.add(step.id);
      const config = parseConfig(step);
      if (!config) return { error: advancedStep(step) };
      const transitions = step.transitions ?? {};
      const options = step.options ?? [];
      if (Object.keys(transitions).some((label) => !options.includes(label))) {
        return { error: advancedStep(step) };
      }
      for (const target of Object.values(transitions)) {
        if (target !== "__start__" && !byId.has(target)) {
          return { error: "Uma opção aponta para um passo que não existe mais. Confira no Modo avançado." };
        }
      }
      const kind = step.kind || (step.action ? "" : "text");
      const base = { id: step.id, title: step.title, message: step.message ?? "" };
      const singleContinue = options.length === 1 && options[0] === "Continuar";
      const nextFromContinue = (): string | null | { error: string } => {
        if (!singleContinue) return { error: advancedStep(step) };
        return transitions["Continuar"] ?? null;
      };

      if (step.action && step.action !== "human.handoff") return { error: advancedStep(step) };

      if (kind === "text" && !step.action) {
        if (options.length === 0) {
          if (Object.keys(transitions).length) return { error: advancedStep(step) };
          cards.push({ ...base, type: "end" });
          currentId = null;
        } else {
          const next = nextFromContinue();
          if (typeof next === "object" && next !== null) return next;
          cards.push({ ...base, type: "message" });
          currentId = next;
        }
      } else if (kind === "input.text") {
        if (Object.keys(config).some((key) => key !== "variable" && key !== "validation")) {
          return { error: advancedStep(step) };
        }
        const next = nextFromContinue();
        if (typeof next === "object" && next !== null) return next;
        cards.push({
          ...base, type: "ask",
          variable: config.variable || "resposta",
          ...(config.validation ? { validation: config.validation } : {}),
        });
        currentId = next;
      } else if (kind === "buttons") {
        if (Object.keys(config).length) return { error: advancedStep(step) };
        if (new Set(options).size !== options.length) {
          return { error: `O passo “${step.title || step.id}” tem opções com o mesmo texto. Confira no Modo avançado.` };
        }
        if (depth >= 6) return { error: advancedStep(step) };
        const result = walkOptions(step, options, transitions, stopIds, visited, depth);
        if ("error" in result) return result;
        cards.push(result.card);
        result.visited.forEach((id) => visited.add(id));
        currentId = result.continuationId;
      } else if (kind === "human.handoff" || step.action === "human.handoff") {
        if (options.length || Object.keys(transitions).length) return { error: advancedStep(step) };
        if (Object.keys(config).some((key) => !["targetMode", "departmentKey", "userId"].includes(key))) {
          return { error: advancedStep(step) };
        }
        cards.push({
          ...base, type: "handoff",
          targetMode: config.targetMode || (config.userId ? "PERSON" : config.departmentKey ? "DEPARTMENT" : "PLATFORM"),
          ...(config.departmentKey ? { departmentKey: config.departmentKey } : {}),
          ...(config.userId ? { userId: config.userId } : {}),
        });
        currentId = null;
      } else if (kind === "tag") {
        if (base.message.trim()) return { error: advancedStep(step) };
        if (Object.keys(config).some((key) => key !== "name" && key !== "color")) {
          return { error: advancedStep(step) };
        }
        const next = nextFromContinue();
        if (typeof next === "object" && next !== null) return next;
        cards.push({
          ...base, message: "", type: "tag",
          tagName: config.name ?? "",
          ...(config.color ? { tagColor: config.color } : {}),
        });
        currentId = next;
      } else if (kind === "task.reminder") {
        if (base.message.trim()) return { error: advancedStep(step) };
        if (Object.keys(config).some((key) => !["title", "minutes", "reminderUserId"].includes(key))) {
          return { error: advancedStep(step) };
        }
        const next = nextFromContinue();
        if (typeof next === "object" && next !== null) return next;
        const minutes = Number(config.minutes);
        cards.push({
          ...base, message: "", type: "reminder",
          reminderTitle: config.title ?? "",
          reminderMinutes: Number.isFinite(minutes) ? minutes : 30,
          ...(config.reminderUserId ? { reminderUserId: config.reminderUserId } : {}),
        });
        currentId = next;
      } else {
        return { error: advancedStep(step) };
      }
    }
    return { cards, visited };
  };

  const walkOptions = (
    step: GuidedStep,
    options: string[],
    transitions: Record<string, string>,
    stopIds: ReadonlySet<string>,
    visited: ReadonlySet<string>,
    depth: number,
  ): { card: GuidedCard; continuationId: string | null; visited: Set<string> } | { error: string } => {
    const targets = options.map((label) => transitions[label] ?? null);
    // Candidatos a "próximo passo depois das opções": destinos repetidos
    // primeiro; por último, nenhum (cada opção encerra ou faz subpassos).
    const frequency = new Map<string, number>();
    for (const target of targets) {
      if (target && target !== "__start__" && !visited.has(target) && !stopIds.has(target)) {
        frequency.set(target, (frequency.get(target) ?? 0) + 1);
      }
    }
    const candidates: (string | null)[] = [
      ...[...frequency.entries()].sort((a, b) => b[1] - a[1]).map(([target]) => target),
      null,
    ];
    const reachableFrom = (startId: string): Set<string> => {
      const seen = new Set<string>();
      const queue = [startId];
      while (queue.length) {
        const id = queue.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        for (const target of Object.values(byId.get(id)?.transitions ?? {})) {
          if (target !== "__start__") queue.push(target);
        }
      }
      return seen;
    };
    let lastError = advancedStep(step);
    for (const continuationId of candidates) {
      const attemptVisited = new Set(visited);
      const guidedOptions: GuidedOption[] = [];
      let failed = false;
      for (let index = 0; index < options.length; index += 1) {
        const label = options[index]!;
        const target = targets[index]!;
        const optionId = `${step.id}-op-${index + 1}`;
        if (!target) {
          guidedOptions.push({ id: optionId, label, action: { type: "end" } });
        } else if (target === "__start__") {
          guidedOptions.push({ id: optionId, label, action: { type: "goto", cardId: entry.id } });
        } else if (target === continuationId) {
          guidedOptions.push({ id: optionId, label, action: { type: "next" } });
        } else if (visited.has(target) || stopIds.has(target)) {
          guidedOptions.push({ id: optionId, label, action: { type: "goto", cardId: target } });
        } else {
          const subStops = new Set(stopIds);
          if (continuationId) subStops.add(continuationId);
          const sub = walkChain(target, subStops, attemptVisited, depth + 1);
          if ("error" in sub) {
            lastError = sub.error;
            failed = true;
            break;
          }
          sub.visited.forEach((id) => attemptVisited.add(id));
          guidedOptions.push({ id: optionId, label, action: { type: "steps", steps: sub.cards } });
        }
      }
      // Subpassos não podem engolir o caminho que continua depois das
      // opções; se engolirem, este candidato a continuação está errado.
      if (!failed && continuationId) {
        const continuationPath = reachableFrom(continuationId);
        for (const id of attemptVisited) {
          if (!visited.has(id) && continuationPath.has(id)) { failed = true; break; }
        }
      }
      if (!failed) {
        return {
          card: {
            id: step.id, title: step.title, message: step.message ?? "",
            type: "options", options: guidedOptions,
          },
          continuationId,
          visited: attemptVisited,
        };
      }
    }
    return { error: lastError };
  };

  const walked = walkChain(entry.id, new Set(), new Set(), 0);
  if ("error" in walked) return fail(walked.error);
  if (walked.visited.size !== steps.length) {
    const orphan = steps.find((step) => !walked.visited.has(step.id));
    return fail(
      `O passo “${orphan?.title || orphan?.id}” não é alcançado a partir do início. Confira no Modo avançado; nada foi alterado.`,
    );
  }
  return {
    ok: true,
    model: {
      name: flow.name ?? "",
      welcome: flow.welcome ?? "",
      ...(flow.askPreferredName !== undefined ? { askPreferredName: flow.askPreferredName } : {}),
      trigger: modelTrigger,
      channelIds: [...(flow.channelIds ?? [])],
      cards: walked.cards,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Validação em linguagem simples, apontando o cartão/opção            */
/* ------------------------------------------------------------------ */

export function validateGuidedModel(model: GuidedBuilderModel): GuidedIssue[] {
  const issues: GuidedIssue[] = [];
  if (!model.name.trim()) issues.push({ message: "Dê um nome ao fluxo no cartão “Quando acontecer…”." });
  if (model.trigger.kind === "keyword" && !model.trigger.keyword?.trim()) {
    issues.push({ message: "Escreva a palavra exata que inicia o fluxo no cartão “Quando acontecer…”." });
  }
  if (!model.cards.length) {
    issues.push({ message: "Adicione pelo menos um passo em “Então…”." });
    return issues;
  }
  const allIds = collectGuidedCardIds(model.cards);
  if (new Set(allIds).size !== allIds.length) {
    issues.push({ message: "Há passos repetidos neste fluxo. Exclua a cópia repetida." });
  }
  const knownIds = new Set(allIds);

  const checkCards = (cards: readonly GuidedCard[]) => {
    for (const card of cards) {
      const label = guidedCardLabels[card.type];
      if (["message", "ask", "options", "end", "handoff"].includes(card.type) && !card.message.trim()) {
        issues.push({ cardId: card.id, message: `Escreva o texto do passo “${label}”.` });
      }
      if (card.type === "ask" && !card.variable?.trim()) {
        issues.push({ cardId: card.id, message: "Escolha como guardar a resposta da pergunta." });
      }
      if (card.type === "tag" && !card.tagName?.trim()) {
        issues.push({ cardId: card.id, message: "Escreva o nome da tag." });
      }
      if (card.type === "reminder") {
        if (!card.reminderTitle?.trim()) {
          issues.push({ cardId: card.id, message: "Escreva o que o lembrete deve dizer." });
        }
        const minutes = card.reminderMinutes ?? 0;
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > 43200) {
          issues.push({ cardId: card.id, message: "O prazo do lembrete deve ser de 1 minuto a 30 dias." });
        }
      }
      if (card.type === "handoff") {
        if (card.targetMode === "DEPARTMENT" && !card.departmentKey) {
          issues.push({ cardId: card.id, message: "Escolha para qual time a conversa será transferida." });
        }
        if (card.targetMode === "PERSON" && !card.userId) {
          issues.push({ cardId: card.id, message: "Escolha para qual pessoa a conversa será transferida." });
        }
      }
      if (card.type === "options") {
        const options = card.options ?? [];
        if (!options.length) {
          issues.push({ cardId: card.id, message: "Adicione pelo menos uma opção para o cliente escolher." });
        }
        const seen = new Set<string>();
        for (const option of options) {
          const text = option.label.trim();
          if (!text) {
            issues.push({ cardId: card.id, optionId: option.id, message: "Escreva o texto de cada opção." });
          } else if (seen.has(text.toLowerCase())) {
            issues.push({ cardId: card.id, optionId: option.id, message: `A opção “${text}” está repetida. Use textos diferentes.` });
          }
          seen.add(text.toLowerCase());
          if (option.action.type === "goto" && !knownIds.has(option.action.cardId)) {
            issues.push({ cardId: card.id, optionId: option.id, message: `A opção “${text || "sem texto"}” aponta para um passo que não existe mais. Escolha outro destino.` });
          }
          if (option.action.type === "steps") {
            if (!option.action.steps.length) {
              issues.push({ cardId: card.id, optionId: option.id, message: `Adicione pelo menos um passo dentro da opção “${text || "sem texto"}”.` });
            } else {
              checkCards(option.action.steps);
            }
          }
        }
      }
    }
  };
  checkCards(model.cards);
  return issues;
}
