"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, FileUp, GripVertical, Heading1, ListPlus,
  PenLine, Plus, Trash2, Type, X,
} from "lucide-react";
import {
  VARIABLE_CATALOG, VARIABLE_GROUPS, appendVariable, blocksToBody, exampleValues,
  extractVariableKeys, groupLabel, importTextToTemplate, inferVariable, moveBlock,
  parseBodyToBlocks, previewSegments, renderPreviewText, slugifyKey, sourceLabel, syncVariables, setBlockColumns, adjustSegmentWidth, resizeSegment, addSegmentBeside, moveSegment, removeSegment, applyRich, applyColor,
  DEFAULT_DOCUMENT_HEADER, type ContractBlock, type ContractBlockKind, type ContractVariable, type DocumentHeader,
} from "../lib/contract-blocks";
import { FaeterEnrollmentPreview, isFaeterEnrollmentContent } from "./faeter-enrollment-preview";
import { DocumentSheetPreview } from "./document-sheet-preview";

const panelTw = "grid content-start gap-3 rounded-xl border border-slate-200 bg-white p-4";
const titleTw = "m-0 text-sm font-extrabold text-slate-950";
const hintTw = "m-0 text-xs leading-normal text-slate-600";
const chipTw = "rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800 transition-colors hover:border-blue-500 hover:bg-blue-100";
const smallBtnTw = "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const iconBtnTw = "inline-grid size-7 place-items-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
const inputTw = "min-h-9 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-950 focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-blue-600";

const BLOCK_LABEL: Record<ContractBlockKind, string> = {
  title: "Título",
  paragraph: "Texto",
  section: "Cláusula / seção",
  signature: "Assinatura",
};

const NEW_BLOCK_TEXT: Record<ContractBlockKind, string> = {
  title: "CONTRATO DE PRESTAÇÃO DE SERVIÇOS",
  paragraph: "Escreva aqui o texto. Toque em um dado ao lado para inserir no texto, sem digitar códigos.",
  section: "1. OBJETO\nDescreva aqui esta cláusula.",
  signature: "CONTRATANTE: ______________________________\nCONTRATADA: ______________________________",
};

const DEFAULT_BODY = [
  "CONTRATO DE PRESTAÇÃO DE SERVIÇOS",
  "CONTRATANTE: {{nome_cliente}}, CPF/CNPJ {{cpf_cnpj}}, com sede/residência em {{endereco}}.",
  "CONTRATADA: {{empresa_nome}}, CNPJ {{empresa_cnpj}}, com sede em {{empresa_endereco}}.",
  "1. OBJETO\n{{objetivo}}",
  "2. VALOR E PAGAMENTO\nO valor acordado é de {{valor}}, pago da seguinte forma: {{forma_pagamento}}.",
  "3. PRAZO\nEste contrato vigora pelo prazo de {{prazo}}, a partir da assinatura.",
  "CONTRATANTE: ______________________________\nCONTRATADA: ______________________________",
].join("\n\n");

let localSequence = 0;
const newBlock = (kind: ContractBlockKind): ContractBlock => ({
  id: `novo-${++localSequence}`,
  kind,
  text: NEW_BLOCK_TEXT[kind],
});

