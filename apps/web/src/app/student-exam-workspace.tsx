"use client";
import { useCallback, useEffect, useState } from "react";
import { ClipboardList } from "lucide-react";
import { SchoolLibraryWorkspace } from "./school-library-workspace";

async function api(path: string, body?: unknown) {
  const r = await fetch("/api/backend/" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.message === "string" ? d.message : "Não foi possível concluir.");
  return d;
}

/** Tela do aluno: provas liberadas da sua turma, sem gabarito antes do encerramento. */
export function StudentExamWorkspace() {
  const [data, setData] = useState<any>(null), [exam, setExam] = useState<any>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await api("school-teacher/exams-available")); }
    catch (e) { setError(e instanceof Error ? e.message : "Falha ao carregar provas."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const open = async (id: string) => {
    setError(""); setNotice("");
    try {
      const loaded = await api(`school-teacher/exams/${id}`);
      setExam(loaded);
      setAnswers(loaded.attempt?.answers || {});
    } catch (e) { setError(e instanceof Error ? e.message : "Falha."); }
  };
  const submit = async () => {
    if (!exam) return;
    setBusy(true); setError("");
    try {
      const result = await api(`school-teacher/exams/${exam.id}/submit`, { answers });
      const pdf = result.pdfDelivery?.sent
        ? "PDF colorido enviado para o seu WhatsApp."
        : `PDF por WhatsApp não enviado (${result.pdfDelivery?.error || "falha registrada"}); a secretaria pode reenviar.`;
      setNotice(`Prova entregue. Nota ${result.score} (${result.correct} de ${result.total}). ${pdf}`);
      await load();
      await open(exam.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Falha."); }
    finally { setBusy(false); }
  };

  return (
    <section className="grid gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-bold"><ClipboardList size={20} /> Prova da matéria</h1>
        <p className="text-sm text-slate-600">{data?.student ? `Aluno: ${data.student.name}. ` : ""}Responda a prova liberada pelo professor; o gabarito aparece só depois do encerramento.</p>
      </header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 font-semibold text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-blue-50 p-3 font-semibold text-blue-800">{notice}</p>}
      {!data && !error && <p role="status">Carregando provas…</p>}
      {data && data.exams.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-4">Nenhuma prova liberada para a sua turma no momento.</p>}
      {data?.exams?.length > 0 && <div className="flex flex-wrap gap-2">
        {data.exams.map((item: any) => (
          <button key={item.id} className={`rounded-full border px-3 py-1 text-sm font-semibold ${exam?.id === item.id ? "border-blue-600 bg-blue-50 text-blue-800" : ""}`} onClick={() => void open(item.id)}>
            {item.subjectTitle} · {item.title} ({item.status === "RELEASED" ? "liberada" : "encerrada"}{item.score !== null && item.score !== undefined ? ` · nota ${item.score}` : ""})
          </button>
        ))}
      </div>}
      {exam && <article className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold">{exam.subjectTitle} — {exam.title}</h2>
        {exam.attempt?.submittedAt && <p className="text-sm">Entregue · nota <strong>{exam.attempt.score}</strong> · PDF WhatsApp: {exam.attempt.pdfDeliveryStatus === "SENT" ? "enviado" : exam.attempt.pdfDeliveryStatus === "FAILED" ? "falhou (secretaria pode reenviar)" : "pendente"}</p>}
        {exam.questions.map((question: any, qi: number) => (
          <fieldset key={question.id} className="grid gap-2 rounded-lg border border-slate-200 p-3" disabled={exam.status !== "RELEASED"}>
            <legend className="px-1 text-sm font-bold">Questão {qi + 1}</legend>
            <p>{question.prompt}</p>
            {question.options.map((option: string, oi: number) => {
              const isCorrect = exam.status === "CLOSED" && question.correctIndex === oi;
              const isMineWrong = exam.status === "CLOSED" && answers[question.id] === oi && !isCorrect;
              return (
                <label key={oi} className={`flex items-center gap-2 rounded-lg border p-2 ${isCorrect ? "border-blue-600 bg-blue-50 font-semibold" : isMineWrong ? "border-red-500 bg-red-50" : "border-slate-100"}`}>
                  <input type="radio" name={`answer-${question.id}`} checked={answers[question.id] === oi} onChange={() => setAnswers({ ...answers, [question.id]: oi })} />
                  {option}{isCorrect ? " (correta)" : ""}
                </label>
              );
            })}
          </fieldset>
        ))}
        {exam.status === "RELEASED" && (
          <button className="rounded-lg bg-blue-600 px-4 py-3 font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => void submit()}>
            {exam.attempt?.submittedAt ? "Reenviar respostas" : "Entregar prova"}
          </button>
        )}
      </article>}
      <SchoolLibraryWorkspace />
    </section>
  );
}
