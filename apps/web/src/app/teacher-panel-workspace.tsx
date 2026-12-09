"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardList, FileText, Plus, Presentation, QrCode, Send, Trash2 } from "lucide-react";
import { qrMatrix } from "../lib/qr-code";
import { SchoolLibraryWorkspace } from "./school-library-workspace";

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

type QuestionDraft = { id: string; prompt: string; options: string[]; correctIndex: number };
const newQuestion = (index: number): QuestionDraft => ({ id: `q${Date.now()}-${index}`, prompt: "", options: ["", ""], correctIndex: 0 });

function QrSvg({ text }: { text: string }) {
  const matrix = useMemo(() => {
    try { return qrMatrix(text); } catch { return null; }
  }, [text]);
  if (!matrix) return null;
  const size = matrix.length + 8;
  const path = matrix.flatMap((row, r) => row.map((dark, c) => (dark ? `M${c + 4} ${r + 4}h1v1h-1z` : ""))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-44 w-44 rounded-lg border border-slate-200 bg-white p-1" role="img" aria-label="QR Code de pareamento do controle da apresentação">
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#111827" />
    </svg>
  );
}

/** Painel do professor: apresentação com QR de pareamento e prova da matéria completa. */
export function TeacherPanelWorkspace() {
  const [title, setTitle] = useState(""), [materialUrl, setMaterialUrl] = useState(""), [slideCount, setSlideCount] = useState(20);
  const [session, setSession] = useState<any>(null), [state, setState] = useState<any>(null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [classes, setClasses] = useState<any[]>([]), [exams, setExams] = useState<any[]>([]);
  const [examId, setExamId] = useState<string | null>(null), [subject, setSubject] = useState(""), [examTitle, setExamTitle] = useState(""), [classId, setClassId] = useState("");
  const [questions, setQuestions] = useState<QuestionDraft[]>([newQuestion(1)]);
  const [examStatus, setExamStatus] = useState(""), [results, setResults] = useState<any>(null), [busy, setBusy] = useState(false);

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Falha.");
  const loadExams = useCallback(async () => {
    const [classList, examList] = await Promise.all([
      api("school-teacher/classes").catch(() => []),
      api("school-teacher/exams").catch(() => []),
    ]);
    setClasses(Array.isArray(classList) ? classList : []);
    setExams(Array.isArray(examList) ? examList : []);
  }, []);
  useEffect(() => { void loadExams(); }, [loadExams]);

  useEffect(() => {
    if (!session?.id) return;
    const tick = () => api(`school-teacher/presentation-sessions/${session.id}`).then(setState).catch(() => {});
    tick(); const t = setInterval(tick, 1500); return () => clearInterval(t);
  }, [session?.id]);
  useEffect(() => {
    if (!examId) return;
    const tick = () => api(`school-teacher/exams/${examId}/results`).then(setResults).catch(() => {});
    tick(); const t = setInterval(tick, 3000); return () => clearInterval(t);
  }, [examId]);

  const control = async (action: string) => { try { setState(await api(`school-teacher/presentation-public/${session.id}/control`, { code: session.code, action })); } catch (e) { fail(e); } };
  const pairUrl = session ? `${typeof window !== "undefined" ? window.location.origin : ""}${session.controlPath}` : "";

  const openExam = (exam: any) => {
    setExamId(exam.id); setSubject(exam.subjectTitle || ""); setExamTitle(exam.title || "");
    setClassId(exam.classId || ""); setExamStatus(exam.status || "");
    setQuestions(Array.isArray(exam.questions) && exam.questions.length ? exam.questions : [newQuestion(1)]);
    setResults(null); setError(""); setNotice("");
  };
  const newExam = () => {
    setExamId(null); setSubject(""); setExamTitle(""); setClassId(""); setExamStatus("");
    setQuestions([newQuestion(1)]); setResults(null);
  };
  const saveExam = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const payload = { subjectTitle: subject, title: examTitle, classId: classId || null, questions };
      const saved = examId
        ? await api(`school-teacher/exams/${examId}`, payload, "PATCH")
        : await api("school-teacher/exams", payload);
      openExam(saved);
      setNotice("Prova salva em rascunho. Libere quando estiver pronta para a turma.");
      await loadExams();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const examAction = async (action: "release" | "close") => {
    if (!examId) return;
    setBusy(true); setError("");
    try {
      const updated = await api(`school-teacher/exams/${examId}/${action}`, {});
      setExamStatus(updated.status);
      if (action === "close" && updated.pdfDelivery) {
        setNotice(`Prova encerrada. PDF final por WhatsApp: ${updated.pdfDelivery.sent} enviado(s), ${updated.pdfDelivery.skipped} já enviado(s), ${updated.pdfDelivery.failed} falha(s) registrada(s).`);
      } else setNotice("Prova liberada para os alunos da turma.");
      await loadExams();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const sendPdf = async (attemptId: string) => {
    if (!examId) return;
    try {
      const result = await api(`school-teacher/exams/${examId}/attempts/${attemptId}/send-pdf`, { force: true });
      setNotice(result.sent ? "PDF enviado por WhatsApp." : `Falha registrada: ${result.error || "envio não confirmado."}`);
      setResults(await api(`school-teacher/exams/${examId}/results`));
    } catch (e) { fail(e); }
  };
  const editable = !examId || examStatus === "DRAFT";

  return (
    <section className="grid gap-4">
      <header><h1 className="text-xl font-bold">Painel do professor</h1><p className="text-sm text-slate-600">Apostila HTML, slides com controle pelo celular (QR) e prova liberada para a turma.</p></header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 font-semibold text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-blue-50 p-3 font-semibold text-blue-800">{notice}</p>}

      <article className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 font-bold"><Presentation size={18} /> Apresentação</h2>
        <label>Título da aula<input className="w-full rounded border p-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Escatologia - Aula 2" /></label>
        <label>Link da apostila/slides HTML<input className="w-full rounded border p-2" value={materialUrl} onChange={(e) => setMaterialUrl(e.target.value)} placeholder="https://…" /></label>
        <label>Número de slides<input type="number" min={1} max={500} className="w-full rounded border p-2" value={slideCount} onChange={(e) => setSlideCount(Number(e.target.value))} /></label>
        <button className="rounded-lg bg-blue-600 px-4 py-2 font-bold text-white" onClick={async () => { try { setSession(await api("school-teacher/presentation-sessions", { title, materialUrl, slideCount })); } catch (e) { fail(e); } }}>Iniciar apresentação</button>
        {session && <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
          <div className="grid justify-items-center gap-1">
            <QrSvg text={pairUrl} />
            <span className="flex items-center gap-1 text-xs font-semibold text-slate-600"><QrCode size={14} /> Aponte a câmera do celular</span>
          </div>
          <div className="grid content-start gap-2">
            <p>Código do controle mobile: <strong className="text-2xl tracking-widest">{session.code}</strong></p>
            <p className="break-all text-sm">Ou abra no celular: {pairUrl}</p>
            <p>Slide atual: <strong>{state?.currentSlide ?? 1}</strong> de {session.slideCount} · próximo: {state?.nextSlide ?? 2}</p>
            {state?.note && <p>Notas: {state.note}</p>}
            {materialUrl && <a className="text-blue-700 underline" href={materialUrl} target="_blank" rel="noreferrer">Abrir apostila/slides no projetor</a>}
            <div className="flex gap-2">
              <button className="rounded-lg border px-4 py-3 font-bold" onClick={() => void control("prev")} aria-label="Slide anterior"><ChevronLeft /></button>
              <button className="rounded-lg bg-blue-600 px-4 py-3 font-bold text-white" onClick={() => void control("next")} aria-label="Próximo slide"><ChevronRight /></button>
            </div>
          </div>
        </div>}
      </article>

      <article className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 font-bold"><ClipboardList size={18} /> Prova da matéria</h2>
        {exams.length > 0 && <div className="flex flex-wrap gap-2">
          {exams.map((exam) => (
            <button key={exam.id} className={`rounded-full border px-3 py-1 text-sm font-semibold ${exam.id === examId ? "border-blue-600 bg-blue-50 text-blue-800" : ""}`} onClick={() => openExam(exam)}>
              {exam.subjectTitle} · {exam.title} ({exam.status})
            </button>
          ))}
          <button className="rounded-full border px-3 py-1 text-sm font-semibold" onClick={newExam}>Nova prova</button>
        </div>}
        <div className="grid gap-3 sm:grid-cols-3">
          <label>Matéria<input className="w-full rounded border p-2" value={subject} disabled={!editable} onChange={(e) => setSubject(e.target.value)} placeholder="Ex.: Escatologia" /></label>
          <label>Título da prova<input className="w-full rounded border p-2" value={examTitle} disabled={!editable} onChange={(e) => setExamTitle(e.target.value)} /></label>
          <label>Turma
            <select className="w-full rounded border p-2" value={classId} disabled={!editable} onChange={(e) => setClassId(e.target.value)}>
              <option value="">Todas as turmas da empresa</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.courseName ? `${c.courseName} · ` : ""}{c.name}</option>)}
            </select>
          </label>
        </div>

        <div className="grid gap-3">
          {questions.map((question, qi) => (
            <fieldset key={question.id} className="grid gap-2 rounded-lg border border-slate-200 p-3" disabled={!editable}>
              <legend className="px-1 text-sm font-bold">Questão {qi + 1}</legend>
              <label>Enunciado<textarea className="w-full rounded border p-2" rows={2} value={question.prompt} onChange={(e) => setQuestions(questions.map((q, i) => i === qi ? { ...q, prompt: e.target.value } : q))} /></label>
              {question.options.map((option, oi) => (
                <div key={oi} className="flex items-center gap-2">
                  <input type="radio" name={`correct-${question.id}`} checked={question.correctIndex === oi} onChange={() => setQuestions(questions.map((q, i) => i === qi ? { ...q, correctIndex: oi } : q))} aria-label={`Alternativa ${oi + 1} é a correta`} />
                  <input className="w-full rounded border p-2" value={option} placeholder={`Alternativa ${oi + 1}`} onChange={(e) => setQuestions(questions.map((q, i) => i === qi ? { ...q, options: q.options.map((o, j) => j === oi ? e.target.value : o) } : q))} />
                  {question.options.length > 2 && <button type="button" className="rounded border p-2" aria-label="Remover alternativa" onClick={() => setQuestions(questions.map((q, i) => i === qi ? { ...q, options: q.options.filter((_, j) => j !== oi), correctIndex: Math.min(q.correctIndex, q.options.length - 2) } : q))}><Trash2 size={16} /></button>}
                </div>
              ))}
              <p className="text-xs text-slate-500">Marque o círculo da alternativa correta (gabarito — aluno só vê após encerrar).</p>
              <div className="flex gap-2">
                {question.options.length < 8 && <button type="button" className="rounded-lg border px-3 py-1 text-sm font-semibold" onClick={() => setQuestions(questions.map((q, i) => i === qi ? { ...q, options: [...q.options, ""] } : q))}>Adicionar alternativa</button>}
                {questions.length > 1 && <button type="button" className="rounded-lg border px-3 py-1 text-sm font-semibold text-red-700" onClick={() => setQuestions(questions.filter((_, i) => i !== qi))}>Remover questão</button>}
              </div>
            </fieldset>
          ))}
          {editable && <button className="flex items-center gap-2 self-start rounded-lg border px-3 py-2 font-semibold" onClick={() => setQuestions([...questions, newQuestion(questions.length + 1)])}><Plus size={16} /> Adicionar questão</button>}
        </div>

        <div className="flex flex-wrap gap-2">
          {editable && <button className="rounded-lg bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => void saveExam()}>{examId ? "Salvar alterações" : "Criar prova (rascunho)"}</button>}
          {examId && examStatus !== "RELEASED" && <button className="rounded-lg bg-orange-600 px-4 py-2 font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => void examAction("release")}>Liberar para a turma</button>}
          {examId && examStatus === "RELEASED" && <button className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => void examAction("close")}>Encerrar prova e enviar PDF final</button>}
        </div>
        {examId && <p>Status: <strong>{results?.status || examStatus}</strong>{results?.className ? ` · turma ${results.className}` : ""} · entregas: {results?.totalSubmitted ?? 0} · média: {results?.average ?? 0}</p>}
        {results?.attempts?.length > 0 && <ul className="grid gap-2">
          {results.attempts.map((a: any) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 p-2 text-sm">
              <FileText size={14} /> <strong>{a.studentName}</strong> — nota {a.score ?? "—"}
              <span className={a.pdfDeliveryStatus === "SENT" ? "font-semibold text-blue-700" : a.pdfDeliveryStatus === "FAILED" ? "font-semibold text-red-700" : "text-slate-500"}>
                PDF WhatsApp: {a.pdfDeliveryStatus === "SENT" ? "enviado" : a.pdfDeliveryStatus === "FAILED" ? `falhou (${a.pdfDeliveryError || "sem detalhe"})` : "pendente"}
              </span>
              <button className="ml-auto flex items-center gap-1 rounded-lg border px-2 py-1 font-semibold" onClick={() => void sendPdf(a.id)}><Send size={14} /> Enviar PDF</button>
            </li>
          ))}
        </ul>}
      </article>
      <SchoolLibraryWorkspace />
    </section>
  );
}
