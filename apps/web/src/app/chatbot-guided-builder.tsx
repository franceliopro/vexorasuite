"use client";

/**
 * Construtor guiado simples do chatbot: cartões verticais em linguagem
 * comum ("Quando acontecer…" / "Então…"), sem fios nem termos técnicos.
 * Edita apenas o modelo de guided-builder-model.ts, que compila para o
 * mesmo formato que o motor já executa.
 */
import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, Plus, Trash2 } from "lucide-react";
import {
  cloneGuidedCard,
  collectGuidedCardIds,
  guidedCardLabels,
  guidedCardSummary,
  newGuidedCard,
  type GuidedBuilderModel,
  type GuidedCard,
  type GuidedCardType,
  type GuidedIssue,
  type GuidedOption,
} from "../lib/guided-builder-model";

export type GuidedChannel = { id: string; name: string };
export type GuidedDepartmentOption = { key: string; name: string };
export type GuidedAgentOption = { id: string; name: string };

const cardTw = "grid gap-3 rounded-xl border border-line bg-surface p-4 text-ink shadow-token-sm";
const labelTw = "grid gap-1.5 text-body font-bold text-ink-secondary";
const inputTw =
  "w-full rounded-token-sm border border-line bg-surface-2 px-3 py-2 text-body font-medium text-ink shadow-token-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600";
const smallButtonTw =
  "inline-flex min-h-8 items-center gap-1 rounded-token-sm border border-line bg-surface-2 px-2 text-flow-help font-bold text-ink transition-colors hover:border-line-strong hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50";
const addButtonTw =
  "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm border border-dashed border-line-strong bg-surface px-4 text-body font-bold text-ink transition-colors hover:border-blue-600 hover:bg-hover";
const helpTw = "text-flow-help font-medium text-ink-secondary";
const issueTw = "text-flow-help font-bold text-red-600";

const cardTypes: GuidedCardType[] = ["message", "ask", "options", "tag", "reminder", "handoff", "end"];
const nestedCardTypes: GuidedCardType[] = ["message", "ask", "tag", "reminder", "handoff", "end"];

const answerChoices: ReadonlyArray<readonly [string, string]> = [
  ["novo_nome", "Nome preferido do cliente"],
  ["nome", "Nome do cliente"],
  ["email", "E-mail do cliente"],
  ["telefone", "Telefone do cliente"],
];

type BuilderProps = {
  model: GuidedBuilderModel;
  channels: GuidedChannel[];
  departments: GuidedDepartmentOption[];
  agents: GuidedAgentOption[];
  issues: GuidedIssue[];
  onChange: (model: GuidedBuilderModel) => void;
  onOpenAdvanced: () => void;
};

