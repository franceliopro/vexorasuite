"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useModalDialog } from "../lib/use-modal-dialog";
import { ContractBuilder } from "./contract-builder";
import { parseFieldLine } from "../lib/contract-blocks";
import { DocumentSignaturePanel, SIGNATURE_LABELS, type SignatureSummary } from "./document-signature-panel";
import { FaeterEnrollmentPreview, isFaeterEnrollmentContent } from "./faeter-enrollment-preview";
import type { ContractVariable, DocumentHeader } from "../lib/contract-blocks";
import {
  FileText, Plus, RefreshCw, Printer, Mail, Trash2, Pencil, Sparkles, Link2, Copy, Ban, PenLine,
} from "lucide-react";

type Variable = ContractVariable;
type DocumentPreview = { content: string; missing: Array<{ key: string; label: string; required: boolean }>; sources: Array<{ key: string; label: string; group: string; source: string; value: string; filled: boolean }> };
type Template = { id: string; kind: string; name: string; description: string; variables: Variable[]; header?: DocumentHeader | null };
type CatalogItem = { id: string; kind: string; name: string; priceCents: number; currency: string; unit: string; category?: string | null };
type Generated = { id: string; name: string; kind: string; contactName?: string | null; sentAt?: string | null; sentTo?: string | null; createdAt: string; content?: string };
type Contact = { id: string; name: string; phone?: string | null; email?: string | null };
type FormLink = {
  id: string; state: string; expiresAt: string; submittedAt?: string | null;
  answers?: Record<string, string> | null; nextStep?: string | null;
  contact?: { name: string; phone?: string | null; email?: string | null } | null;
  generatedDocument?: { id: string; name: string; kind: string } | null;
};
const FORM_STATE_LABELS: Record<string, string> = {
  ACTIVE: "Aguardando o cliente", SUBMITTED: "Recebido", REVOKED: "Cancelado", EXPIRED: "Expirado",
};
const CLIENT_KEYS = new Set(["nome_cliente", "cpf_cnpj", "telefone", "email", "endereco", "empresa"]);
const teamVariables = (template: Template) => template.variables.filter((v) => {
  if (v.group === "assinaturas") return false;
  const source = v.source ?? (CLIENT_KEYS.has(v.key) ? "contato" : "manual");
  return source === "manual" || source === "catalogo";
});

