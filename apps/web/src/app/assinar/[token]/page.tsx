"use client";

import { use, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CheckCircle2, Eraser, FileText, PenLine, ShieldCheck, Type } from "lucide-react";

type Field = { role: string; page: number; x: number; y: number; width: number; height: number };
type SignatureData = {
  tenantName: string; title: string; body: string; fields: Field[]; documentHash: string;
  status: string; expiresAt: string | null;
  signer: { role: string; name: string; status: string; signedAt: string | null };
  signers: Array<{ role: string; name: string; status: string; signedAt: string | null; method: string | null }>;
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/backend/${path}`, {
    cache: "no-store", ...init,
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
  });
  const body = await response.json().catch(() => ({})) as T & { message?: string };
  if (!response.ok) throw new Error(body?.message || "Não foi possível concluir a assinatura.");
  return body;
}

export default function SignContractPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<SignatureData | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"TYPED" | "DRAWN">("TYPED");
  const [typedName, setTypedName] = useState("");
  const [consent, setConsent] = useState(false);
  const [hasDrawing, setHasDrawing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    void api<SignatureData>(`school-enrollments/public/signature/${encodeURIComponent(token)}`)
      .then((value) => { setData(value); setTypedName(value.signer.name); })
      .catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Link de assinatura indisponível."));
  }, [token]);

  const point = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };
  const startDraw = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    lastRef.current = point(event);
  };
  const moveDraw = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastRef.current) return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const current = point(event);
    ctx.strokeStyle = "#16243a"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(lastRef.current.x, lastRef.current.y); ctx.lineTo(current.x, current.y); ctx.stroke();
    lastRef.current = current;
    setHasDrawing(true);
  };
  const clear = () => {
    const canvas = canvasRef.current;
    if (canvas) canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawing(false);
  };
  const typedImage = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 900; canvas.height = 220;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#16243a";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let size = 92;
    ctx.font = `italic ${size}px "Segoe Script", "Brush Script MT", "Apple Chancery", cursive`;
    while (ctx.measureText(typedName.trim()).width > 840 && size > 34) {
      size -= 6;
      ctx.font = `italic ${size}px "Segoe Script", "Brush Script MT", "Apple Chancery", cursive`;
    }
    ctx.fillText(typedName.trim(), 450, 112);
    return canvas.toDataURL("image/png");
  };
  const sign = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const imageDataUrl = method === "TYPED" ? typedImage() : canvasRef.current!.toDataURL("image/png");
      const result = await api<{ status: string; message: string }>(
        `school-enrollments/public/signature/${encodeURIComponent(token)}/sign`,
        { method: "POST", body: JSON.stringify({ method, typedName, imageDataUrl, consent }) },
      );
      setNotice(result.message);
      setData((current) => current ? {
        ...current, status: result.status,
        signer: { ...current.signer, status: "SIGNED", signedAt: new Date().toISOString() },
      } : current);
    } catch (signError) {
      setError(signError instanceof Error ? signError.message : "Não foi possível assinar.");
    } finally { setBusy(false); }
  };

  const done = data?.signer.status === "SIGNED" || data?.status === "COMPLETED";
  const blocked = data?.status === "EXPIRED" || data?.status === "CANCELLED";
  return (
    <main data-testid="signature-page-scroll" className="mx-auto grid h-dvh w-full max-w-3xl content-start gap-4 overflow-y-auto overscroll-contain bg-zinc-100 px-4 py-5 sm:px-6 sm:py-10">
      <header className="grid gap-2 rounded-2xl border border-neutral-800 bg-neutral-950 p-5 text-white">
        <p className="m-0 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide"><ShieldCheck size={18} /> Assinatura Véxora</p>
        <h1 className="m-0 text-xl font-extrabold">{data?.title || "Contrato para assinatura"}</h1>
        <p className="m-0 text-sm text-neutral-300">
          {data ? `${data.tenantName} · você assina como ${data.signer.role === "CONTRACTOR" ? "contratante" : "contratado"} (${data.signer.name}).` : "Abrindo contrato…"}
        </p>
      </header>
      {error ? <p role="status" className="rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600">{error}</p> : null}
      {notice ? <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-700">{notice}</p> : null}
      {data ? (
        <>
          <section className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-5">
            <h2 className="m-0 flex items-center gap-2 text-base font-extrabold text-slate-950"><FileText size={18} /> Leia o contrato</h2>
            <div className="max-h-[50dvh] overflow-y-auto whitespace-pre-wrap rounded-xl border border-gray-100 bg-zinc-50 p-4 text-sm leading-relaxed text-slate-800">{data.body}</div>
            <p className="m-0 break-all text-xs text-slate-500">Hash do documento: {data.documentHash}</p>
            <div className="flex flex-wrap gap-2">
              {data.signers.map((signer) => (
                <span key={signer.role} className="rounded-full border border-gray-200 px-3 py-1 text-xs font-bold text-slate-700">
                  {signer.role === "CONTRACTOR" ? "Contratante" : "Contratado"}: {signer.status === "SIGNED" ? "assinado" : "aguardando"}
                </span>
              ))}
            </div>
          </section>
          {done ? (
            <section className="grid place-items-center gap-2 rounded-2xl border border-emerald-100 bg-white p-6 text-center">
              <CheckCircle2 size={34} className="text-emerald-600" />
              <p className="m-0 font-extrabold text-slate-950">Sua assinatura está registrada.</p>
              <p className="m-0 text-sm text-slate-600">{data.status === "COMPLETED" ? "As duas partes assinaram e o PDF final foi gerado." : "Falta a outra parte assinar."}</p>
            </section>
          ) : blocked ? (
            <p className="rounded-xl border border-orange-100 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-800">Este link {data.status === "EXPIRED" ? "expirou" : "foi cancelado"}. Peça um novo link à escola.</p>
          ) : (
            <section id="assinatura" className="grid scroll-mt-4 gap-4 rounded-2xl border border-gray-200 bg-white p-5">
              <h2 className="m-0 text-base font-extrabold text-slate-950">Assine</h2>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setMethod("TYPED")} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold ${method === "TYPED" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-gray-200 text-slate-700"}`}><Type size={17} /> Nome cursivo</button>
                <button type="button" onClick={() => setMethod("DRAWN")} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold ${method === "DRAWN" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-gray-200 text-slate-700"}`}><PenLine size={17} /> Desenhar</button>
              </div>
              {method === "TYPED" ? (
                <label className="grid gap-2 text-sm font-bold text-slate-800">Nome completo
                  <input value={typedName} onChange={(event) => setTypedName(event.target.value)} autoComplete="name"
                    className="min-h-12 rounded-xl border border-gray-300 px-3 text-base" />
                  <span className="grid min-h-24 place-items-center overflow-hidden rounded-xl border border-dashed border-gray-300 bg-zinc-50 px-3 text-center text-4xl text-slate-900"
                    style={{ fontFamily: '"Segoe Script", "Brush Script MT", "Apple Chancery", cursive' }}>
                    {typedName.trim() || "Seu nome"}
                  </span>
                </label>
              ) : (
                <div className="grid gap-2">
                  <canvas ref={canvasRef} width={900} height={260} data-testid="signature-canvas"
                    className="h-44 w-full touch-none rounded-xl border border-dashed border-gray-300 bg-zinc-50"
                    onPointerDown={startDraw} onPointerMove={moveDraw}
                    onPointerUp={() => { drawingRef.current = false; }} onPointerCancel={() => { drawingRef.current = false; }} />
                  <button type="button" onClick={clear} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-bold text-slate-700"><Eraser size={16} /> Limpar e refazer</button>
                </div>
              )}
              <label className="flex items-start gap-3 rounded-xl border border-gray-100 bg-zinc-50 p-3 text-sm leading-relaxed text-slate-700">
                <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 size-5" />
                <span>Li o contrato e concordo em assiná-lo eletronicamente. Entendo que a Véxora registrará meu nome, método de assinatura, data/hora, IP e dispositivo na trilha de auditoria.</span>
              </label>
              <button type="button" disabled={busy || !consent || (method === "DRAWN" && !hasDrawing) || (method === "TYPED" && typedName.trim().split(/\s+/).length < 2)}
                onClick={() => void sign()}
                className="min-h-14 rounded-xl bg-blue-600 px-4 text-base font-extrabold text-white disabled:opacity-50">
                {busy ? "Registrando assinatura…" : "Assinar contrato"}
              </button>
              <p className="m-0 text-xs leading-relaxed text-slate-500">Assinatura eletrônica simples com trilha de auditoria. Não é assinatura qualificada ICP-Brasil.</p>
            </section>
          )}
        </>
      ) : null}
    </main>
  );
}
