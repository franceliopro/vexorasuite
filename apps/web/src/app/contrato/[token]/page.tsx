"use client";
import { use, useEffect, useMemo, useState } from "react";
import { CheckCircle2, FileText, ShieldCheck } from "lucide-react";

type Question = { key: string; label: string; type: string; required: boolean; group: string };
type FormData = {
  state: string;
  companyName: string;
  companyLine?: string | null;
  templateName: string;
  templateDescription?: string;
  message?: string;
  nextStep?: string | null;
  questions?: Question[];
  alreadyFilled?: Array<{ key: string; label: string; value: string }>;
  expiresAt?: string;
};

const GROUP_LABELS: Record<string, string> = {
  cliente: "Seus dados",
  objeto: "Sobre o serviço",
  pagamento: "Pagamento",
  datas: "Datas e prazos",
  formulario: "Perguntas do formulário",
};

const shellTw = "mx-auto grid min-h-dvh w-full max-w-3xl content-start gap-4 bg-zinc-100 px-4 py-5 sm:px-6 sm:py-10";
const cardTw = "grid gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-6";
const headerTw = "grid gap-2 rounded-2xl border border-blue-800 bg-blue-700 p-4 text-white shadow-sm sm:p-5";
const labelTw = "grid gap-1.5 text-sm font-bold text-zinc-700";
const controlTw = "min-h-11 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-blue-600";
const primaryTw = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-base font-bold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryTw = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-base font-bold text-zinc-800 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60";
const errorTw = "m-0 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700";
const hintTw = "m-0 text-sm leading-normal text-zinc-600";
const documentTw = "m-0 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-sans text-sm leading-relaxed text-zinc-900";

async function callApi(path: string, init?: RequestInit) {
  const response = await fetch("/api/backend/" + path, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.message === "string" ? data.message : "Não foi possível concluir. Tente novamente.");
  }
  return data;
}