/* TW utility-first: cores do preset, azul só por tokens blue-*. */
const rootTw = "grid min-w-0 content-start gap-token";
const headingTw = "flex flex-wrap items-center justify-between gap-4 rounded-token-lg border border-line bg-linear-to-br from-blue-50 to-surface px-5 py-4 shadow-token-sm";
const headingActionsTw = "flex flex-none items-center gap-2.5";
const primaryTw = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm bg-blue-600 px-brand-pad text-body font-bold text-blue-50 shadow-token-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryTw = "inline-flex min-h-control items-center justify-center gap-2 rounded-token-sm border border-line bg-surface-2 px-brand-pad text-body font-bold text-ink shadow-token-sm transition-colors hover:border-line-strong hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60";
const secondaryIconTw = "inline-grid size-docs-icon place-items-center rounded-xl border border-line bg-surface-2 text-ink shadow-token-sm transition-colors hover:bg-hover";
const textButtonTw = "inline-flex min-h-8 items-center justify-center gap-2 rounded-token-sm px-1.5 text-body font-bold text-blue-600 transition-colors hover:bg-surface hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
const errorTw = "m-0 rounded-docs-alert border border-red-600 bg-red-100 px-3 py-2.5 text-docs-hint text-red-600";
const noticeTw = "m-0 rounded-docs-alert border border-emerald-600 bg-emerald-100 px-3 py-2.5 text-docs-hint text-emerald-600";
const tabsTw = "flex flex-wrap gap-1.5 print:hidden";
const tabTw = "rounded-full border border-line bg-surface px-4 py-2 text-body font-semibold text-ink-secondary transition-colors";
const tabStateTw: Record<string, string> = { on: "border-blue-600 bg-blue-600 text-blue-50", off: "border-line bg-surface text-ink-secondary" };
const tabClass = (active: boolean) => `${tabTw} ${tabStateTw[active ? "on" : "off"]}`;
const gridTw = "grid grid-cols-1 items-start gap-4 lg:grid-cols-docs-grid";
const listTw = "grid content-start gap-2.5";
const listHeadTw = "flex items-center justify-between gap-2.5 px-0.5 py-1";
const listHeadTitleTw = "font-display text-body font-extrabold tracking-wide text-ink-secondary";
const templateItemTw = "flex w-full items-center gap-3 rounded-docs-card border border-line bg-surface px-3.5 py-3 text-left text-ink transition-colors hover:border-blue-600 hover:shadow-token-sm";
const templateCopyTw = "grid min-w-0 gap-0.5";
const templateNameTw = "text-docs-name font-bold";
const templateDescTw = "block max-w-full truncate text-docs-meta text-ink-secondary";
const templateActionsTw = "ml-auto flex flex-none items-center gap-1.5";
const iconBtnTw = "inline-grid size-docs-icon place-items-center rounded-lg border border-line bg-transparent text-ink-secondary transition-colors hover:bg-hover hover:text-ink";
const iconBtnDangerTw = "inline-grid size-docs-icon place-items-center rounded-lg border border-line bg-transparent text-red-600 transition-colors hover:bg-red-100 hover:text-red-600";
const emptyTw = "rounded-docs-empty border border-dashed border-line-strong px-3.5 py-3.5 text-docs-hint text-ink-secondary";
const detailTw = "rounded-docs-card border border-dashed border-line-strong p-docs-pad text-body leading-normal text-ink-secondary";
const hintTw = "text-docs-hint leading-normal text-ink-secondary";
const generateTw = "grid grid-cols-1 items-start gap-4 lg:grid-cols-docs-generate";
const formTw = "grid gap-3 rounded-docs-card border border-line bg-surface p-4";
const formHeadTw = "flex items-center gap-3 border-b border-line pb-2";
const requiredTw = "text-red-600";
const labelTw = "grid gap-1.5 text-small font-bold text-ink-secondary";
const controlTw = "min-h-9 rounded-docs-field border border-line bg-surface-2 px-2.5 py-2 font-inherit text-ink transition-colors focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-blue-600";
const editorControlTw = `${controlTw} w-full min-w-0`;
const actionsTw = "flex justify-end gap-2.5 border-t border-line pt-3";
const previewTw = "grid content-start gap-3";
const previewActionsTw = "flex flex-wrap gap-2.5 print:hidden";
const documentTw = "m-0 max-h-docs-document overflow-auto whitespace-pre-wrap rounded-docs-card border border-line bg-surface p-docs-pad font-ui text-docs-document text-ink print:max-h-none print:border-0 print:shadow-none";
const fieldGroupTw = "mb-3 grid gap-2";
const fieldBlockTw = "m-0 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 leading-relaxed";
const fieldLabelTw = "font-bold text-slate-900";
const fieldValueTw = "font-normal text-slate-800";
const docTitleTw = "mb-3 mt-1 text-base font-extrabold text-slate-900";
const docParaTw = "mb-3 leading-relaxed";
const sendTw = "flex flex-wrap items-end gap-2.5 print:hidden";
const sendLabelTw = "grid min-w-docs-send flex-1 gap-1.5 text-small font-bold text-ink-secondary";
const historyTw = "grid gap-2";
const historyItemTw = "flex items-center gap-3 rounded-docs-empty border border-line bg-surface px-3.5 py-3";
const historyMetaTw = "block text-2xs text-ink-secondary";
const editorWindowTw = "fixed inset-0 z-docs-editor bg-surface";
const editorFrameTw = "h-docs-frame w-docs-frame min-w-0";
const editorTw = "grid h-full w-full grid-rows-docs-editor bg-surface";
const editorHeadTw = "flex items-center justify-between gap-2.5 border-b border-line bg-surface px-docs-editor-x pb-3 pt-docs-safe-top";
const editorTitleTw = "m-0";
const editorScrollTw = "grid min-h-0 min-w-0 content-start gap-4 overflow-auto overscroll-contain bg-surface px-docs-editor-x pb-7 pt-4";
const editorActionsTw = "flex justify-end gap-2.5 border-t border-line bg-surface px-docs-editor-x pb-docs-safe-bottom pt-3";
const catalogBoxTw = "grid gap-2 rounded-docs-card border border-line p-3";
const catalogLegendTw = "px-1 text-small font-bold text-ink-secondary";
const catalogItemTw = "flex flex-wrap items-center gap-2 text-body text-ink";
const catalogNameTw = "min-w-0 flex-1";
const catalogQtyTw = "w-20";
const fieldErrorTw = "text-docs-hint font-bold text-red-600";
const KINDS = [
  { id: "STUDENT_FORM", label: "Ficha do Aluno" },
  { id: "CLIENT_FORM", label: "Ficha de Clientes" },
  { id: "CONTRACT", label: "Contratos" },
  { id: "RECEIPT", label: "Recibos" },
  { id: "QUOTE", label: "Orçamentos" },
  { id: "COURSE_CATALOG", label: "Catálogo de Cursos" },
  { id: "PRODUCT_CATALOG", label: "Catálogo de Produtos" },
  { id: "WORK_ORDER", label: "Ordens de serviço" },
] as const;

