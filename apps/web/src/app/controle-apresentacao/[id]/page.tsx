"use client";
import { use, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Controle mobile da apresentação: poucos botões, sessão segura por código. */
export default function ControleApresentacao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [code, setCode] = useState(""), [state, setState] = useState<any>(null), [error, setError] = useState("");
  const autoTried = useRef(false);
  // Pareamento por QR: o link traz ?code= e conecta sem digitar.
  const call = async (body: unknown) => {
    const r = await fetch(`/api/backend/school-teacher/presentation-public/${id}/control`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(typeof d.message === "string" ? d.message : "Código inválido."); return; }
    setError(""); setState(d);
  };
  useEffect(() => {
    if (autoTried.current) return;
    const fromQr = new URLSearchParams(window.location.search).get("code")?.replace(/\D/g, "").slice(0, 6) || "";
    if (fromQr.length === 6) { autoTried.current = true; setCode(fromQr); void call({ code: fromQr }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-4">
      <h1 className="text-center text-xl font-bold">Controle da apresentação</h1>
      {!state ? <>
        <label>Código da sessão<input inputMode="numeric" autoComplete="one-time-code" className="w-full rounded-xl border p-4 text-center text-2xl tracking-widest" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" /></label>
        <button className="rounded-xl bg-blue-600 py-4 text-lg font-bold text-white" onClick={() => void call({ code })}>Conectar</button>
      </> : <>
        <p className="text-center">{state.title}<br />Slide <strong className="text-3xl">{state.currentSlide}</strong> de {state.slideCount} · próximo {state.nextSlide}</p>
        {state.note && <p className="rounded-lg bg-slate-100 p-3 text-sm">Notas: {state.note}</p>}
        <div className="grid grid-cols-2 gap-3">
          <button className="grid place-items-center rounded-2xl border py-8" aria-label="Slide anterior" onClick={() => void call({ code, action: "prev" })}><ChevronLeft size={40} /></button>
          <button className="grid place-items-center rounded-2xl bg-blue-600 py-8 text-white" aria-label="Próximo slide" onClick={() => void call({ code, action: "next" })}><ChevronRight size={40} /></button>
        </div>
      </>}
      {error && <p role="alert" className="text-center text-red-600">{error}</p>}
    </main>
  );
}
