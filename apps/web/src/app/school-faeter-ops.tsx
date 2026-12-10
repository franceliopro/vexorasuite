"use client";

import { useCallback, useEffect, useState } from "react";
import { Award, Download, RefreshCw, Send, UserCheck, UserX, UsersRound } from "lucide-react";
import { schoolTw } from "./school-ui";

/**
 * Operação Faeter em página própria (fora da home): audiência de cursos teológicos (remarketing de
 * prospectos e winback de desistentes, dos endpoints contacts/audiences),
 * aprovação EJA por WhatsApp e certificado em lote calibrado em mm.
 * Nenhum envio é dado como feito sem confirmação do servidor.
 */

type AudienceContact = {
  id: string; name: string; email?: string | null; phone?: string | null;
  participations?: Array<{ courseName: string; edition?: string; completedAt?: string }>;
};
type Candidate = { kind: "enrollment" | "contact"; id: string; name: string; courseName: string; cohort: string };
type Person = { id: string; kind: string; name: string; active: boolean };
type Course = { id: string; name: string; kind?: string };
type ClassRow = { id: string; courseId: string; name: string; modality?: string | null; active: boolean };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/backend/${path}`, {
    cache: "no-store",
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
  });
  const body = await response.json().catch(() => ({})) as T & { message?: string };
  if (!response.ok) throw new Error(body?.message || "Não foi possível concluir esta operação.");
  return body;
}

function downloadPdf(filename: string, contentBase64: string) {
  const bytes = Uint8Array.from(atob(contentBase64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function FaeterOps({ people, courses, classes }: { people: Person[]; courses: Course[]; classes: ClassRow[] }) {
  const [audience, setAudience] = useState<"prospect" | "winback">("prospect");
  const [courseFilter, setCourseFilter] = useState("");
  const [contacts, setContacts] = useState<AudienceContact[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [ejaStudent, setEjaStudent] = useState("");
  const [ejaCourse, setEjaCourse] = useState("Ensino Médio");
  const [ejaCompetence, setEjaCompetence] = useState(() => new Date().toISOString().slice(0, 7));
  const [ejaForce, setEjaForce] = useState(false);

  const [certCourse, setCertCourse] = useState("");
  const [certClass, setCertClass] = useState("");
  const [certPeriod, setCertPeriod] = useState("");
  const [certWorkload, setCertWorkload] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [calibration, setCalibration] = useState({
    paper: "A4", orientation: "landscape", xMm: 25, yMm: 70, widthMm: 247,
    fontSize: 16, align: "center", font: "times", bold: false,
  });

  const loadAudience = useCallback(async () => {
    try {
      const params = new URLSearchParams({ audience });
      if (audience === "prospect" && courseFilter.trim()) params.set("course", courseFilter.trim());
      const data = await api<{ contacts: AudienceContact[] }>(`contacts/audiences/loose-courses?${params}`);
      setContacts(data.contacts ?? []);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar a audiência.");
    }
  }, [audience, courseFilter]);

  useEffect(() => { void loadAudience(); }, [loadAudience]);

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    try {
      setNotice(await action());
      setError("");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Operação não concluída.");
    } finally {
      setBusy(false);
    }
  };

  const optOut = (contact: AudienceContact) => run(async () => {
    await api(`contacts/${contact.id}/campaign-opt-out`, { method: "POST", body: JSON.stringify({ optOut: true }) });
    await loadAudience();
    return `${contact.name} saiu das campanhas (opt-out).`;
  });

  const markCompleted = (contact: AudienceContact, courseName: string, edition?: string) => run(async () => {
    await api(`contacts/${contact.id}/loose-course-participation`, {
      method: "POST",
      body: JSON.stringify({ courseName, edition, completed: true }),
    });
    await loadAudience();
    return `${contact.name} marcado(a) como concluído(a) em ${courseName} — já pode entrar no certificado em lote.`;
  });

  const sendEja = () => run(async () => {
    if (!ejaStudent) throw new Error("Selecione o aluno do EJA.");
    const result = await api<{ sent: boolean; alreadySent?: boolean; error?: string; filename?: string; contentBase64?: string }>(
      "school/faeter-ops/eja-approval",
      { method: "POST", body: JSON.stringify({ studentId: ejaStudent, course: ejaCourse, competence: ejaCompetence, force: ejaForce }) },
    );
    if (result.sent && result.alreadySent) return "Aprovação EJA já tinha sido enviada para este aluno/curso/competência — nada foi reenviado.";
    if (result.sent) return `Aprovação EJA (${ejaCourse}) enviada por WhatsApp.`;
    if (result.filename && result.contentBase64) downloadPdf(result.filename, result.contentBase64);
    return `Não enviado: ${result.error ?? "falha no WhatsApp."} O PDF gerado foi baixado para envio manual.`;
  });

  const loadCandidates = () => run(async () => {
    if (!certCourse.trim()) throw new Error("Informe o curso do certificado.");
    const params = new URLSearchParams({ courseName: certCourse.trim() });
    const course = courses.find((item) => item.name === certCourse.trim());
    if (course) params.set("courseId", course.id);
    if (certClass) params.set("classId", certClass);
    const data = await api<{ candidates: Candidate[] }>(`school/faeter-ops/certificate-candidates?${params}`);
    setCandidates(data.candidates ?? []);
    setSelected(new Set((data.candidates ?? []).map((item) => `${item.kind}:${item.id}`)));
    return data.candidates?.length
      ? `${data.candidates.length} participante(s) concluído(s) encontrado(s).`
      : "Nenhum participante concluído neste curso/turma ainda.";
  });

  const certificate = (testPage: boolean) => run(async () => {
    const participants = candidates
      .filter((item) => selected.has(`${item.kind}:${item.id}`))
      .map((item) => ({ kind: item.kind, id: item.id }));
    if (!testPage && !participants.length) throw new Error("Selecione ao menos um participante concluído.");
    const result = await api<{
      generated: number; duplicates: Array<{ name: string }>; filename: string | null; contentBase64: string | null;
    }>("school/faeter-ops/certificates/batch", {
      method: "POST",
      body: JSON.stringify({
        courseName: certCourse.trim(), cohort: classes.find((item) => item.id === certClass)?.name ?? "",
        period: certPeriod, workload: certWorkload, calibration, participants, testPage,
      }),
    });
    if (result.filename && result.contentBase64) downloadPdf(result.filename, result.contentBase64);
    if (testPage) return "Página teste gerada com a calibragem atual — imprima sobre o papel pré-impresso e ajuste os mm se precisar.";
    const duplicateNote = result.duplicates.length
      ? ` ${result.duplicates.length} já tinha(m) certificado emitido e foi(ram) excluído(s): ${result.duplicates.map((item) => item.name).join(", ")}.`
      : "";
    return result.generated
      ? `PDF com ${result.generated} certificado(s) gerado (1 aluno por página, só texto variável).${duplicateNote}`
      : `Nenhum certificado novo gerado.${duplicateNote}`;
  });

  const students = people.filter((person) => person.kind === "STUDENT" && person.active);
  const cohorts = classes.filter((item) => item.active && item.modality && item.modality !== "INDIVIDUAL");
  const numField = (label: string, key: "xMm" | "yMm" | "widthMm" | "fontSize") => (
    <label className={schoolTw.label}>{label}
      <input className={schoolTw.input} type="number" min={0} step={1} value={calibration[key]}
        onChange={(event) => setCalibration({ ...calibration, [key]: Number(event.target.value) })} />
    </label>
  );

  return (
    <div className="grid gap-3">
      {notice ? <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-700">{notice}</p> : null}
      {error ? <p role="status" className="rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600">{error}</p> : null}

      <section className={schoolTw.card} aria-label="Audiência de cursos teológicos">
        <h3 className={schoolTw.sectionTitle}><UsersRound size={18} aria-hidden="true" />Cursos teológicos: remarketing e winback</h3>
        <p className={schoolTw.note}>
          Participante de curso teológico é lead sem login. Ao matricular no Bacharel sai do remarketing;
          ao desistir entra no winback; ao voltar, sai do winback. Opt-out suprime qualquer campanha.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex gap-2" role="tablist" aria-label="Audiência">
            <button type="button" className={audience === "prospect" ? schoolTw.chipActive : schoolTw.chip} onClick={() => setAudience("prospect")}>Remarketing (prospectos)</button>
            <button type="button" className={audience === "winback" ? schoolTw.chipActive : schoolTw.chip} onClick={() => setAudience("winback")}>Winback (desistentes)</button>
          </div>
          <label className={schoolTw.label}>Filtrar por curso
            <input className={schoolTw.input} value={courseFilter} placeholder="Ex.: Homilética"
              onChange={(event) => setCourseFilter(event.target.value)} />
          </label>
          <button type="button" className={schoolTw.button} disabled={busy} onClick={() => void loadAudience()}>
            <RefreshCw size={16} aria-hidden="true" /> Atualizar
          </button>
        </div>
        {contacts.length ? (
          <ul className="grid gap-2">
            {contacts.map((contact) => (
              <li key={contact.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-white px-3.5 py-3 dark:border-slate-700 dark:bg-slate-800">
                <div className="min-w-48 flex-1">
                  <strong className="text-sm font-bold text-slate-950 dark:text-white">{contact.name}</strong>
                  <p className={schoolTw.note}>
                    {[contact.phone, contact.email].filter(Boolean).join(" · ") || "Sem telefone/e-mail"}
                    {contact.participations?.length
                      ? ` · ${contact.participations.map((item) => `${item.courseName}${item.edition ? ` (${item.edition})` : ""}${item.completedAt ? " ✓ concluído" : ""}`).join(", ")}`
                      : ""}
                  </p>
                </div>
                {audience === "prospect" ? contact.participations?.filter((item) => !item.completedAt).map((item) => (
                  <button key={`${item.courseName}-${item.edition ?? ""}`} type="button" className={schoolTw.button} disabled={busy}
                    onClick={() => void markCompleted(contact, item.courseName, item.edition)}>
                    <UserCheck size={16} aria-hidden="true" /> Concluiu {item.courseName}
                  </button>
                )) : null}
                <button type="button" className={schoolTw.button} disabled={busy} onClick={() => void optOut(contact)}>
                  <UserX size={16} aria-hidden="true" /> Opt-out
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={schoolTw.note}>
            {audience === "prospect"
              ? "Nenhum prospecto de curso teológico nesta audiência."
              : "Nenhum desistente na fila de winback."}
          </p>
        )}
      </section>

      <section className={schoolTw.card} aria-label="Aprovação EJA">
        <h3 className={schoolTw.sectionTitle}><Send size={18} aria-hidden="true" />EJA: aprovação de documentos</h3>
        <p className={schoolTw.note}>
          Gera o PDF nome + curso do modelo editável “EJA — Aprovação de documentos” (Documentos) e envia
          por WhatsApp uma vez por aluno/curso/competência. Se falhar, o erro aparece aqui — nada é dado como enviado.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={schoolTw.label}>Aluno
            <select className={schoolTw.select} value={ejaStudent} onChange={(event) => setEjaStudent(event.target.value)}>
              <option value="">Selecione o aluno</option>
              {students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
            </select>
          </label>
          <label className={schoolTw.label}>Curso EJA
            <select className={schoolTw.select} value={ejaCourse} onChange={(event) => setEjaCourse(event.target.value)}>
              <option>Ensino Médio</option>
              <option>Completo</option>
            </select>
          </label>
          <label className={schoolTw.label}>Competência
            <input className={schoolTw.input} type="month" value={ejaCompetence} onChange={(event) => setEjaCompetence(event.target.value)} />
          </label>
          <label className={schoolTw.label}>Reenviar mesmo já enviado
            <input type="checkbox" checked={ejaForce} onChange={(event) => setEjaForce(event.target.checked)} />
          </label>
        </div>
        <button type="button" className={schoolTw.button} disabled={busy} onClick={() => void sendEja()}>
          <Send size={16} aria-hidden="true" /> Gerar PDF e enviar por WhatsApp
        </button>
      </section>

      <section className={schoolTw.card} aria-label="Certificado em lote">
        <h3 className={schoolTw.sectionTitle}><Award size={18} aria-hidden="true" />Certificado em lote (papel pré-impresso)</h3>
        <p className={schoolTw.note}>
          Selecione curso/turma e os participantes concluídos. O PDF traz 1 aluno por página, só o texto
          variável do modelo “Certificado”, na posição calibrada em milímetros. Quem já recebeu é excluído.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={schoolTw.label}>Curso
            <input className={schoolTw.input} list="faeter-cert-courses" value={certCourse} placeholder="Ex.: Homilética"
              onChange={(event) => setCertCourse(event.target.value)} />
            <datalist id="faeter-cert-courses">
              {courses.filter((course) => course.kind !== "SUBJECT").map((course) => <option key={course.id} value={course.name} />)}
            </datalist>
          </label>
          <label className={schoolTw.label}>Turma
            <select className={schoolTw.select} value={certClass} onChange={(event) => setCertClass(event.target.value)}>
              <option value="">Todas / curso solto</option>
              {cohorts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className={schoolTw.label}>Período
            <input className={schoolTw.input} value={certPeriod} placeholder="Ex.: março a junho de 2026" onChange={(event) => setCertPeriod(event.target.value)} />
          </label>
          <label className={schoolTw.label}>Carga horária
            <input className={schoolTw.input} value={certWorkload} placeholder="Ex.: 40 horas" onChange={(event) => setCertWorkload(event.target.value)} />
          </label>
        </div>
        <button type="button" className={schoolTw.button} disabled={busy} onClick={() => void loadCandidates()}>
          <UsersRound size={16} aria-hidden="true" /> Buscar participantes concluídos
        </button>
        {candidates.length ? (
          <ul className="grid gap-2">
            {candidates.map((candidate) => {
              const key = `${candidate.kind}:${candidate.id}`;
              return (
                <li key={key}>
                  <label className="flex items-center gap-2 text-sm font-semibold text-slate-950 dark:text-white">
                    <input type="checkbox" checked={selected.has(key)} onChange={(event) => {
                      const next = new Set(selected);
                      if (event.target.checked) next.add(key); else next.delete(key);
                      setSelected(next);
                    }} />
                    {candidate.name} · {candidate.courseName}{candidate.cohort ? ` · ${candidate.cohort}` : ""}
                  </label>
                </li>
              );
            })}
          </ul>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={schoolTw.label}>Papel
            <select className={schoolTw.select} value={calibration.paper} onChange={(event) => setCalibration({ ...calibration, paper: event.target.value })}>
              <option value="A4">A4</option><option value="A5">A5</option><option value="LETTER">Carta</option>
            </select>
          </label>
          <label className={schoolTw.label}>Orientação
            <select className={schoolTw.select} value={calibration.orientation} onChange={(event) => setCalibration({ ...calibration, orientation: event.target.value })}>
              <option value="landscape">Paisagem</option><option value="portrait">Retrato</option>
            </select>
          </label>
          {numField("Posição X (mm)", "xMm")}
          {numField("Posição Y (mm)", "yMm")}
          {numField("Largura do texto (mm)", "widthMm")}
          {numField("Tamanho da fonte", "fontSize")}
          <label className={schoolTw.label}>Fonte
            <select className={schoolTw.select} value={calibration.font} onChange={(event) => setCalibration({ ...calibration, font: event.target.value })}>
              <option value="times">Times</option><option value="helvetica">Helvetica</option><option value="courier">Courier</option>
            </select>
          </label>
          <label className={schoolTw.label}>Alinhamento
            <select className={schoolTw.select} value={calibration.align} onChange={(event) => setCalibration({ ...calibration, align: event.target.value })}>
              <option value="center">Centro</option><option value="left">Esquerda</option><option value="right">Direita</option>
            </select>
          </label>
          <label className={schoolTw.label}>Negrito
            <input type="checkbox" checked={calibration.bold} onChange={(event) => setCalibration({ ...calibration, bold: event.target.checked })} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={schoolTw.button} disabled={busy} onClick={() => void certificate(true)}>
            <Download size={16} aria-hidden="true" /> Página teste de calibragem
          </button>
          <button type="button" className={schoolTw.button} disabled={busy} onClick={() => void certificate(false)}>
            <Award size={16} aria-hidden="true" /> Gerar certificados selecionados
          </button>
        </div>
      </section>
    </div>
  );
}