const digits = (value: string) => value.replace(/\D/g, "");
const formatField = (key: string, value: string) => {
  const d = digits(value);
  if (/cpf/.test(key) && d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (key === "cep" && d.length === 8) return d.replace(/(\d{5})(\d{3})/, "$1-$2");
  if (/telefone/.test(key) && (d.length === 10 || d.length === 11)) return d.replace(/(\d{2})(\d{4,5})(\d{4})/, "($1) $2-$3");
  return value;
};
const fieldError = (key: string, value: string) => {
  if (!value.trim()) return "";
  const d = digits(value);
  if (/cpf/.test(key) && d.length !== 11) return "CPF deve ter 11 dígitos.";
  if (key === "cep" && d.length !== 8) return "CEP deve ter 8 dígitos.";
  if (/telefone/.test(key) && d.length !== 10 && d.length !== 11) return "Telefone/WhatsApp deve ter DDD + número.";
  return "";
};

const api = async <T,>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch("/api/backend/" + path, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Não foi possível concluir a operação.");
  return data as T;
};


export function DocumentsWorkspace() {
  const [kind, setKind] = useState<string>("QUOTE");
  const [view, setView] = useState<"templates" | "generate" | "history" | "form" | "signature">("templates");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [documents, setDocuments] = useState<Generated[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selected, setSelected] = useState<Template | null>(null);
  const [editing, setEditing] = useState<Template | null | "new">(null);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [contactId, setContactId] = useState("");
  const [generated, setGenerated] = useState<Generated | null>(null);
  const [preview, setPreview] = useState<DocumentPreview | null>(null);
  const [emailTo, setEmailTo] = useState("");
  const [conversationTo, setConversationTo] = useState("");
  const [formLinks, setFormLinks] = useState<FormLink[]>([]);
  const [formPreset, setFormPreset] = useState<Record<string, string>>({});
  const [formContactId, setFormContactId] = useState("");
  const [formDays, setFormDays] = useState("30");
  const [createdPath, setCreatedPath] = useState("");
  const [signatureDocId, setSignatureDocId] = useState("");
  const [signatures, setSignatures] = useState<Record<string, SignatureSummary>>({});
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [catalogSelection, setCatalogSelection] = useState<Record<string, number>>({});
  const [autofilled, setAutofilled] = useState<Record<string, string>>({});
  const [companyValues, setCompanyValues] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    api<any>("auth/organization").then((org) => {
      if (!live || !org) return;
      const contacts = [org.phone, org.mobile, org.email, org.social, org.website].filter(Boolean).join(" · ");
      const address = [org.address, org.city, org.state].filter(Boolean).join(" · ");
      setCompanyValues({
        empresa_nome: org.name || "", empresa_subtitulo: org.subtitle || "",
        empresa_contatos: contacts, empresa_endereco: address,
        empresa_telefone: org.phone || "", empresa_celular: org.mobile || "",
        empresa_email: org.email || "", empresa_social: org.social || "",
        empresa_site: org.website || "",
      });
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    try { const preset = new URLSearchParams(window.location.search).get("conversationId"); if (preset) setConversationTo(preset); } catch {}
  }, []);

  async function sendWhatsapp() {
    if (!generated) return;
    const conversationId = conversationTo.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conversationId)) { setError("Informe o ID de uma conversa válida (ou abra pelo atendimento)."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/backend/documents/${generated.id}/send-whatsapp`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversationId }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data?.message === "string" ? data.message : "Não foi possível enviar.");
      setNotice("Documento enviado pelo WhatsApp e registrado na conversa.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao enviar."); } finally { setBusy(false); }
  }

  const load = useCallback(async () => {
    setError("");
    const [list, recent, contactList, signatureList, catalogList] = await Promise.allSettled([
      api<{ templates: Template[] }>("documents/templates"),
      api<{ documents: Generated[] }>("documents/recent"),
      api<Contact[]>("contacts"),
      api<{ signatures: Record<string, SignatureSummary> }>("documents/generated/signature-summary"),
      api<{ items: CatalogItem[] }>("catalog?limit=200"),
    ]);
    if (list.status === "fulfilled") setTemplates(list.value.templates);
    if (recent.status === "fulfilled") setDocuments(recent.value.documents);
    if (contactList.status === "fulfilled") setContacts(contactList.value);
    if (signatureList.status === "fulfilled") setSignatures(signatureList.value.signatures);
    if (catalogList.status === "fulfilled") setCatalogItems(catalogList.value.items);
    const failures: string[] = [];
    if (list.status === "rejected") failures.push("modelos");
    if (recent.status === "rejected") failures.push("documentos recentes");
    if (contactList.status === "rejected") failures.push("contatos");
    setLoadErrors(failures);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = templates.filter((t) => t.kind === kind);
  const recent = documents.filter((d) => d.kind === kind);

  async function seed() {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ created: Array<{ kind: string; name: string; skipped: boolean }> }>("documents/templates/seed", { method: "POST" });
      setNotice(result.created.some((item) => !item.skipped) ? "Modelos iniciais criados. Selecione um para gerar o primeiro documento." : "Os modelos iniciais já existiam.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao criar os modelos."); } finally { setBusy(false); }
  }

  async function removeTemplate(template: Template) {
    if (!window.confirm(`Excluir o modelo "${template.name}"?`)) return;
    setBusy(true); setError("");
    try {
      await api(`documents/templates/${template.id}`, { method: "DELETE" });
      setNotice("Modelo excluído.");
      setSelected(null);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao excluir."); } finally { setBusy(false); }
  }

  function startGenerate(template: Template) {
    setSelected(template);
    setValues(Object.fromEntries(template.variables.map((v) => [v.key, ""])));
    setContactId("");
    setCatalogSelection({});
    setAutofilled({});
    setGenerated(null);
    setPreview(null);
    setView("generate");
  }

  async function loadFormLinks(templateId: string) {
    try {
      const result = await api<{ links: FormLink[] }>(`documents/templates/${templateId}/form-links`);
      setFormLinks(result.links);
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao carregar os links."); }
  }

  function startForm(template: Template) {
    setSelected(template);
    setFormPreset(Object.fromEntries(teamVariables(template).map((v) => [v.key, ""])));
    setFormContactId("");
    setCreatedPath("");
    setFormLinks([]);
    setError(""); setNotice("");
    setView("form");
    void loadFormLinks(template.id);
  }

  async function createFormLink() {
    if (!selected) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ path: string; warning?: string }>(`documents/templates/${selected.id}/form-links`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ contactId: formContactId || undefined, presetValues: formPreset, expiresInDays: Number(formDays) }),
      });
      setCreatedPath(result.path);
      setNotice(result.warning ?? "Link criado. Copie e envie ao cliente — ele só aparece agora.");
      await loadFormLinks(selected.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao criar o link."); } finally { setBusy(false); }
  }

  async function copyFormLink() {
    const url = window.location.origin + createdPath;
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Link copiado: " + url);
    } catch { setNotice("Copie o link manualmente: " + url); }
  }

  async function revokeFormLink(link: FormLink) {
    if (!selected || !window.confirm("Cancelar este link? O cliente não conseguirá mais enviar por ele.")) return;
    setBusy(true); setError("");
    try {
      await api(`documents/form-links/${link.id}/revoke`, { method: "POST" });
      setNotice("Link cancelado.");
      await loadFormLinks(selected.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao cancelar o link."); } finally { setBusy(false); }
  }

  async function showPreview() {
    if (!selected) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ preview: DocumentPreview }>("documents/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ templateId: selected.id, values, contactId: contactId || undefined, catalogItems: Object.entries(catalogSelection).filter(([, q]) => q > 0).map(([id, quantity]) => ({ id, quantity })) }),
      });
      setPreview(result.preview);
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao montar a prévia."); } finally { setBusy(false); }
  }

  async function generate() {
    if (!selected) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ document: Generated }>("documents/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ templateId: selected.id, values, contactId: contactId || undefined, catalogItems: Object.entries(catalogSelection).filter(([, q]) => q > 0).map(([id, quantity]) => ({ id, quantity })) }),
      });
      setGenerated(result.document);
      setNotice("Documento gerado. Baixe o PDF ou envie por e-mail.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao gerar."); } finally { setBusy(false); }
  }

  async function sendEmail() {
    if (!generated) return;
    const to = emailTo.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { setError("Informe um e-mail válido."); return; }
    setBusy(true); setError("");
    try {
      const result = await api<{ sent: boolean; reason?: string }>(`documents/${generated.id}/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: to }),
      });
      setNotice(result.sent ? `E-mail enviado para ${to}.` : `Não foi possível enviar: ${result.reason ?? "verifique o e-mail."}`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao enviar."); } finally { setBusy(false); }
  }

  function startSignature(documentId: string) {
    setSignatureDocId(documentId);
    setError(""); setNotice("");
    setView("signature");
  }
  const signatureLabel = (documentId?: string | null) =>
    documentId && signatures[documentId] ? SIGNATURE_LABELS[signatures[documentId].status] ?? signatures[documentId].status : null;

  const kindLabel = KINDS.find((k) => k.id === kind)?.label ?? "Documentos";

  return (
    <section className={rootTw}>
      <header className={headingTw}>
        <div>
          <h1>Documentos</h1>
          <p>Orçamentos, contratos e ordens de serviço gerados a partir dos dados do cliente e enviados em um clique.</p>
        </div>
        <div className={headingActionsTw}>
          <button type="button" className={secondaryIconTw} onClick={() => void load()} aria-label="Atualizar"><RefreshCw size={16} /></button>
          <button type="button" className={primaryTw} onClick={() => setEditing("new")}><Plus size={16} /> Novo modelo</button>
        </div>
      </header>
      {error ? <p role="alert" className={errorTw}>{error}</p> : null}
      {notice ? <p role="status" className={noticeTw}>{notice}</p> : null}
      {loadErrors.length > 0 && <div className={errorTw} role="alert">
        Não foi possível carregar {loadErrors.join(", ")}. <button type="button" className={textButtonTw} onClick={() => void load()}>Tentar novamente</button>
      </div>}

      <div className={tabsTw} role="tablist" aria-label="Tipo de documento">
        {KINDS.map((item) => (
          <button key={item.id} role="tab" aria-selected={kind === item.id} className={tabClass(kind === item.id)} onClick={() => { setKind(item.id); setView("templates"); setGenerated(null); }}>
            {item.label}
          </button>
        ))}
        <button role="tab" aria-selected={view === "history"} className={tabClass(view === "history")} onClick={() => setView("history")}>Gerados recentemente</button>
      </div>

      {view === "templates" ? (
        <div className={gridTw}>
          <div className={listTw}>
            <div className={listHeadTw}>
              <strong className={listHeadTitleTw}>Modelos de {kindLabel.toLowerCase()}</strong>
              <button type="button" className={primaryTw} disabled={busy} onClick={() => void seed()}><Sparkles size={16} /> Criar modelos iniciais</button>
            </div>
            {filtered.map((template) => (
              <div key={template.id} role="button" tabIndex={0} className={templateItemTw} onClick={() => startGenerate(template)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); startGenerate(template); } }}>
                <FileText size={18} aria-hidden="true" />
                <span className={templateCopyTw}><strong className={templateNameTw}>{template.name}</strong><small className={templateDescTw}>{template.description || "Modelo personalizado"}</small></span>
                <span className={templateActionsTw}>
                  <button type="button" className={iconBtnTw} aria-label="Formulário do cliente" title="Formulário do cliente" onClick={(e) => { e.stopPropagation(); startForm(template); }}><Link2 size={15} /></button>
                  <button type="button" className={iconBtnTw} aria-label="Editar modelo" onClick={(e) => { e.stopPropagation(); setEditing(template); }}><Pencil size={15} /></button>
                  <button type="button" className={iconBtnDangerTw} aria-label="Excluir modelo" onClick={(e) => { e.stopPropagation(); void removeTemplate(template); }}><Trash2 size={15} /></button>
                </span>
              </div>
            ))}
            {!filtered.length ? <p className={emptyTw}>Nenhum modelo ainda. Use “Criar modelos iniciais” para partir de orçamentos, contratos e OS prontos.</p> : null}
          </div>
          <div className={detailTw}>
            <p className={hintTw}>Selecione um modelo para gerar o documento com os dados do cliente (nome, telefone, e-mail, CPF/CNPJ, endereço e documento do cadastro).</p>
          </div>
        </div>
      ) : null}

      {view === "generate" && selected ? (
        <div className={generateTw}>
          <div className={formTw}>
            <header className={formHeadTw}><FileText size={18} aria-hidden="true" /><div className={templateCopyTw}><strong className={templateNameTw}>{selected.name}</strong><small className={templateDescTw}>{selected.description}</small></div></header>
            <label className={labelTw}>Lead/pessoa/aluno (opcional)<select className={controlTw} value={contactId} onChange={(e) => {
              const contact = contacts.find((c) => c.id === e.target.value);
              setContactId(e.target.value); setPreview(null);
              if (contact) {
                const known: Record<string, string> = { nome_cliente: contact.name, telefone: contact.phone ?? "", email: contact.email ?? "" };
                const filled: Record<string, string> = {};
                setValues((current) => {
                  const next = { ...current };
                  for (const [key, value] of Object.entries(known)) if (value && key in next) { next[key] = formatField(key, value); filled[key] = "do cadastro"; }
                  return next;
                });
                setAutofilled(filled);
                if (contact.email) setEmailTo(contact.email);
              } else setAutofilled({});
            }}><option value="">Sem contato (preencher manualmente)</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? " · " + c.phone : ""}</option>)}</select>
            <small className={hintTw}>Ao escolher, os dados existentes preenchem os campos — confira e corrija sem duplicar a pessoa.</small></label>
            {catalogItems.length && selected.variables.some((variable) => variable.source === "catalogo") ? (
              <fieldset className={catalogBoxTw}>
                <legend className={catalogLegendTw}>Itens do catálogo (preço real)</legend>
                {catalogItems.map((item) => (
                  <label key={item.id} className={catalogItemTw}>
                    <input type="checkbox" checked={(catalogSelection[item.id] ?? 0) > 0}
                      onChange={(e) => { setCatalogSelection((current) => ({ ...current, [item.id]: e.target.checked ? 1 : 0 })); setPreview(null); }} />
                    <span className={catalogNameTw}>{item.name} · {(item.priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: item.currency || "BRL" })}/{item.unit}</span>
                    {(catalogSelection[item.id] ?? 0) > 0 ? (
                      <input type="number" min={1} max={1000} aria-label={`Quantidade de ${item.name}`} className={`${controlTw} ${catalogQtyTw}`}
                        value={catalogSelection[item.id]} onChange={(e) => { setCatalogSelection((current) => ({ ...current, [item.id]: Math.max(1, Number(e.target.value) || 1) })); setPreview(null); }} />
                    ) : null}
                  </label>
                ))}
                <small className={hintTw}>Os itens escolhidos preenchem escopo e valor na prévia e no PDF.</small>
              </fieldset>
            ) : null}
            {selected.variables.map((variable) => (
              <label key={variable.key} className={labelTw}>{variable.label}{variable.required ? <b className={requiredTw}> *</b> : null}
                {variable.type === "longtext"
                  ? <textarea className={controlTw} rows={3} maxLength={4000} value={values[variable.key] ?? ""} onChange={(e) => { setValues((v) => ({ ...v, [variable.key]: e.target.value })); setPreview(null); }} />
                  : <input className={controlTw} type={variable.type === "date" ? "date" : "text"} maxLength={4000} value={values[variable.key] ?? ""} onChange={(e) => { setValues((v) => ({ ...v, [variable.key]: e.target.value })); setPreview(null); }} onBlur={(e) => setValues((v) => ({ ...v, [variable.key]: formatField(variable.key, e.target.value) }))} placeholder={variable.type === "money" ? "Ex.: R$ 1.500,00" : ""} />}
                {autofilled[variable.key] ? <small className={hintTw}>Preenchido {autofilled[variable.key]} — pode corrigir.</small> : null}
                {fieldError(variable.key, values[variable.key] ?? "") ? <small role="alert" className={fieldErrorTw}>{fieldError(variable.key, values[variable.key] ?? "")}</small> : null}
              </label>
            ))}
            <div className={actionsTw}>
              <button type="button" className={secondaryTw} onClick={() => setView("templates")}>Voltar</button>
              <button type="button" className={preview ? secondaryTw : primaryTw} disabled={busy} onClick={() => void showPreview()}>{busy ? "Montando…" : "Ver prévia completa"}</button>
              <button type="button" className={primaryTw} disabled={busy || !preview} title={preview ? "" : "Veja a prévia completa antes de gerar"} onClick={() => void generate()}>{busy ? "Gerando…" : "Gerar documento"}</button>
            </div>
          </div>
          <div className={previewTw}>
            {generated ? (
              <>
                <div className={previewActionsTw}>
                  <a className={primaryTw} href={`/api/backend/documents/${generated.id}/pdf`} download>Baixar PDF</a>
                  <button type="button" className={secondaryTw} onClick={() => startSignature(generated.id)}><PenLine size={15} /> Preparar assinatura</button>
                  <button type="button" className={secondaryTw} onClick={() => window.print()}><Printer size={15} /> Imprimir</button>
                </div>
                <DocumentContent content={generated.content || ""} companyValues={companyValues} logoDataUrl={selected?.header?.logoDataUrl || ""} />
                <div className={sendTw}>
                  <label className={sendLabelTw}>Enviar por e-mail<input className={controlTw} type="email" value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="e-mail do cliente" /></label>
                  <button type="button" className={secondaryTw} disabled={busy} onClick={() => void sendEmail()}><Mail size={15} /> Enviar</button>
                </div>
                <div className={sendTw}>
                  <label className={sendLabelTw}>Enviar pelo WhatsApp<input className={controlTw} value={conversationTo} onChange={(e) => setConversationTo(e.target.value)} placeholder="ID da conversa (ou abra com ?conversationId=...)" /></label>
                  <button type="button" className={secondaryTw} disabled={busy} onClick={() => void sendWhatsapp()}><Mail size={15} /> Enviar</button>
                </div>
              </>
            ) : preview ? (
              <>
                {preview.missing.length ? <p role="alert" className={errorTw}>Faltando preencher: {preview.missing.map((item) => item.label + (item.required ? " (obrigatório)" : "")).join(", ")}. Campo opcional vazio não aparece no documento.</p> : null}
                <DocumentContent content={preview.content} companyValues={companyValues} logoDataUrl={selected?.header?.logoDataUrl || ""} />
                <div className={detailTw}>
                  <strong>De onde veio cada dado</strong>
                  <ul>
                    {preview.sources.map((item) => <li key={item.key}>{item.label}: {item.filled ? item.value : "não preenchido"} <small>({item.source === "empresa" ? "automático da empresa" : item.source === "contato" ? "automático do contato" : item.source === "catalogo" ? "automático do catálogo" : item.source === "sistema" ? "gerado pelo sistema" : "preenchido manualmente"})</small></li>)}
                  </ul>
                  <p className={hintTw}>Confira a prévia e clique em “Gerar documento” para gravar.</p>
                </div>
              </>
            ) : <p className={hintTw}>Preencha os campos e clique em “Ver prévia completa” para conferir o documento inteiro — inclusive dados automáticos da empresa e do contato — antes de gerar.</p>}
          </div>
        </div>
      ) : null}

      {view === "form" && selected ? (
        <div className={generateTw}>
          <div className={formTw}>
            <header className={formHeadTw}><Link2 size={18} aria-hidden="true" /><div className={templateCopyTw}><strong className={templateNameTw}>Formulário do cliente</strong><small className={templateDescTw}>{selected.name}</small></div></header>
            <div className={detailTw}>
              <strong>Como fazer</strong>
              <ol>
                <li>Confira o modelo e defina abaixo o que é da equipe (valor, objeto, prazo).</li>
                <li>Clique em “Gerar link do cliente” e copie o link — ele só aparece uma vez.</li>
                <li>Envie o link ao cliente pelo WhatsApp ou e-mail.</li>
                <li>O cliente responde, confere o documento completo e envia com consentimento.</li>
                <li>Acompanhe o status aqui ao lado. Quando receber, clique em “Preparar assinatura” no documento recebido, posicione as caixas e envie o link de cada parte. Pagamento continua sendo um passo separado.</li>
              </ol>
            </div>
            <label className={labelTw}>Contato já conhecido (opcional)<select className={controlTw} value={formContactId} onChange={(e) => setFormContactId(e.target.value)}><option value="">Sem contato (o cliente se identifica no formulário)</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? " · " + c.phone : ""}</option>)}</select></label>
            {teamVariables(selected).map((variable) => (
              <label key={variable.key} className={labelTw}>{variable.label} (definido pela equipe){variable.required ? <b className={requiredTw}> *</b> : null}
                {variable.type === "longtext"
                  ? <textarea className={controlTw} rows={3} maxLength={4000} value={formPreset[variable.key] ?? ""} onChange={(e) => setFormPreset((v) => ({ ...v, [variable.key]: e.target.value }))} />
                  : <input className={controlTw} type={variable.type === "date" ? "date" : "text"} maxLength={4000} value={formPreset[variable.key] ?? ""} onChange={(e) => setFormPreset((v) => ({ ...v, [variable.key]: e.target.value }))} placeholder={variable.type === "money" ? "Ex.: R$ 1.500,00" : ""} />}
              </label>
            ))}
            <label className={labelTw}>Validade do link<select className={controlTw} value={formDays} onChange={(e) => setFormDays(e.target.value)}><option value="7">7 dias</option><option value="15">15 dias</option><option value="30">30 dias</option><option value="90">90 dias</option></select></label>
            {createdPath ? (
              <div className={detailTw}>
                <strong>Link do cliente (copie agora)</strong>
                <p className={hintTw}>{typeof window !== "undefined" ? window.location.origin + createdPath : createdPath}</p>
                <button type="button" className={secondaryTw} onClick={() => void copyFormLink()}><Copy size={15} /> Copiar link</button>
              </div>
            ) : null}
            <div className={actionsTw}>
              <button type="button" className={secondaryTw} onClick={() => setView("templates")}>Voltar</button>
              <button type="button" className={primaryTw} disabled={busy} onClick={() => void createFormLink()}>{busy ? "Gerando…" : "Gerar link do cliente"}</button>
            </div>
          </div>
          <div className={historyTw}>
            <strong className={listHeadTitleTw}>Links deste modelo</strong>
            {formLinks.length ? formLinks.map((link) => (
              <div key={link.id} className={historyItemTw}>
                <span className={templateCopyTw}>
                  <strong className={templateNameTw}>{FORM_STATE_LABELS[link.state] ?? link.state}</strong>
                  <small className={historyMetaTw}>
                    {link.contact ? link.contact.name + " · " : ""}válido até {new Date(link.expiresAt).toLocaleDateString("pt-BR")}
                    {link.submittedAt ? " · recebido em " + new Date(link.submittedAt).toLocaleDateString("pt-BR") : ""}
                  </small>
                  {link.answers && Object.keys(link.answers).length ? (
                    <small className={historyMetaTw}>Respostas: {Object.entries(link.answers).map(([key, value]) => key + ": " + value).join(" · ")}</small>
                  ) : null}
                  {link.nextStep ? <small className={historyMetaTw}>{link.nextStep}</small> : null}
                  {signatureLabel(link.generatedDocument?.id) ? <small className={historyMetaTw}>{signatureLabel(link.generatedDocument?.id)}</small> : null}
                </span>
                {link.generatedDocument ? <a className={textButtonTw} href={`/api/backend/documents/${link.generatedDocument.id}/pdf`} download>PDF</a> : null}
                {link.generatedDocument ? <button type="button" className={textButtonTw} onClick={() => startSignature(link.generatedDocument!.id)}><PenLine size={15} /> Preparar assinatura</button> : null}
                {link.state === "ACTIVE" ? (
                  <button type="button" className={iconBtnDangerTw} aria-label="Cancelar link" title="Cancelar link" disabled={busy} onClick={() => void revokeFormLink(link)}><Ban size={15} /></button>
                ) : null}
              </div>
            )) : <p className={emptyTw}>Nenhum link gerado ainda para este modelo.</p>}
          </div>
        </div>
      ) : null}

      {view === "history" ? (
        <div className={historyTw}>
          <strong className={listHeadTitleTw}>Documentos gerados recentemente</strong>
          {recent.length ? recent.map((doc) => (
            <div key={doc.id} className={historyItemTw}>
              <FileText size={16} aria-hidden="true" />
              <span className={templateCopyTw}><strong className={templateNameTw}>{doc.name}</strong><small className={historyMetaTw}>{doc.contactName ?? "Sem contato"} · {new Date(doc.createdAt).toLocaleDateString("pt-BR")}{doc.sentAt ? " · enviado para " + doc.sentTo : ""}</small>{signatureLabel(doc.id) ? <small className={historyMetaTw}>{signatureLabel(doc.id)}</small> : null}</span>
              <a className={textButtonTw} href={`/api/backend/documents/${doc.id}/pdf`} download>PDF</a>
              <button type="button" className={textButtonTw} onClick={() => startSignature(doc.id)}><PenLine size={15} /> Assinatura</button>
            </div>
          )) : <p className={emptyTw}>Nenhum documento gerado ainda para este tipo.</p>}
        </div>
      ) : null}

      {view === "signature" && signatureDocId ? (
        <DocumentSignaturePanel
          documentId={signatureDocId}
          onBack={() => setView("history")}
          onChanged={() => void load()}
        />
      ) : null}

      {editing ? <TemplateEditor key={editing === "new" ? "new" : editing.id} kind={kind} template={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} /> : null}
    </section>
  );
}

