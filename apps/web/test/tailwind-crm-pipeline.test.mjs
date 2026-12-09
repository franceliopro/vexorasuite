import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

const crm = read("src/app/crm-workspace.tsx");
const config = read("tailwind.config.ts");

/** Cada etapa deve usar um gradiente literal próprio, válido em light e dark. */
const gradientesPorTom = {
  violet: "from-violet-50 to-violet-200 dark:from-violet-950 dark:to-violet-900",
  rose: "from-rose-50 to-rose-200 dark:from-rose-950 dark:to-rose-900",
  orange: "from-orange-50 to-orange-200 dark:from-orange-950 dark:to-orange-900",
  green: "from-blue-50 to-blue-200 dark:from-blue-800 dark:to-slate-900",
  blue: "from-blue-50 to-blue-200 dark:from-blue-800 dark:to-slate-900",
};

/** Só o Kanban migrado; Clientes/Contatos e diálogos entram nas próximas fatias. */
const inicio = crm.indexOf('data-testid="crm-pipeline"');
const fim = crm.indexOf('view === "origins"', inicio);
assert.ok(inicio >= 0 && fim > inicio, "a fatia do Kanban não foi encontrada");
const migrado = crm.slice(inicio, fim);

/** Os tons ficam antes do Kanban; também devem passar pelo filtro de remendos. */
const inicioTones = crm.indexOf("const stageTones = {");
const fimTones = crm.indexOf("} as const;", inicioTones);
assert.ok(inicioTones >= 0 && fimTones > inicioTones, "os tons das etapas não foram encontrados");
const tons = crm.slice(inicioTones, fimTones);

/** Cores de tag são dados do contato, não remendos visuais. */
const semDados = migrado
  .replace(/style=\{\{[^}]*\}\}/g, "")
  .replace(/const color=tag\.color\|\|"#[0-9a-fA-F]{3,8}";/g, "");