export function ChatbotGuidedBuilder({ model, channels, departments, agents, issues, onChange, onOpenAdvanced }: BuilderProps) {
  const [addAt, setAddAt] = useState<number | null>(null);
  const allIds = collectGuidedCardIds(model.cards);
  const triggerIssues = issues.filter((issue) => !issue.cardId);
  const readyToTest = model.cards.length > 0 && issues.length === 0;

  const updateCards = (cards: GuidedCard[]) => onChange({ ...model, cards });
  const insertCard = (index: number, type: GuidedCardType) => {
    const card = newGuidedCard(type, allIds);
    if (type === "ask") {
      const used = new Set(collectVariables(model.cards));
      let n = 1;
      while (used.has(`resposta_${n}`)) n += 1;
      card.variable = `resposta_${n}`;
    }
    updateCards([...model.cards.slice(0, index), card, ...model.cards.slice(index)]);
    setAddAt(null);
  };

  const addMenu = (index: number, label: string) =>
    addAt === index ? (
      <div className="grid gap-2 rounded-xl border border-line bg-surface-2 p-3" role="group" aria-label="Escolher o próximo passo">
        <strong className="text-body text-ink">O que acontece neste passo?</strong>
        <div className="flex flex-wrap gap-2">
          {cardTypes.map((type) => (
            <button key={type} type="button" className={smallButtonTw} onClick={() => insertCard(index, type)}>
              <Plus size={14} aria-hidden="true" /> {guidedCardLabels[type]}
            </button>
          ))}
          <button type="button" className={smallButtonTw} onClick={() => setAddAt(null)}>
            Cancelar
          </button>
        </div>
      </div>
    ) : (
      <button type="button" className={addButtonTw} onClick={() => setAddAt(index)}>
        <Plus size={16} aria-hidden="true" /> {label}
      </button>
    );

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4" data-guided-builder>
      <section className={cardTw} aria-label="Como fazer">
        <h2 className="font-display text-flow-panel-title font-extrabold text-ink">Como fazer</h2>
        <ol className="grid gap-1.5 text-body text-ink">
          <ChecklistItem done={triggerIssues.length === 0} text="No cartão “Quando acontecer…”, escolha como a conversa começa." />
          <ChecklistItem done={model.cards.length > 0} text="Em “Então…”, adicione os passos na ordem em que o cliente vai vê-los." />
          <ChecklistItem done={readyToTest} text="Clique em “Testar fluxo” (acima) e converse com o robô como se fosse o cliente." />
          <ChecklistItem done={false} text="Clique em “Salvar rascunho” e depois em “Publicar fluxo” para colocar no ar." />
        </ol>
        {issues.length ? (
          <p className={issueTw} role="alert">
            Falta ajustar {issues.length === 1 ? "1 item" : `${issues.length} itens`} marcados nos cartões abaixo antes de publicar.
          </p>
        ) : null}
      </section>

      <section className={cardTw} aria-label="Quando acontecer">
        <h2 className="font-display text-flow-panel-title font-extrabold text-ink">Quando acontecer…</h2>
        <label className={labelTw}>
          Nome deste fluxo
          <input
            className={inputTw}
            value={model.name}
            maxLength={80}
            placeholder="Ex.: Atendimento inicial"
            onChange={(event) => onChange({ ...model, name: event.target.value })}
          />
        </label>
        <label className={labelTw}>
          A conversa começa quando…
          <select
            className={inputTw}
            value={model.trigger.kind}
            onChange={(event) =>
              onChange({
                ...model,
                trigger: {
                  ...model.trigger,
                  kind: event.target.value as GuidedBuilderModel["trigger"]["kind"],
                },
              })
            }
          >
            <option value="message">O cliente enviar uma mensagem</option>
            <option value="keyword">O cliente enviar uma palavra exata</option>
            <option value="first_message">O cliente começar uma conversa</option>
          </select>
        </label>
        {model.trigger.kind === "keyword" ? (
          <label className={labelTw}>
            Palavra exata
            <input
              className={inputTw}
              value={model.trigger.keyword ?? ""}
              placeholder="Ex.: orçamento"
              onChange={(event) => onChange({ ...model, trigger: { ...model.trigger, kind: "keyword", keyword: event.target.value } })}
            />
            <span className={helpTw}>O fluxo só começa quando o cliente enviar exatamente esta palavra.</span>
          </label>
        ) : null}
        <label className="flex items-center gap-2 text-body font-medium text-ink">
          <input type="checkbox" checked={model.trigger.enabled !== false} onChange={(event) => onChange({ ...model, trigger: { ...model.trigger, enabled: event.target.checked } })} />
          Gatilho ligado
        </label>
        <label className={labelTw}>
          Quando este gatilho acontecer…
          <select className={inputTw} value={model.trigger.action ?? "flow"} onChange={(event) => onChange({ ...model, trigger: { ...model.trigger, action: event.target.value as "flow" | "human" } })}>
            <option value="flow">Iniciar este fluxo</option>
            <option value="human">Transferir direto para uma pessoa</option>
          </select>
        </label>
        <label className={labelTw}>
          Saudação inicial (opcional)
          <textarea
            className={inputTw}
            rows={2}
            value={model.welcome}
            placeholder="Ex.: Olá! Que bom falar com você."
            onChange={(event) => onChange({ ...model, welcome: event.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 text-body font-medium text-ink">
          <input
            type="checkbox"
            checked={model.askPreferredName !== false}
            onChange={(event) => onChange({ ...model, askPreferredName: event.target.checked })}
          />
          Perguntar como o cliente prefere ser chamado
        </label>
        {channels.length ? (
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-body font-bold text-ink-secondary">Canais onde este fluxo pode começar</legend>
            <div className="flex flex-wrap gap-2">
              {channels.map((channel) => (
                <label
                  key={channel.id}
                  className="inline-flex items-center gap-2 rounded-token-sm border border-line bg-surface-2 px-3 py-1.5 text-body font-medium text-ink"
                >
                  <input
                    type="checkbox"
                    checked={model.channelIds.includes(channel.id)}
                    onChange={(event) =>
                      onChange({
                        ...model,
                        channelIds: event.target.checked
                          ? [...model.channelIds, channel.id]
                          : model.channelIds.filter((id) => id !== channel.id),
                      })
                    }
                  />
                  {channel.name}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        {triggerIssues.map((issue, index) => (
          <p key={index} className={issueTw} role="alert">{issue.message}</p>
        ))}
      </section>

      {model.cards.map((card, index) => (
        <div key={card.id} className="grid gap-4">
          {addMenu(index, "Adicionar passo aqui")}
          <GuidedCardEditor
            card={card}
            depth={0}
            allCards={model.cards}
            allIds={allIds}
            departments={departments}
            agents={agents}
            issues={issues}
            answersBefore={answersBefore(model.cards, card.id)}
            canMoveUp={index > 0}
            canMoveDown={index < model.cards.length - 1}
            onChange={(next) => updateCards(model.cards.map((item) => (item.id === card.id ? next : item)))}
            onMove={(direction) => {
              const target = index + direction;
              if (target < 0 || target >= model.cards.length) return;
              const cards = [...model.cards];
              [cards[index], cards[target]] = [cards[target]!, cards[index]!];
              updateCards(cards);
            }}
            onDuplicate={() => {
              const copy = cloneGuidedCard(card, allIds);
              updateCards([...model.cards.slice(0, index + 1), copy, ...model.cards.slice(index + 1)]);
            }}
            onDelete={() => updateCards(model.cards.filter((item) => item.id !== card.id))}
          />
        </div>
      ))}

      {addMenu(model.cards.length, model.cards.length ? "Adicionar passo no fim" : "Adicionar o primeiro passo")}

      <p className={helpTw}>
        Este modo cobre mensagens, perguntas, opções, tag, lembrete, transferência para uma pessoa e encerramento.
        Precisa de catálogo, agente de IA, consulta de cobrança ou outro recurso?{" "}
        <button type="button" className="font-bold text-blue-700 underline" onClick={onOpenAdvanced}>
          Abrir o Modo avançado
        </button>
        . Nada é perdido ao trocar de modo.
      </p>
    </div>
  );
}

function ChecklistItem({ done, text }: { done: boolean; text: string }) {
  return (
    <li className="flex items-start gap-2">
      <span
        aria-hidden="true"
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${done ? "border-blue-600 bg-blue-600 text-white" : "border-line-strong text-transparent"}`}
      >
        <Check size={13} />
      </span>
      <span>{text}</span>
    </li>
  );
}

function collectVariables(cards: readonly GuidedCard[]): string[] {
  const variables: string[] = [];
  for (const card of cards) {
    if (card.type === "ask" && card.variable) variables.push(card.variable);
    for (const option of card.options ?? []) {
      if (option.action.type === "steps") variables.push(...collectVariables(option.action.steps));
    }
  }
  return variables;
}

/** Perguntas anteriores (na ordem de leitura) cuja resposta pode ser inserida. */
function answersBefore(cards: readonly GuidedCard[], cardId: string): { variable: string; label: string }[] {
  const answers: { variable: string; label: string }[] = [{ variable: "nome", label: "Nome do cliente" }];
  let found = false;
  const visit = (list: readonly GuidedCard[]) => {
    for (const card of list) {
      if (found) return;
      if (card.id === cardId) {
        found = true;
        return;
      }
      if (card.type === "ask" && card.variable && card.variable !== "nome") {
        answers.push({ variable: card.variable, label: `Resposta: ${card.message.trim().slice(0, 40) || "pergunta anterior"}` });
      }
      for (const option of card.options ?? []) {
        if (option.action.type === "steps") visit(option.action.steps);
      }
    }
  };
  visit(cards);
  return answers;
}

type CardEditorProps = {
  card: GuidedCard;
  depth: number;
  allCards: GuidedCard[];
  allIds: string[];
  departments: GuidedDepartmentOption[];
  agents: GuidedAgentOption[];
  issues: GuidedIssue[];
  answersBefore: { variable: string; label: string }[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onChange: (card: GuidedCard) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
};

function GuidedCardEditor(props: CardEditorProps) {
  const { card, onChange } = props;
  const cardIssues = props.issues.filter((issue) => issue.cardId === card.id && !issue.optionId);
  const set = (patch: Partial<GuidedCard>) => onChange({ ...card, ...patch });

  const messageField = (label: string, placeholder: string) => (
    <div className="grid gap-1.5">
      <label className={labelTw}>
        {label}
        <textarea
          className={inputTw}
          rows={3}
          maxLength={4000}
          value={card.message}
          placeholder={placeholder}
          onChange={(event) => set({ message: event.target.value })}
        />
      </label>
      {props.answersBefore.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={helpTw}>Inserir na mensagem:</span>
          {props.answersBefore.map((answer) => (
            <button
              key={answer.variable}
              type="button"
              className={smallButtonTw}
              onClick={() => set({ message: `${card.message}{{${answer.variable}}}` })}
            >
              {answer.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );

  return (
    <section className={cardTw} data-guided-card={card.id} aria-label={`Então: ${guidedCardLabels[card.type]}`}>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto font-display text-body font-extrabold text-ink">
          Então… {guidedCardLabels[card.type]}
        </h3>
        <button type="button" className={smallButtonTw} disabled={!props.canMoveUp} onClick={() => props.onMove(-1)} aria-label="Mover passo para cima">
          <ArrowUp size={14} aria-hidden="true" /> Subir
        </button>
        <button type="button" className={smallButtonTw} disabled={!props.canMoveDown} onClick={() => props.onMove(1)} aria-label="Mover passo para baixo">
          <ArrowDown size={14} aria-hidden="true" /> Descer
        </button>
        <button type="button" className={smallButtonTw} onClick={props.onDuplicate} aria-label="Duplicar passo">
          <Copy size={14} aria-hidden="true" /> Duplicar
        </button>
        <button type="button" className={smallButtonTw} onClick={props.onDelete} aria-label="Excluir passo">
          <Trash2 size={14} aria-hidden="true" /> Excluir
        </button>
      </header>

      {card.type === "message" ? messageField("Mensagem que o cliente recebe", "Ex.: Recebemos sua mensagem!") : null}
      {card.type === "end" ? (
        <>
          {messageField("Mensagem final", "Ex.: Obrigado pelo contato. Até logo!")}
          <p className={helpTw}>Depois desta mensagem, a conversa é encerrada.</p>
        </>
      ) : null}
      {card.type === "ask" ? (
        <>
          {messageField("Pergunta para o cliente", "Ex.: Qual é o seu nome?")}
          <label className={labelTw}>
            Guardar a resposta como
            <select
              className={inputTw}
              value={card.variable ?? ""}
              onChange={(event) => set({ variable: event.target.value })}
            >
              {answerChoices.some(([value]) => value === card.variable) ? null : (
                <option value={card.variable ?? ""}>Resposta guardada para usar depois</option>
              )}
              {answerChoices.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <span className={helpTw}>Nas mensagens seguintes, use o botão “Inserir na mensagem” para mostrar essa resposta.</span>
          </label>
          {card.validation === "preferred-name" ? (
            <p className={helpTw}>Só serão aceitas respostas que pareçam um nome válido.</p>
          ) : null}
        </>
      ) : null}
      {card.type === "options" ? (
        <>
          {messageField("Pergunta com opções", "Ex.: Como podemos ajudar?")}
          <div className="grid gap-3">
            {(card.options ?? []).map((option, index) => (
              <GuidedOptionEditor
                key={option.id}
                card={card}
                depth={props.depth}
                allCards={props.allCards}
                allIds={props.allIds}
                departments={props.departments}
                agents={props.agents}
                issues={props.issues}
                answersBefore={props.answersBefore}
                canMoveUp={props.canMoveUp}
                canMoveDown={props.canMoveDown}
                option={option}
                index={index}
                onChange={(next: GuidedOption) =>
                  set({ options: (card.options ?? []).map((item) => (item.id === option.id ? next : item)) })
                }
                onDelete={() => set({ options: (card.options ?? []).filter((item) => item.id !== option.id) })}
              />
            ))}
            <button
              type="button"
              className={addButtonTw}
              onClick={() =>
                set({
                  options: [
                    ...(card.options ?? []),
                    { id: `${card.id}-op-${(card.options ?? []).length + 1}-${props.allIds.length}`, label: `Opção ${(card.options ?? []).length + 1}`, action: { type: "next" } },
                  ],
                })
              }
            >
              <Plus size={16} aria-hidden="true" /> Adicionar opção
            </button>
          </div>
        </>
      ) : null}
      {card.type === "handoff" ? (
        <>
          {messageField("Mensagem antes de transferir", "Ex.: Vou te passar para nossa equipe. Um instante!")}
          <label className={labelTw}>
            Transferir para
            <select
              className={inputTw}
              value={card.targetMode ?? "QUEUE"}
              onChange={(event) =>
                set({ targetMode: event.target.value, departmentKey: undefined, userId: undefined })
              }
            >
              <option value="QUEUE">Fila geral de atendimento</option>
              <option value="PLATFORM">Automático, conforme a empresa</option>
              <option value="DEPARTMENT">Um time específico</option>
              <option value="PERSON">Uma pessoa específica</option>
            </select>
          </label>
          {card.targetMode === "DEPARTMENT" ? (
            <label className={labelTw}>
              Time
              <select
                className={inputTw}
                value={card.departmentKey ?? ""}
                onChange={(event) => set({ departmentKey: event.target.value || undefined })}
              >
                <option value="">Escolha o time</option>
                {props.departments.map((department) => (
                  <option key={department.key} value={department.key}>{department.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          {card.targetMode === "PERSON" ? (
            <label className={labelTw}>
              Pessoa
              <select
                className={inputTw}
                value={card.userId ?? ""}
                onChange={(event) => set({ userId: event.target.value || undefined })}
              >
                <option value="">Escolha a pessoa</option>
                {props.agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>{agent.name}</option>
                ))}
              </select>
            </label>
          ) : null}
        </>
      ) : null}
      {card.type === "tag" ? (
        <>
          <label className={labelTw}>
            Nome da tag
            <input
              className={inputTw}
              value={card.tagName ?? ""}
              maxLength={40}
              placeholder="Ex.: Novo lead"
              onChange={(event) => set({ tagName: event.target.value })}
            />
          </label>
          <p className={helpTw}>O cliente não vê nada neste passo; a tag classifica o contato para a equipe.</p>
        </>
      ) : null}
      {card.type === "reminder" ? (
        <>
          <label className={labelTw}>
            O que o lembrete deve dizer
            <input
              className={inputTw}
              value={card.reminderTitle ?? ""}
              maxLength={180}
              placeholder="Ex.: Retornar para o cliente"
              onChange={(event) => set({ reminderTitle: event.target.value })}
            />
          </label>
          <label className={labelTw}>
            Daqui a quantos minutos
            <input
              className={inputTw}
              type="number"
              min={1}
              max={43200}
              value={card.reminderMinutes ?? 30}
              onChange={(event) => set({ reminderMinutes: Number(event.target.value) })}
            />
          </label>
          <label className={labelTw}>
            Responsável
            <select
              className={inputTw}
              value={card.reminderUserId ?? ""}
              onChange={(event) => set({ reminderUserId: event.target.value || undefined })}
            >
              <option value="">Quem estiver atendendo a conversa</option>
              {props.agents.map((agent) => (
                <option key={agent.id} value={agent.id}>{agent.name}</option>
              ))}
            </select>
          </label>
          <p className={helpTw}>O cliente não vê nada neste passo; o lembrete fica para a equipe.</p>
        </>
      ) : null}

      {cardIssues.map((issue, index) => (
        <p key={index} className={issueTw} role="alert">{issue.message}</p>
      ))}
    </section>
  );
}

type OptionEditorProps = Omit<CardEditorProps, "onChange" | "onMove" | "onDuplicate" | "onDelete"> & {
  option: GuidedOption;
  index: number;
  onChange: (option: GuidedOption) => void;
  onDelete: () => void;
};

function GuidedOptionEditor(props: OptionEditorProps) {
  const { option, onChange } = props;
  const [addNested, setAddNested] = useState(false);
  const optionIssues = props.issues.filter((issue) => issue.optionId === option.id);
  const gotoTargets = flattenCards(props.allCards).filter(
    (candidate) => candidate.id !== props.card.id && !collectGuidedCardIds([props.card]).includes(candidate.id),
  );

  const setAction = (value: string) => {
    if (value === "next") onChange({ ...option, action: { type: "next" } });
    else if (value === "end") onChange({ ...option, action: { type: "end" } });
    else if (value === "goto") onChange({ ...option, action: { type: "goto", cardId: gotoTargets[0]?.id ?? "" } });
    else if (value === "steps") {
      onChange({
        ...option,
        action: { type: "steps", steps: [newGuidedCard("message", props.allIds)] },
      });
    }
  };

  const nestedSteps = option.action.type === "steps" ? option.action.steps : [];
  const updateNested = (steps: GuidedCard[]) => onChange({ ...option, action: { type: "steps", steps } });

  return (
    <div className="grid gap-2 rounded-token-sm border border-line bg-surface-2 p-3" data-guided-option={option.id}>
      <div className="flex flex-wrap items-end gap-2">
        <label className={`${labelTw} min-w-48 flex-1`}>
          Opção {props.index + 1}
          <input
            className={inputTw}
            value={option.label}
            placeholder="Ex.: Quero um orçamento"
            onChange={(event) => onChange({ ...option, label: event.target.value })}
          />
        </label>
        <label className={`${labelTw} min-w-48 flex-1`}>
          Se o cliente escolher esta opção…
          <select className={inputTw} value={option.action.type} onChange={(event) => setAction(event.target.value)}>
            <option value="next">Continuar para o próximo passo</option>
            <option value="steps">Fazer passos próprios e depois continuar</option>
            <option value="goto">Ir para um passo já criado</option>
            <option value="end">Encerrar a conversa</option>
          </select>
        </label>
        <button type="button" className={smallButtonTw} onClick={props.onDelete} aria-label={`Excluir opção ${props.index + 1}`}>
          <Trash2 size={14} aria-hidden="true" /> Excluir
        </button>
      </div>
      {option.action.type === "goto" ? (
        <label className={labelTw}>
          Ir para
          <select
            className={inputTw}
            value={option.action.cardId}
            onChange={(event) => onChange({ ...option, action: { type: "goto", cardId: event.target.value } })}
          >
            <option value="">Escolha o passo</option>
            {gotoTargets.map((target) => (
              <option key={target.id} value={target.id}>{guidedCardSummary(target)}</option>
            ))}
          </select>
        </label>
      ) : null}
      {option.action.type === "steps" ? (
        <div className="grid gap-3 border-l-2 border-line-strong pl-3">
          <p className={helpTw}>Estes passos acontecem só para quem escolher “{option.label.trim() || "esta opção"}”. Depois, o fluxo continua no próximo cartão.</p>
          {nestedSteps.map((nested, nestedIndex) => (
            <GuidedCardEditor
              key={nested.id}
              allCards={props.allCards}
              allIds={props.allIds}
              departments={props.departments}
              agents={props.agents}
              issues={props.issues}
              card={nested}
              depth={props.depth + 1}
              answersBefore={answersBefore(props.allCards, nested.id)}
              canMoveUp={nestedIndex > 0}
              canMoveDown={nestedIndex < nestedSteps.length - 1}
              onChange={(next: GuidedCard) => updateNested(nestedSteps.map((item) => (item.id === nested.id ? next : item)))}
              onMove={(direction) => {
                const target = nestedIndex + direction;
                if (target < 0 || target >= nestedSteps.length) return;
                const steps = [...nestedSteps];
                [steps[nestedIndex], steps[target]] = [steps[target]!, steps[nestedIndex]!];
                updateNested(steps);
              }}
              onDuplicate={() => {
                const copy = cloneGuidedCard(nested, props.allIds);
                updateNested([...nestedSteps.slice(0, nestedIndex + 1), copy, ...nestedSteps.slice(nestedIndex + 1)]);
              }}
              onDelete={() => updateNested(nestedSteps.filter((item) => item.id !== nested.id))}
            />
          ))}
          {addNested ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Adicionar passo dentro da opção">
              {nestedCardTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={smallButtonTw}
                  onClick={() => {
                    updateNested([...nestedSteps, newGuidedCard(type, props.allIds)]);
                    setAddNested(false);
                  }}
                >
                  <Plus size={14} aria-hidden="true" /> {guidedCardLabels[type]}
                </button>
              ))}
              <button type="button" className={smallButtonTw} onClick={() => setAddNested(false)}>
                Cancelar
              </button>
            </div>
          ) : (
            <button type="button" className={addButtonTw} onClick={() => setAddNested(true)}>
              <Plus size={16} aria-hidden="true" /> Adicionar passo nesta opção
            </button>
          )}
        </div>
      ) : null}
      {optionIssues.map((issue, index) => (
        <p key={index} className={issueTw} role="alert">{issue.message}</p>
      ))}
    </div>
  );
}

function flattenCards(cards: readonly GuidedCard[]): GuidedCard[] {
  const flat: GuidedCard[] = [];
  for (const card of cards) {
    flat.push(card);
    for (const option of card.options ?? []) {
      if (option.action.type === "steps") flat.push(...flattenCards(option.action.steps));
    }
  }
  return flat;
}