/** Prévia bonita: campos em blocos arredondados, rótulo negrito, resposta normal. */
function DocumentContent({ content, companyValues = {}, logoDataUrl = "" }: { content: string; companyValues?: Record<string, string>; logoDataUrl?: string }) {
  if (isFaeterEnrollmentContent(content)) {
    return <FaeterEnrollmentPreview content={content} companyValues={companyValues} logoDataUrl={logoDataUrl} />;
  }
  return (
    <div className={documentTw}>
      {content.split(/\n{2,}/).map((paragraph, pi) => {
        const lines = paragraph.split(/\n/).map((l) => l.trim()).filter(Boolean);
        const fields = lines.map(parseFieldLine);
        if (lines.length && fields.every(Boolean)) {
          return (
            <div key={pi} className={fieldGroupTw}>
              {(fields as Array<{ label: string; value: string }>).map((field, fi) => (
                <p key={fi} className={fieldBlockTw}>
                  <strong className={fieldLabelTw}>{field.label}:</strong>{" "}
                  <span className={fieldValueTw}>{field.value}</span>
                </p>
              ))}
            </div>
          );
        }
        const flat = lines.join(" ");
        const isTitle = lines.length === 1 && flat.length <= 90 && flat === flat.toUpperCase() && /[A-ZÀ-Ý]/.test(flat);
        return isTitle
          ? <p key={pi} className={docTitleTw}>{flat}</p>
          : <p key={pi} className={docParaTw}>{flat}</p>;
      })}
    </div>
  );
}