export function ContractBuilder({
  initialBody,
  initialVariables,
  initialHeader,
  onChange,
  onHeaderChange,
  onReviewPendingChange,
  companyValues = {},
}: {
  initialBody: string;
  initialVariables: ContractVariable[];
  initialHeader?: DocumentHeader | null;
  onChange: (body: string, variables: ContractVariable[]) => void;
  onHeaderChange?: (header: DocumentHeader) => void;
  onReviewPendingChange?: (pending: boolean) => void;
  companyValues?: Record<string, string>;
}) {
  const [header, setHeader] = useState<DocumentHeader>(initialHeader ?? DEFAULT_DOCUMENT_HEADER);
  const updateHeader = (patch: Partial<DocumentHeader>) => {
    const next = { ...header, ...patch };
    setHeader(next);
    onHeaderChange?.(next);
  };
  const logoRef = useRef<HTMLInputElement>(null);
  const loadLogo = (file: File) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 480 / image.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      updateHeader({ logoDataUrl: canvas.toDataURL("image/png") });
    };
    image.src = url;
  };
  const [blocks, setBlocks] = useState<ContractBlock[]>(() =>
    parseBodyToBlocks(initialBody.trim() ? initialBody : DEFAULT_BODY));
  const [variables, setVariables] = useState<ContractVariable[]>(() =>
    syncVariables(blocksToBody(parseBodyToBlocks(initialBody.trim() ? initialBody : DEFAULT_BODY)), initialVariables));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [reviewPending, setReviewPending] = useState(false);
  const [importNotice, setImportNotice] = useState("");
  const [customLabel, setCustomLabel] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const body = useMemo(() => blocksToBody(blocks), [blocks]);
  const examples = useMemo(() => exampleValues(body, variables, companyValues), [body, variables, companyValues]);
  const preview = useMemo(() => previewSegments(body, examples, variables), [body, examples, variables]);
  const keysInBody = useMemo(() => extractVariableKeys(body), [body]);

  // Modelo novo: já nasce com um contrato de exemplo editável.
  useEffect(() => {
    if (!initialBody.trim()) onChange(body, variables);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function emit(nextBlocks: ContractBlock[], nextVariables: ContractVariable[]) {
    const nextBody = blocksToBody(nextBlocks);
    const synced = syncVariables(nextBody, nextVariables);
    setBlocks(nextBlocks);
    setVariables(synced);
    onChange(nextBody, synced);
  }

  function setReview(pending: boolean) {
    setReviewPending(pending);
    onReviewPendingChange?.(pending);
  }

  function updateBlock(id: string, patch: Partial<ContractBlock>) {
    emit(blocks.map((block) => (block.id === id ? { ...block, ...patch } : block)), variables);
  }

  function insertVariable(key: string) {
    const target = blocks.find((block) => block.id === selectedId) ?? blocks[blocks.length - 1];
    if (!target) return;
    setSelectedId(target.id);
    updateBlock(target.id, { text: appendVariable(target.text, key) });
  }

  function addCustomField() {
    const label = customLabel.trim();
    if (!label) return;
    let key = slugifyKey(label);
    if (keysInBody.includes(key)) key = `${key}_2`.slice(0, 40);
    setCustomLabel("");
    const target = blocks.find((block) => block.id === selectedId) ?? blocks[blocks.length - 1];
    if (!target) return;
    const nextBlocks = blocks.map((block) =>
      block.id === target.id ? { ...block, text: appendVariable(block.text, key) } : block);
    emit(nextBlocks, [...variables, { key, label, type: "text", required: false, group: "formulario", source: "formulario" }]);
  }

  function removeVariable(variable: ContractVariable) {
    const token = new RegExp(`\\{\\{${variable.key}\\}\\}`, "gi");
    emit(
      blocks.map((block) => ({ ...block, text: block.text.replace(token, "").replace(/[ \t]{2,}/g, " ") })),
      variables.filter((item) => item.key !== variable.key),
    );
  }

  function applyImport(raw: string, filename = "") {
    const imported = importTextToTemplate(raw, filename);
    if (!imported.body) {
      setImportNotice("Não encontrei texto nesse arquivo. Confira e tente de novo.");
      return;
    }
    setBlocks(imported.blocks);
    setVariables(imported.variables);
    setSelectedId(imported.blocks[0]?.id ?? null);
    onChange(imported.body, imported.variables);
    setReview(true);
    setImportNotice(
      imported.unknownKeys.length
        ? `Importado para revisão. ${imported.variables.length} campo(s) detectado(s); ${imported.unknownKeys.length} desconhecido(s) (${imported.unknownKeys.join(", ")}) — confira grupo e rótulo abaixo antes de salvar.`
        : `Importado para revisão. ${imported.variables.length} campo(s) detectado(s) — confira abaixo antes de salvar.`,
    );
  }

  async function importFile(file: File) {
    if (!/\.(txt|md|markdown|html?)$/i.test(file.name)) {
      setImportNotice("Nesta etapa a importação aceita .txt, .md e .html. Arquivos .docx e .pdf ainda não são importados — copie o texto e cole abaixo.");
      return;
    }
    applyImport(await file.text(), file.name);
  }

  return (
    <div className="grid gap-4">
      <section className={panelTw} aria-label="Como fazer, passo a passo">
        <h3 className={titleTw}>Como fazer</h3>
        <ol className="m-0 grid list-decimal gap-1 pl-5 text-xs leading-normal text-slate-700">
          <li><strong>Importe ou crie:</strong> envie um arquivo .txt/.md/.html, cole o texto ou monte os blocos abaixo.</li>
          <li><strong>Insira os dados:</strong> toque em um bloco e depois em um dado (cliente, empresa, valor…) — não precisa digitar código.</li>
          <li><strong>Confira a prévia:</strong> veja o documento completo ao lado; o que faltar aparece destacado.</li>
          <li><strong>Salve e gere:</strong> salve o modelo, abra ele na lista, preencha, veja a prévia completa e só então gere.</li>
        </ol>
      </section>

      <section className={panelTw} aria-label="Importar modelo existente">
        <h3 className={titleTw}>Importar um modelo que você já tem</h3>
        <p className={hintTw}>
          Envie um arquivo <strong>.txt</strong>, <strong>.md</strong> ou <strong>.html</strong>, ou cole o texto.
          Arquivos <strong>.docx</strong> e <strong>.pdf</strong> ainda não são importados nesta etapa.
          Os campos detectados aparecem para revisão e o modelo só salva depois que você confirmar.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept=".txt,.md,.markdown,.html,.htm" className="hidden"
            aria-label="Arquivo do modelo" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file); event.target.value = ""; }} />
          <button type="button" className={smallBtnTw} onClick={() => fileRef.current?.click()}>
            <FileUp size={14} aria-hidden="true" /> Escolher arquivo .txt/.md/.html
          </button>
        </div>
        <label className="grid gap-1.5 text-xs font-bold text-slate-600">
          Ou cole o texto do contrato
          <textarea className={inputTw} rows={4} value={pasteText} onChange={(event) => setPasteText(event.target.value)}
            placeholder={"CONTRATO...\nContratante: [Nome do cliente]\nValor: {{valor}}"} />
        </label>
        <div>
          <button type="button" className={smallBtnTw} disabled={!pasteText.trim()}
            onClick={() => applyImport(pasteText)}>
            Importar texto colado para revisão
          </button>
        </div>
        {importNotice ? (
          <p role="status" className="m-0 flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs text-orange-900">
            <AlertTriangle size={14} aria-hidden="true" /> {importNotice}
          </p>
        ) : null}
        {reviewPending ? (
          <button type="button" className={smallBtnTw} onClick={() => setReview(false)}>
            Revisei os campos importados — liberar salvamento
          </button>
        ) : null}
      </section>

      <section className={panelTw} aria-label="Cabeçalho do documento">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className={titleTw}>Cabeçalho (acima de todos os blocos)</h3>
          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <input type="checkbox" checked={header.enabled} onChange={(event) => updateHeader({ enabled: event.target.checked })} />
            Mostrar cabeçalho
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
            Colunas
            <select className="rounded-md border border-slate-200 px-1.5 py-1" value={header.columns}
              onChange={(event) => updateHeader({ columns: Number(event.target.value) as 1 | 2 | 3 })}>
              <option value={1}>1 coluna</option>
              <option value={2}>2 colunas</option>
              <option value={3}>3 colunas</option>
            </select>
          </label>
        </div>
        {header.enabled ? (
          <div className="grid gap-3 md:grid-cols-3">
            <div className="grid content-start gap-2">
              <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-500">1ª coluna · Logotipo</strong>
              {header.logoDataUrl ? (
                <img src={header.logoDataUrl} alt="Logotipo do cabeçalho" style={{ width: header.logoWidth }} className="max-w-full" />
              ) : <p className={hintTw}>Sem logotipo: aparece o nome da empresa.</p>}
              <input ref={logoRef} type="file" accept="image/png,image/jpeg" className="hidden" aria-label="Imagem do logotipo"
                onChange={(event) => { const file = event.target.files?.[0]; if (file) loadLogo(file); event.target.value = ""; }} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={smallBtnTw} onClick={() => logoRef.current?.click()}>Inserir imagem</button>
                {header.logoDataUrl ? <button type="button" className={smallBtnTw} onClick={() => updateHeader({ logoDataUrl: "" })}>Remover</button> : null}
              </div>
              <label className="grid gap-1 text-xs font-bold text-slate-600">
                Tamanho do logotipo: {header.logoWidth}px
                <input type="range" min={40} max={220} value={header.logoWidth}
                  onChange={(event) => updateHeader({ logoWidth: Number(event.target.value) })} />
              </label>
            </div>
            <label className="grid content-start gap-1.5 text-xs font-bold text-slate-600">
              <span className="font-extrabold uppercase tracking-wide text-slate-500">2ª coluna · Dados da empresa</span>
              <textarea className={inputTw} rows={4} value={header.companyText}
                onChange={(event) => updateHeader({ companyText: event.target.value })} />
              <span className={hintTw}>Use dados como {"{{empresa_nome}}"} e {"{{empresa_endereco}}"}.</span>
            </label>
            <div className="grid content-start gap-2">
              <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-500">Cores e dados do cabeçalho</strong>
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
                <label className="flex items-center gap-1">Fundo <input type="color" aria-label="Cor de fundo do cabeçalho" className="h-7 w-9 cursor-pointer rounded border border-slate-200" value={header.backgroundColor || "#162a45"} onChange={(e) => updateHeader({ backgroundColor: e.target.value })} /></label>
                <label className="flex items-center gap-1">Texto <input type="color" aria-label="Cor do texto do cabeçalho" className="h-7 w-9 cursor-pointer rounded border border-slate-200" value={header.textColor || "#ffffff"} onChange={(e) => updateHeader({ textColor: e.target.value })} /></label>
                <label className="flex items-center gap-1">Detalhe <input type="color" aria-label="Cor de detalhe do cabeçalho" className="h-7 w-9 cursor-pointer rounded border border-slate-200" value={header.accentColor || "#c59b27"} onChange={(e) => updateHeader({ accentColor: e.target.value })} /></label>
                <button type="button" className={smallBtnTw} onClick={() => updateHeader({ backgroundColor: "", textColor: "", accentColor: "" })}>Voltar à cor da empresa</button>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-bold text-slate-700">
                {([["showLogo", "Logo"], ["showName", "Nome"], ["showSubtitle", "Subtítulo"], ["showContacts", "Contatos"], ["showAddress", "Endereço"]] as const).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={header[key] !== false} onChange={(e) => updateHeader({ [key]: e.target.checked })} /> {label}
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600">
                <label className="flex items-center gap-1">Logo
                  <select className="rounded-md border border-slate-200 px-1.5 py-1" value={header.logoAlign ?? "left"} onChange={(e) => updateHeader({ logoAlign: e.target.value as DocumentHeader["logoAlign"] })}>
                    <option value="left">à esquerda</option><option value="center">no centro</option><option value="right">à direita</option>
                  </select>
                </label>
                <label className="flex items-center gap-1">Texto
                  <select className="rounded-md border border-slate-200 px-1.5 py-1" value={header.textAlign ?? "left"} onChange={(e) => updateHeader({ textAlign: e.target.value as DocumentHeader["textAlign"] })}>
                    <option value="left">à esquerda</option><option value="center">no centro</option><option value="right">à direita</option>
                  </select>
                </label>
                <label className="flex items-center gap-1">Fonte {header.fontScale ?? 100}%
                  <input type="range" min={80} max={140} value={header.fontScale ?? 100} onChange={(e) => updateHeader({ fontScale: Number(e.target.value) })} />
                </label>
              </div>
              <div className="flex flex-wrap gap-1">
                <button type="button" className={smallBtnTw} onClick={() => updateHeader({ companyText: applyRich(header.companyText, "bold") })}><strong>N</strong> nos dados</button>
                <button type="button" className={smallBtnTw} onClick={() => updateHeader({ companyText: applyRich(header.companyText, "italic") })}><em>I</em> nos dados</button>
                <button type="button" className={smallBtnTw} onClick={() => updateHeader({ companyText: applyRich(header.companyText, "underline") })}><u>S</u> nos dados</button>
              </div>
            </div>
            <div className="grid content-start gap-2">
              <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-500">3ª coluna · Número</strong>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <input type="checkbox" checked={header.showNumber} onChange={(event) => updateHeader({ showNumber: event.target.checked })} />
                Mostrar número do documento
              </label>
              <input className={inputTw} value={header.numberLabel} aria-label="Rótulo do número"
                placeholder="Ex.: Contrato n.º" onChange={(event) => updateHeader({ numberLabel: event.target.value })} />
            </div>
          </div>
        ) : null}
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className={panelTw} aria-label="Montar o documento">
          <h3 className={titleTw}>Monte o documento</h3>
          <p className={hintTw}>Arraste pela alça ou use as setas para reordenar. Toque em um bloco e depois em um dado para inserir no texto.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={smallBtnTw} onClick={() => emit([...blocks, newBlock("title")], variables)}><Heading1 size={14} /> Título</button>
            <button type="button" className={smallBtnTw} onClick={() => emit([...blocks, newBlock("paragraph")], variables)}><Type size={14} /> Texto</button>
            <button type="button" className={smallBtnTw} onClick={() => emit([...blocks, newBlock("section")], variables)}><ListPlus size={14} /> Cláusula</button>
            <button type="button" className={smallBtnTw} onClick={() => emit([...blocks, newBlock("signature")], variables)}><PenLine size={14} /> Assinatura</button>
          </div>

          <div className="grid gap-2.5">
            {blocks.map((block, index) => (
              <article key={block.id}
                className={`grid gap-2 rounded-xl border bg-white p-3 shadow-sm ${selectedId === block.id ? "border-blue-500" : "border-slate-200"}`}
                onClick={() => setSelectedId(block.id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => { event.preventDefault(); if (dragIndex !== null) emit(moveBlock(blocks, dragIndex, index), variables); setDragIndex(null); }}>
                <header className="flex items-center gap-1.5">
                  <span draggable aria-label={`Arrastar bloco ${index + 1}`} title="Arraste para reordenar"
                    className="cursor-grab text-slate-400" onDragStart={() => setDragIndex(index)} onDragEnd={() => setDragIndex(null)}>
                    <GripVertical size={16} aria-hidden="true" />
                  </span>
                  <select aria-label="Tipo do bloco" className="rounded-md border border-slate-200 px-1.5 py-1 text-xs font-bold text-slate-700"
                    value={block.kind} onChange={(event) => updateBlock(block.id, { kind: event.target.value as ContractBlockKind })}>
                    {(Object.keys(BLOCK_LABEL) as ContractBlockKind[]).map((kind) => (
                      <option key={kind} value={kind}>{BLOCK_LABEL[kind]}</option>
                    ))}
                  </select>
                  <span className="ml-auto flex gap-1">
                    <button type="button" className={iconBtnTw} aria-label="Mover bloco para cima" disabled={index === 0}
                      onClick={() => emit(moveBlock(blocks, index, index - 1), variables)}><ArrowUp size={14} /></button>
                    <button type="button" className={iconBtnTw} aria-label="Mover bloco para baixo" disabled={index === blocks.length - 1}
                      onClick={() => emit(moveBlock(blocks, index, index + 1), variables)}><ArrowDown size={14} /></button>
                    <button type="button" className={iconBtnTw} aria-label="Remover bloco" disabled={blocks.length === 1}
                      onClick={() => emit(blocks.filter((item) => item.id !== block.id), variables)}><Trash2 size={14} /></button>
                  </span>
                </header>
                <textarea aria-label={`${BLOCK_LABEL[block.kind]} ${index + 1}`}
                  className={`${inputTw} ${block.kind === "title" ? "text-center font-extrabold uppercase" : ""}`}
                  rows={block.kind === "title" ? 1 : Math.min(8, Math.max(2, block.text.split("\n").length + 1))}
                  value={block.text}
                  onFocus={() => setSelectedId(block.id)}
                  onChange={(event) => updateBlock(block.id, { text: event.target.value })} />
                <div className="flex flex-wrap items-center gap-1" aria-label="Formatação e colunas do bloco">
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "bold") })}><strong>N</strong></button>
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "italic") })}><em>I</em></button>
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "underline") })}><u>S</u></button>
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "heading") })}>Título</button>
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "list") })}>Lista</button>
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "left") })}>Esq.</button>
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "center") })}>Centro</button>
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "right") })}>Dir.</button>
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "smaller") })}>A-</button>
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: applyRich(block.text, "bigger") })}>A+</button>
                  <input type="color" aria-label="Cor do texto" className="h-7 w-9 cursor-pointer rounded border border-slate-200" onChange={(event) => updateBlock(block.id, { text: applyColor(block.text, event.target.value) })} />
                  <span className="ml-2 text-xs font-bold text-slate-500">Colunas lado a lado:</span>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((cols) => (
                    <button key={cols} type="button" className={smallBtnTw} title={`${cols} coluna${cols > 1 ? "s" : ""}`} aria-label={`Usar ${cols} colunas`} onClick={() => updateBlock(block.id, { text: setBlockColumns(block.text, cols) })}>
                      <span className="flex items-end gap-px" aria-hidden="true">{Array.from({ length: cols }).map((_, i) => <span key={i} className="block h-3 w-1 rounded-sm bg-current opacity-70" />)}</span>
                      {cols}
                    </button>
                  ))}
                  <button type="button" className={smallBtnTw} onClick={() => updateBlock(block.id, { text: addSegmentBeside(block.text) })}>+ Adicionar ao lado</button>
                  {block.text.split("\n").map((line, row) => line.includes("||") ? line.split("||").map((part, segment) => {
                    const widthMatch = part.trim().match(/^\[(\d{1,2})\]/);
                    const width = widthMatch ? Number(widthMatch[1]) : Math.floor(12 / line.split("||").length);
                    return (
                    <span key={`${row}-${segment}`} className="flex items-center gap-0.5 rounded-md border border-slate-200 px-1 py-0.5 text-xs text-slate-500">
                      Coluna {segment + 1}
                      <span className="flex h-2 w-10 overflow-hidden rounded bg-slate-100" aria-hidden="true"><span className="bg-blue-500" style={{ width: `${Math.min(100, (width / 12) * 100)}%` }} /></span>
                      <input type="range" min={1} max={11} step={1} value={width} aria-label={`Arrastar divisória da coluna ${segment + 1}`} title="Arraste a divisória; as outras colunas se ajustam" className="w-16 cursor-ew-resize" onChange={(event) => updateBlock(block.id, { text: resizeSegment(block.text, row, segment, Number(event.target.value)) })} />
                      <button type="button" className={smallBtnTw} aria-label={`Mover coluna ${segment + 1} para a esquerda`} onClick={() => updateBlock(block.id, { text: moveSegment(block.text, row, segment, -1) })}><ArrowLeft size={12} /></button>
                      <button type="button" className={smallBtnTw} aria-label={`Mover coluna ${segment + 1} para a direita`} onClick={() => updateBlock(block.id, { text: moveSegment(block.text, row, segment, 1) })}><ArrowRight size={12} /></button>
                      <button type="button" className={smallBtnTw} aria-label={`Diminuir largura da coluna ${segment + 1}`} onClick={() => updateBlock(block.id, { text: adjustSegmentWidth(block.text, row, segment, -1) })}>-</button>
                      <button type="button" className={smallBtnTw} aria-label={`Aumentar largura da coluna ${segment + 1}`} onClick={() => updateBlock(block.id, { text: adjustSegmentWidth(block.text, row, segment, 1) })}>+</button>
                      <button type="button" className={smallBtnTw} aria-label={`Remover coluna ${segment + 1}`} onClick={() => updateBlock(block.id, { text: removeSegment(block.text, row, segment) })}><X size={12} /></button>
                    </span>
                    );
                  }) : null)}
                </div>
              </article>
            ))}
          </div>

          <div className="grid gap-3 border-t border-slate-200 pt-3">
            <h4 className={titleTw}>Inserir dado no bloco selecionado</h4>
            {VARIABLE_GROUPS.filter((group) => group.id !== "formulario").map((group) => (
              <div key={group.id} className="grid gap-1.5">
                <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-500">{group.label}</strong>
                <div className="flex flex-wrap gap-1.5">
                  {VARIABLE_CATALOG.filter((entry) => entry.group === group.id).map((entry) => (
                    <button key={entry.key} type="button" className={chipTw} title={`${entry.label} — ${sourceLabel(entry.source)}`}
                      onClick={() => insertVariable(entry.key)}>
                      + {entry.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="grid gap-1.5">
              <strong className="text-xs font-extrabold uppercase tracking-wide text-slate-500">Campos do formulário</strong>
              <p className={hintTw}>Crie um campo próprio (respondido ao gerar e, na próxima etapa, pelo formulário do cliente).</p>
              <div className="flex flex-wrap gap-2">
                <input className={`${inputTw} max-w-xs`} value={customLabel} onChange={(event) => setCustomLabel(event.target.value)}
                  placeholder="Ex.: Nome do responsável" aria-label="Nome do novo campo" />
                <button type="button" className={smallBtnTw} disabled={!customLabel.trim()} onClick={addCustomField}>
                  <Plus size={14} /> Adicionar campo
                </button>
              </div>
            </div>
          </div>
        </section>

        <div className="grid content-start gap-4">
          <section className={panelTw} aria-label="Prévia do documento completo">
            <h3 className={titleTw}>Prévia completa (valores de exemplo)</h3>
            {preview.missing.length ? (
              <p role="alert" className="m-0 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                Faltando preencher: {preview.missing.map((key) => variables.find((v) => v.key === key)?.label ?? inferVariable(key).label).join(", ")}
              </p>
            ) : null}
            {isFaeterEnrollmentContent(renderPreviewText(body, examples)) ? (
              <FaeterEnrollmentPreview content={renderPreviewText(body, examples)} companyValues={examples} logoDataUrl={header.logoDataUrl} />
            ) : (
              <DocumentSheetPreview content={renderPreviewText(body, examples)} companyValues={examples} logoDataUrl={header.logoDataUrl} header={header} />
            )}
          </section>

          <section className={panelTw} aria-label="De onde vem cada dado">
            <h3 className={titleTw}>De onde vem cada dado</h3>
            {keysInBody.length ? (
              <ul className="m-0 grid list-none gap-1.5 p-0 text-xs text-slate-700">
                {keysInBody.map((key) => {
                  const variable = variables.find((item) => item.key === key);
                  const inferred = inferVariable(key);
                  return (
                    <li key={key} className="flex flex-wrap items-baseline gap-x-2">
                      <strong>{variable?.label ?? inferred.label}</strong>
                      <span className="text-slate-500">{groupLabel(variable?.group ?? inferred.group)} · {sourceLabel(variable?.source ?? inferred.source)}</span>
                      {variable?.unknown ? <span className="rounded bg-orange-100 px-1.5 py-0.5 font-bold text-orange-900">revisar</span> : null}
                    </li>
                  );
                })}
              </ul>
            ) : <p className={hintTw}>Nenhum dado inserido ainda.</p>}
          </section>

          <section className={panelTw} aria-label="Campos que serão pedidos">
            <h3 className={titleTw}>Campos que serão pedidos ao gerar</h3>
            {variables.length ? variables.map((variable) => (
              <div key={variable.key} className="grid gap-1.5 rounded-lg border border-slate-200 p-2.5">
                <div className="flex items-center gap-2">
                  <input className={inputTw} value={variable.label} aria-label={`Rótulo de ${variable.key}`}
                    onChange={(event) => emit(blocks, variables.map((item) => item.key === variable.key ? { ...item, label: event.target.value, unknown: false } : item))} />
                  <button type="button" className={iconBtnTw} aria-label={`Remover campo ${variable.label}`} onClick={() => removeVariable(variable)}>
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <select className="rounded-md border border-slate-200 px-1.5 py-1 font-semibold" value={variable.group ?? "formulario"}
                    aria-label={`Grupo de ${variable.label}`}
                    onChange={(event) => emit(blocks, variables.map((item) => item.key === variable.key ? { ...item, group: event.target.value, unknown: false } : item))}>
                    {VARIABLE_GROUPS.map((group) => <option key={group.id} value={group.id}>{group.label}</option>)}
                  </select>
                  <select className="rounded-md border border-slate-200 px-1.5 py-1 font-semibold" value={variable.type}
                    aria-label={`Tipo de ${variable.label}`}
                    onChange={(event) => emit(blocks, variables.map((item) => item.key === variable.key ? { ...item, type: event.target.value as ContractVariable["type"] } : item))}>
                    <option value="text">Texto</option>
                    <option value="longtext">Texto longo</option>
                    <option value="date">Data</option>
                    <option value="money">Dinheiro</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input type="checkbox" checked={variable.required === true}
                      onChange={(event) => emit(blocks, variables.map((item) => item.key === variable.key ? { ...item, required: event.target.checked } : item))} />
                    Obrigatório
                  </label>
                  {variable.unknown ? <span className="rounded bg-orange-100 px-1.5 py-0.5 font-bold text-orange-900">desconhecido — revise</span> : null}
                </div>
              </div>
            )) : <p className={hintTw}>Nenhum campo manual: tudo vem automático da empresa/sistema.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