/** Só as classes: data-testid, ids e aria-* não são classes componente. */
const classes = [...migrado.matchAll(/className=(?:"([^"]*)"|\{([\s\S]*?)\})/g)]
  .map((match) => match[1] ?? match[2])
  .join("\n");
/** As utilities com sufixo crm-* vivem no preset e são aceitas. */
const semTokens = classes.replace(
  /(?:\b|\s)(?:min|max)-[hw]-crm-[a-z-]+|\b(?:auto-cols|border-t|w|py)-crm-[a-z-]+/g,
  "",
);

test("o Kanban do CRM não usa classes componente", () => {
  assert.doesNotMatch(semTokens, /\bcrm-[a-z][a-z0-9-]*/);
  // As utilities ov-tablet:* do preset são aceitas; classes de tela não.
  assert.doesNotMatch(semTokens, /\b(?:ov|vx|ib)-[a-z][a-z0-9-]*(?=[\s"'+]|$)/);
});

test("a fatia usa só utilities do preset, sem remendos", () => {
  for (const fonte of [semDados, tons]) {
    for (const forbidden of [
      /\[[a-z-]+:\s*[^]\s]+\]/,
      /#[0-9a-fA-F]{3,8}\b/,
      /!important/,
      /@apply/,
    ]) {
      const match = fonte.match(forbidden);
      assert.equal(match, null, `remendo visual encontrado: ${match?.[0]}`);
    }
  }
  for (const utility of [
    'data-testid="crm-pipeline"',
    "grid-flow-col auto-cols-crm-stage",
    "min-h-crm-column max-h-crm-column",
    "snap-x snap-proximity",
    "bg-linear-to-b",
    "w-crm-accent",
    "border-t-crm-stage",
    "group-hover:text-blue-800",
  ]) {
    assert.ok(migrado.includes(utility), `falta a utility ${utility}`);
  }
  for (const [tom, gradiente] of Object.entries(gradientesPorTom)) {
    assert.ok(crm.includes(`column: "${gradiente}"`), `o tom ${tom} deve expor o gradiente ${gradiente}`);
  }
  assert.ok(migrado.includes("+ tone.column"), "a coluna deve usar o gradiente do seu tom");
  assert.doesNotMatch(migrado, /from-blue-50 to-zinc-200/, "o gradiente fixo não pode permanecer");
});

test("o drag e a acessibilidade do Kanban continuam intactos", () => {
  assert.ok(crm.includes('id="crm-tabpanel"'));
  assert.ok(crm.includes('role="tabpanel"'));
  assert.ok(crm.includes('aria-labelledby={`crm-tab-${view}`}'));
  assert.ok(migrado.includes('aria-label="Pipeline comercial"'));
  assert.ok(crm.includes('data-testid="crm-loading"'));
  assert.ok(crm.includes("py-crm-loading-y"));
  assert.ok(crm.includes("animate-spin"));

  for (const handler of ["onDragOver", "onDragLeave", "onDrop", "onDragStart", "onDragEnd"]) {
    assert.ok(migrado.includes(handler), `perdeu ${handler}`);
  }
  assert.ok(migrado.includes("draggable"));
  assert.ok(crm.includes('event.dataTransfer.effectAllowed = "move"'));
  assert.ok(crm.includes('event.dataTransfer.setData("text/plain", contact.id)'));
  assert.ok(crm.includes('event.dataTransfer.getData("text/plain")'));

  for (const label of [
    'aria-label={"Adicionar contato em " + stage.label}',
    'aria-label={"Abrir ficha de " + contactName(contact)}',
    'aria-label={"Progresso no pipeline — etapa "',
    'aria-label={"Ações rápidas para " + contact.name}',
    'aria-label={"Chamar " + contact.name + " no WhatsApp"}',
    'aria-label={"Ligar para " + contact.name}',
    'aria-label={"Enviar e-mail para " + contact.name}',
    'aria-label={"Mover " + contactName(contact) + " para outra etapa"}',
    'aria-label={"Retirar "+contact.name+" do pipeline"}',
  ]) {
    assert.ok(migrado.includes(label), `perdeu ${label}`);
  }
  assert.equal((migrado.match(/role="group"/g) ?? []).length >= 1, true);
  assert.ok(migrado.includes('role="img"'));
});

test("o slot de inserção e a ordenação manual do Kanban estão presentes", () => {
  assert.ok(migrado.includes('data-testid="crm-drop-slot"'));
  assert.ok(migrado.includes("data-crm-card-id={contact.id}"));
  assert.ok(migrado.includes("updateDropSlot(event, stage.id)"));
  assert.ok(migrado.includes("dropAtPosition(event, stage.id)"));
  assert.ok(crm.includes("insertionIndexFromPointer(event.currentTarget, event.clientY"));
  assert.ok(crm.includes("globalIndexFor(stage, visibleIndex, id)"));
  assert.ok(crm.includes("JSON.stringify(position === undefined ? { stage } : { stage, position: targetPosition })"));
  assert.ok(crm.includes('aria-label={"Subir " + contactName(contact) + " na etapa"}'));
  assert.ok(crm.includes('aria-label={"Descer " + contactName(contact) + " na etapa"}'));
  assert.ok(crm.includes("moveContact(contact, stage.id as CrmStage, cardIndex - 1)"));
  assert.ok(crm.includes("moveContact(contact, stage.id as CrmStage, cardIndex)"));
  assert.ok(crm.includes("motion-reduce:animate-none"));
  assert.ok(migrado.includes('data-testid="crm-order-saving"'));
  assert.ok(crm.includes("ordem confirmada."));
});

test("as medidas do Kanban vivem no preset", () => {
  for (const token of [
    '"crm-stage": "minmax(272px, 1fr)"',
    '"crm-column": "280px"',
    '"crm-card": "152px"',
    '"crm-heading": "62px"',
    '"crm-column": "calc(100dvh - var(--top) - 235px)"',
    '"crm-accent": "3px"',
    '"crm-stage": "3px"',
    '"crm-loading-y": "60px"',
  ]) {
    assert.ok(config.includes(token), `o preset deve expor ${token}`);
  }
});