function TemplateEditor({ kind, template, onClose, onSaved }: { kind: string; template: Template | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [variables, setVariables] = useState<Variable[]>(template?.variables ?? []);
  const [body, setBody] = useState("");
  const [header, setHeader] = useState<DocumentHeader | null>(template?.header ?? null);
  const [loadingBody, setLoadingBody] = useState(template !== null);
  const [reviewPending, setReviewPending] = useState(false);
  const [companyValues, setCompanyValues] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    api<any>("auth/organization").then((org) => {
      if (!live || !org) return;
      const contacts = [org.phone, org.mobile, org.email, org.social, org.website].filter(Boolean).join(" · ");
      const address = [org.address, org.city, org.state].filter(Boolean).join(" · ");
      setCompanyValues({
        empresa_nome: org.name || "", empresa_subtitulo: org.subtitle || "",
        empresa_contatos: contacts, empresa_endereco: address,
        empresa_cnpj: org.cnpj || "", empresa_telefone: org.phone || "",
        empresa_celular: org.mobile || "", empresa_email: org.email || "",
        empresa_social: org.social || "", empresa_site: org.website || "",
        empresa_cidade_uf: [org.city, org.state].filter(Boolean).join("/"),
        empresa_uf: org.state || "",
      });
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useModalDialog(true, dialogRef, () => { if (!busy) onClose(); });
  useEffect(() => {
    if (!template) return;
    let live = true;
    api<{ template: Template & { body?: string } }>(`documents/templates/${template.id}`)
      .then((res) => {
        if (!live) return;
        setBody(typeof res.template.body === "string" ? res.template.body : "");
        setVariables(Array.isArray(res.template.variables) ? res.template.variables : []);
        setHeader(res.template.header ?? null);
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : "Não foi possível abrir o modelo.");
      })
      .finally(() => {
        if (live) setLoadingBody(false);
      });
    return () => {
      live = false;
    };
  }, [template]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      if (reviewPending) throw new Error("Confira os campos importados e confirme a revisão antes de salvar.");
      if (!body.trim()) throw new Error("Monte o conteúdo do modelo nos blocos.");
      const cleanVars = variables
        .filter((v) => v.label.trim())
        .map(({ unknown: _unknown, ...variable }) => variable);
      await api(`documents/templates${template ? "/" + template.id : ""}`, {
        method: template ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, name: name.trim(), description: description.trim(), variables: cleanVars, body, header }),
      });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao salvar."); } finally { setBusy(false); }
  }

  return createPortal(
    <div className={editorWindowTw}>
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="docs-template-title" className={editorFrameTw}>
      <form className={editorTw} onSubmit={submit}>
        <header className={editorHeadTw}><h2 id="docs-template-title" className={editorTitleTw}>{template ? "Editar modelo" : "Novo modelo"}</h2><button type="button" className={textButtonTw} onClick={onClose} disabled={busy}>Fechar</button></header>
        <div className={editorScrollTw} role="region" aria-label="Campos do modelo" tabIndex={0}>
        {error ? <p role="alert" className={errorTw}>{error}</p> : null}
        {loadingBody && <p role="status">Carregando modelo…</p>}
        <label className={labelTw}>Nome<input className={editorControlTw} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Contrato de prestação de serviços" /></label>
        <label className={labelTw}>Descrição<textarea className={editorControlTw} rows={2} maxLength={240} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        {!loadingBody ? (
          <ContractBuilder
            key={template?.id ?? "new"}
            initialBody={body}
            initialVariables={variables}
            initialHeader={header}
            onHeaderChange={setHeader}
            onChange={(nextBody, nextVariables) => { setBody(nextBody); setVariables(nextVariables); }}
            onReviewPendingChange={setReviewPending}
            companyValues={companyValues}
          />
        ) : null}
        </div>
        <div className={actionsTw}><button type="button" className={secondaryTw} onClick={onClose} disabled={busy}>Cancelar</button><button type="submit" className={primaryTw} disabled={busy || loadingBody || reviewPending} title={reviewPending ? "Confirme a revisão da importação antes de salvar" : ""}>{busy ? "Salvando…" : "Salvar modelo"}</button></div>
      </form>
      </div>
    </div>,
    document.body,
  );
}
