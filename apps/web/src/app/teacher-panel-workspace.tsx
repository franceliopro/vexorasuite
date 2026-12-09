"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Presentation, FileText, ClipboardList } from "lucide-react";

async function api(path: string, body?: unknown) {
  const r = await fetch("/api/backend/" + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.message === "string" ? d.message : "Não foi possível concluir.");
  return d;
}

/** Painel do professor: aulas/apostila/apresentação sincronizada e prova da matéria. */
export function TeacherPanelWorkspace() {
  const [title, setTitle] = useState(""), [materialUrl, setMaterialUrl] = useState(""), [slideCount, setSlideCount] = useState(20);
  const [session, setSession] = useState<any>(null), [state, setState] = useState<any>(null), [error, setError] = useState("");
  const [examTitle, setExamTitle] = useState(""), [subject, setSubject] = useState(""), [exam, setExam] = useState<any>(null), [results, setResults] = useState<any>(null);

  useEffect(() => {
    if (!session?.id) return;
    const tick = () => api(`school-teacher/presentation-sessions/${session.id}`).then(setState).catch(() => {});
    tick(); const t = setInterval(tick, 1500); return () => clearInterval(t);
  }, [session?.id]);
  useEffect(() => {
    if (!exam?.id) return;
    const tick = () => api(`school-teacher/exams/${exam.id}/results`).then(setResults).catch(() => {});
    tick(); const t = setInterval(tick, 3000); return () => clearInterval(t);
  }, [exam?.id]);

  const control = async (action: string) => { try { setState(await api(`school-teacher/presentation-public/${session.id}/control`, { code: session.code, action })); } catch (e) { setError(e instanceof Error ? e.message : "Falha."); } };

  return (
    <section className="grid gap-4">
      <header><h1 className="text-xl font-bold">Painel do professor</h1><p className="text-sm text-slate-600">Apostila HTML, slides com controle pelo celular e prova liberada para a turma.</p></header>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      <article className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 font-bold"><Presentation size={18} /> Apresentação</h2>
        <label>Título da aula<input className="w-full rounded border p-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Escatologia - Aula 2" /></label>
        <label>Link da apostila/slides HTML<input className="w-full rounded border p-2" value={materialUrl} onChange={(e) => setMaterialUrl(e.target.value)} placeholder="https://…" /></label>
        <label>Número de slides<input type="number" min={1} max={500} className="w-full rounded border p-2" value={slideCount} onChange={(e) => setSlideCount(Number(e.target.value))} /></label>
        <button className="rounded-lg bg-blue-600 px-4 py-2 font-bold text-white" onClick={async () => { try { setSession(await api("school-teacher/presentation-sessions", { title, materialUrl, slideCount })); } catch (e) { setError(e instanceof Error ? e.message : "Falha."); } }}>Iniciar apresentação</button>
        {session && <div className="grid gap-2">
          <p>Código do controle mobile: <strong className="text-2xl tracking-widest">{session.code}</strong></p>
          <p className="break-all text-sm">Abra no celular: {typeof window !== "undefined" ? window.location.origin : ""}{session.controlPath} e informe o código.</p>
          <p>Slide atual: <strong>{state?.currentSlide ?? 1}</strong> de {session.slideCount} · próximo: {state?.nextSlide ?? 2}</p>
          {state?.note && <p>Notas: {state.note}</p>}
          {materialUrl && <a className="text-blue-700 underline" href={materialUrl} target="_blank" rel="noreferrer">Abrir apostila/slides no projetor</a>}
          <div className="flex gap-2">
            <button className="rounded-lg border px-4 py-3 font-bold" onClick={() => void control("prev")} aria-label="Slide anterior"><ChevronLeft /></button>
            <button className="rounded-lg bg-blue-600 px-4 py-3 font-bold text-white" onClick={() => void control("next")} aria-label="Próximo slide"><ChevronRight /></button>
          </div>
        </div>}
      </article>
      <article className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 font-bold"><ClipboardList size={18} /> Prova da matéria</h2>
        <label>Matéria<input className="w-full rounded border p-2" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
        <label>Título da prova<input className="w-full rounded border p-2" value={examTitle} onChange={(e) => setExamTitle(e.target.value)} /></label>
        <p className="text-sm text-slate-600">Cadastre as questões no formato da matéria; ao liberar, chega para todos os alunos autorizados da turma/modalidade. Respostas e notas aparecem aqui em tempo real.</p>
        <button className="rounded-lg bg-blue-600 px-4 py-2 font-bold text-white" onClick={async () => { try { setExam(await api("school-teacher/exams", { subjectTitle: subject, title: examTitle, questions: [{ id: "q1", prompt: "Questão 1", options: ["Alternativa A", "Alternativa B"], correctIndex: 0 }] })); } catch (e) { setError(e instanceof Error ? e.message : "Falha."); } }}>Criar prova (rascunho)</button>
        {exam && <div className="grid gap-2">
          <p>Status: <strong>{results?.status || exam.status}</strong> · entregas: {results?.totalSubmitted ?? 0} · média: {results?.average ?? 0}</p>
          <div className="flex gap-2">
            <button className="rounded-lg bg-emerald-600 px-4 py-2 font-bold text-white" onClick={async () => setExam(await api(`school-teacher/exams/${exam.id}/release`, {}))}>Liberar para a turma</button>
            <button className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white" onClick={async () => setExam(await api(`school-teacher/exams/${exam.id}/close`, {}))}>Encerrar prova</button>
          </div>
          <ul>{(results?.attempts || []).map((a: any) => <li key={a.id} className="flex items-center gap-2 text-sm"><FileText size={14} /> Aluno {a.studentId} — nota {a.score ?? "—"}</li>)}</ul>
        </div>}
      </article>
    </section>
  );
}