export default function ContratoFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const safeToken = /^[A-Za-z0-9_-]{40,64}$/.test(token) ? token : "";
  const [form, setForm] = useState<FormData | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [step, setStep] = useState<"perguntas" | "revisao" | "enviado">("perguntas");
  const [preview, setPreview] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [doneMessage, setDoneMessage] = useState("");
  const [nextStep, setNextStep] = useState("");

  useEffect(() => {
    if (!safeToken) {
      setError("Este link é inválido. Confira o endereço ou peça um novo link.");
      setBusy(false);
      return;
    }
    let live = true;
    callApi(`documents/public/form/${safeToken}`)
      .then((data) => {
        if (!live) return;
        setForm(data as FormData);
        if (data.state === "SUBMITTED") {
          setStep("enviado");
          setDoneMessage(data.message || "Recebido!");
          setNextStep(data.nextStep || "");
        }
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : "Não foi possível abrir o formulário.");
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [safeToken]);

  const questions = useMemo(() => form?.questions ?? [], [form]);
  const required = questions.filter((q) => q.required);
  const answeredRequired = required.filter((q) => answers[q.key]?.trim()).length;
  const progress = required.length ? Math.round((answeredRequired / required.length) * 100) : 100;
  const groups = useMemo(() => {
    const map = new Map<string, Question[]>();
    for (const question of questions) {
      const list = map.get(question.group) ?? [];
      list.push(question);
      map.set(question.group, list);
    }
    return [...map.entries()];
  }, [questions]);

  async function review() {
    const missing = required.filter((q) => !answers[q.key]?.trim());
    if (missing.length) {
      setError("Preencha: " + missing.map((q) => q.label).join(", "));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await callApi(`documents/public/form/${safeToken}/preview`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      setPreview(data.preview?.content || "");
      setStep("revisao");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível montar a prévia.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!consent) {
      setError("Marque o consentimento para enviar.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const attribution: Record<string, string> = {};
      try {
        const search = new URLSearchParams(window.location.search);
        for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid"]) {
          const value = search.get(key);
          if (value) attribution[key] = value;
        }
      } catch {}
      const data = await callApi(`documents/public/form/${safeToken}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers, consent: true, attribution }),
      });
      setDoneMessage(data.message || "Recebido!");
      setNextStep(data.nextStep || "");
      setStep("enviado");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível enviar. Nada foi gravado; tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  if (busy && !form) {
    return (
      <main className={shellTw}>
        <p role="status" className={hintTw}>Abrindo o formulário…</p>
      </main>
    );
  }

  if (!form) {
    return (
      <main className={shellTw}>
        <section className={cardTw}>
          <ShieldCheck size={28} aria-hidden="true" />
          <h1>Formulário indisponível</h1>
          <p role="alert" className={errorTw}>{error || "Este link não está disponível."}</p>
        </section>
      </main>
    );
  }

  return (
    <main className={shellTw}>
      <header className={headerTw}>
        <p className="m-0 text-sm font-bold uppercase tracking-wide text-blue-100">{form.companyName}</p>
        <h1 className="m-0 text-2xl font-extrabold">{form.templateName}</h1>
        <p className="m-0 text-sm text-blue-50">
          {form.templateDescription ||
            `Preencha seus dados para a ${form.companyName} preparar o documento. Você confere tudo antes de enviar.`}
        </p>
        {form.companyLine ? <p className="m-0 text-sm text-blue-100">{form.companyLine}</p> : null}
      </header>

      {error ? <p role="alert" className={errorTw}>{error}</p> : null}

      {form.state !== "ACTIVE" && step !== "enviado" ? (
        <section className={cardTw}>
          <ShieldCheck size={28} aria-hidden="true" />
          <h2 className="m-0">{form.state === "EXPIRED" ? "Link expirado" : "Link cancelado"}</h2>
          <p className={hintTw}>{form.message}</p>
        </section>
      ) : null}

      {step === "enviado" ? (
        <section className={cardTw}>
          <CheckCircle2 size={32} aria-hidden="true" className="text-emerald-600" />
          <h2 className="m-0">Recebido!</h2>
          <p role="status" className={hintTw}>{doneMessage}</p>
          {nextStep ? <p className={hintTw}><strong>Próximo passo:</strong> {nextStep}</p> : null}
        </section>
      ) : null}

      {form.state === "ACTIVE" && step === "perguntas" ? (
        <section className={cardTw} aria-label="Perguntas do formulário">
          <div>
            <p className={hintTw} aria-live="polite">
              {required.length
                ? `Você preencheu ${answeredRequired} de ${required.length} campos obrigatórios.`
                : "Confira os dados e avance para revisar."}
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-200" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso do preenchimento">
              <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>

          {form.alreadyFilled?.length ? (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <strong className="text-sm text-zinc-800">Dados já definidos pela empresa</strong>
              <ul className="m-0 mt-1 grid gap-0.5 pl-4 text-sm text-zinc-600">
                {form.alreadyFilled.map((item) => (
                  <li key={item.key}>{item.label}: {item.value}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {groups.map(([group, items]) => (
            <fieldset key={group} className="grid gap-3 border-0 p-0">
              <legend className="mb-1 text-base font-extrabold text-zinc-900">
                {GROUP_LABELS[group] ?? "Perguntas"}
              </legend>
              {items.map((question) => (
                <label key={question.key} className={labelTw}>
                  {question.label}
                  {question.required ? <span className="text-red-600"> *</span> : <span className="font-normal text-zinc-500"> (opcional)</span>}
                  {question.type === "longtext" ? (
                    <textarea
                      className={controlTw}
                      rows={3}
                      maxLength={4000}
                      value={answers[question.key] ?? ""}
                      onChange={(e) => setAnswers((v) => ({ ...v, [question.key]: e.target.value }))}
                    />
                  ) : (
                    <input
                      className={controlTw}
                      type={question.type === "date" ? "date" : question.key === "email" ? "email" : question.key === "telefone" ? "tel" : "text"}
                      maxLength={4000}
                      value={answers[question.key] ?? ""}
                      onChange={(e) => setAnswers((v) => ({ ...v, [question.key]: e.target.value }))}
                      placeholder={question.type === "money" ? "Ex.: R$ 1.500,00" : ""}
                    />
                  )}
                </label>
              ))}
            </fieldset>
          ))}

          <button type="button" className={primaryTw} disabled={busy} onClick={() => void review()}>
            <FileText size={17} aria-hidden="true" /> Revisar e ver o documento completo
          </button>
        </section>
      ) : null}

      {form.state === "ACTIVE" && step === "revisao" ? (
        <section className={cardTw} aria-label="Revisão das respostas">
          <h2 className="m-0">Confira antes de enviar</h2>
          <div>
            <strong className="text-sm text-zinc-800">Suas respostas</strong>
            <ul className="m-0 mt-1 grid gap-0.5 pl-4 text-sm text-zinc-700">
              {questions.map((question) => (
                <li key={question.key}>
                  {question.label}: {answers[question.key]?.trim() || "não preenchido"}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <strong className="text-sm text-zinc-800">Documento completo</strong>
            <pre className={documentTw}>{preview}</pre>
          </div>
          <label className="flex items-start gap-2 text-sm font-semibold text-zinc-800">
            <input
              type="checkbox"
              className="mt-1 size-4"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            Confirmo que as informações estão corretas e autorizo a {form.companyName} a usar estes
            dados para preparar o documento e entrar em contato comigo.
          </label>
          <p className={hintTw}>
            Enviar não é assinar nem pagar: depois do envio, a empresa manda o próximo passo.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryTw} disabled={busy} onClick={() => setStep("perguntas")}>
              Voltar e corrigir
            </button>
            <button type="button" className={primaryTw} disabled={busy || !consent} onClick={() => void submit()}>
              {busy ? "Enviando…" : "Enviar respostas"}
            </button>
          </div>
        </section>
      ) : null}
    </main>
  );
}
