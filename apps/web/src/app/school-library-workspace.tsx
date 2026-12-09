"use client";
import { useCallback, useEffect, useState } from "react";
import { BookOpen, ExternalLink, Upload } from "lucide-react";

async function api(path: string, body?: unknown, method?: string) {
  const r = await fetch("/api/backend/" + path, {
    method: method || (body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.message === "string" ? d.message : "Não foi possível concluir.");
  return d;
}

const KIND_LABEL: Record<string, string> = {
  WORKBOOK: "Apostila",
  SLIDES: "Slides",
  EXAM: "Prova (material)",
  LESSON: "Aula",
};

/**
 * Biblioteca da escola: apostilas/slides/provas/aulas em HTML ou link.
 * O HTML (já sanitizado no servidor) só aparece em iframe sandbox sem
 * scripts e sem mesma origem — nunca executa no domínio do Véxora.
 * Professor/responsável (canAuthor) envia arquivo .html ou link; aluno vê
 * somente o que a matrícula ativa e, no online, o pagamento liberam.
 */
export function SchoolLibraryWorkspace() {
  const [materials, setMaterials] = useState<any[]>([]);
  const [canAuthor, setCanAuthor] = useState(false);
  const [open, setOpen] = useState<any>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("WORKBOOK");
  const [visibility, setVisibility] = useState("BOTH");
  const [externalUrl, setExternalUrl] = useState("");
  const [html, setHtml] = useState("");
  const [fileName, setFileName] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api("school-library/materials");
      setMaterials(Array.isArray(data.materials) ? data.materials : []);
      setCanAuthor(Boolean(data.canAuthor));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao carregar a biblioteca.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const openMaterial = async (id: string) => {
    setError("");
    try {
      setOpen(await api(`school-library/materials/${id}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao abrir o material.");
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setHtml(await file.text());
    if (!title) setTitle(file.name.replace(/\.html?$/i, ""));
  };

  const submit = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const created = await api("school-library/materials", {
        title,
        kind,
        visibility,
        ...(html.trim() ? { html } : { externalUrl }),
      });
      setNotice(`Material "${created.title}" publicado na biblioteca (versão ${created.version ?? 1}).`);
      setTitle(""); setHtml(""); setExternalUrl(""); setFileName("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao enviar o material.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <header>
        <h2 className="flex items-center gap-2 font-bold"><BookOpen size={18} /> Biblioteca (apostilas, slides, provas e aulas)</h2>
        <p className="text-sm text-slate-600">
          {canAuthor
            ? "Envie o HTML da apostila/slides ou um link externo. O conteúdo é sanitizado e exibido isolado, sem executar código no Véxora."
            : "Materiais liberados para a sua matrícula. No curso online, cada matéria abre com a mensalidade paga."}
        </p>
      </header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 font-semibold text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-blue-50 p-3 font-semibold text-blue-800">{notice}</p>}

      {materials.length === 0 && <p className="text-sm text-slate-600">Nenhum material disponível no momento.</p>}
      {materials.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {materials.map((m) => (
            <button
              key={m.id}
              className={`rounded-full border px-3 py-1 text-sm font-semibold ${open?.id === m.id ? "border-blue-600 bg-blue-50 text-blue-800" : ""}`}
              onClick={() => void openMaterial(m.id)}
            >
              {KIND_LABEL[m.kind] || m.kind} · {m.title}
              {m.subjectName ? ` (${m.subjectName})` : m.courseName ? ` (${m.courseName})` : ""} · v{m.currentVersion}
            </button>
          ))}
        </div>
      )}

      {open && (
        <section className="grid gap-2">
          <h3 className="font-bold">{open.title} <span className="text-sm font-normal text-slate-500">versão {open.version}</span></h3>
          {open.html ? (
            <iframe
              title={open.title}
              sandbox=""
              srcDoc={open.html}
              className="h-[70vh] w-full rounded-lg border border-slate-200 bg-white"
            />
          ) : open.externalUrl ? (
            <a className="flex items-center gap-2 font-semibold text-blue-700 underline" href={open.externalUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={16} /> Abrir material externo
            </a>
          ) : null}
        </section>
      )}

      {canAuthor && (
        <section className="grid gap-3 border-t border-slate-100 pt-3">
          <h3 className="font-bold">Enviar material</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <label>Título<input className="w-full rounded border p-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Apostila de Escatologia" /></label>
            <label>Tipo
              <select className="w-full rounded border p-2" value={kind} onChange={(e) => setKind(e.target.value)}>
                {Object.entries(KIND_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>Visibilidade
              <select className="w-full rounded border p-2" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                <option value="BOTH">Aluno e professor</option>
                <option value="STUDENT">Somente aluno</option>
                <option value="TEACHER">Somente professor</option>
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-sm font-semibold">
            Arquivo HTML (apostila/slides)
            <input type="file" accept=".html,.htm,text/html" onChange={(e) => void onFile(e.target.files?.[0])} />
            {fileName && <span className="font-normal text-slate-600">{fileName} pronto para enviar.</span>}
          </label>
          <label>Ou link externo (https)
            <input className="w-full rounded border p-2" value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} placeholder="https://…" />
          </label>
          <button
            className="flex items-center gap-2 self-start rounded-lg bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-60"
            disabled={busy || !title.trim() || (!html.trim() && !externalUrl.trim())}
            onClick={() => void submit()}
          >
            <Upload size={16} /> Publicar na biblioteca
          </button>
          <p className="text-xs text-slate-500">Para vincular a curso/matéria e publicar nova versão, use a API da biblioteca; a tela mínima publica material geral da escola.</p>
        </section>
      )}
    </article>
  );
}
