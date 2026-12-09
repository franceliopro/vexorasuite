"use client";

import { use, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CheckCircle2, Eraser, FileText, PenLine, ShieldCheck, Type } from "lucide-react";
import { FaeterEnrollmentPreview, isFaeterEnrollmentContent } from "../../faeter-enrollment-preview";
import { DocumentSheetPreview, type SheetHeaderConfig } from "../../document-sheet-preview";

type Field = { role: string; page: number; x: number; y: number; width: number; height: number };
type SignatureData = {
  tenantName: string; title: string; body: string; fields: Field[]; documentHash: string;
  header?: SheetHeaderConfig | null; companyValues?: Record<string, string>;
  status: string; expiresAt: string | null; message?: string | null; nextStep?: string;
  signer: { role: string; name: string; status: string; signedAt: string | null };
  signers: Array<{ role: string; name: string; status: string; signedAt: string | null; method: string | null }>;
};

const ROLE_LABEL: Record<string, string> = { CONTRACTOR: "contratante", CONTRACTED: "contratado" };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/backend/${path}`, {
    cache: "no-store", ...init,
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
  });
  const body = await response.json().catch(() => ({})) as T & { message?: string };
  if (!response.ok) throw new Error(body?.message || "Não foi possível concluir a assinatura.");
  return body;
}

/**
 * Assinatura dentro do documento visual: contrato completo, campo onde
 * esta parte assina destacado sobre o texto, nome cursivo ou desenho,
 * consentimento explícito e revisão antes de confirmar.
 */
export default function SignDocumentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<SignatureData | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"TYPED" | "DRAWN">("TYPED");
  const [typedName, setTypedName] = useState("");
  const [consent, setConsent] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [hasDrawing, setHasDrawing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    void api<SignatureData>(`documents/public/signature/${encodeURIComponent(token)}`)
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
        `documents/public/signature/${encodeURIComponent(token)}/sign`,
        { method: "POST", body: JSON.stringify({ method, typedName, imageDataUrl, consent }) },
      );
      setNotice(result.message);
      setData((current) => current ? {
        ...current, status: result.status,
        signer: { ...current.signer, status: "SIGNED", signedAt: new Date().toISOString() },
        signers: current.signers.map((signer) => signer.role === current.signer.role
          ? { ...signer, status: "SIGNED", signedAt: new Date().toISOString() } : signer),
      } : current);
    } catch (signError) {
      setError(signError instanceof Error ? signError.message : "Não foi possível assinar.");
    } finally { setBusy(false); }
  };

  const done = data?.signer.status === "SIGNED" || data?.status === "COMPLETED";
  const blocked = data?.status === "EXPIRED" || data?.status === "CANCELLED";
  const canReview = consent
    && (method === "DRAWN" ? hasDrawing : typedName.trim().split(/\s+/).filter(Boolean).length >= 2);
  return (
    <main data-testid="signature-page-scroll" className="mx-auto grid h-dvh w-full max-w-3xl content-start gap-4 overflow-y-auto overscroll-contain bg-zinc-100 px-4 py-5 sm:px-6 sm:py-10">
      <header className="grid gap-2 rounded-2xl border border-neutral-800 bg-neutral-950 p-5 text-white">
        <p className="m-0 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide"><ShieldCheck size={18} /> Assinatura Véxora</p>
        <h1 className="m-0 text-xl font-extrabold">{data?.title || "Contrato para assinatura"}</h1>
        <p className="m-0 text-sm text-neutral-300">
          {data ? `${data.tenantName} · você assina como ${ROLE_LABEL[data.signer.role] ?? data.signer.role} (${data.signer.name}).` : "Abrindo contrato…"}
        </p>
      </header>
      {error ? <p role="status" className="rounded-xl border border-red-100 bg-red-100 px-4 py-3 text-sm font-semibold text-red-600">{error}</p> : null}
      {notice ? <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-700">{notice}</p> : null}
      {data ? (
        <>
          <section className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-5">
            <h2 className="m-0 flex items-center gap-2 text-base font-extrabold text-slate-950"><FileText size={18} /> Leia o contrato completo</h2>
            {isFaeterEnrollmentContent(data.body)
              ? <div className="max-h-[50dvh] overflow-y-auto"><FaeterEnrollmentPreview content={data.body} institutionName={data.tenantName} /></div>
              : <div className="max-h-[50dvh] overflow-y-auto"><DocumentSheetPreview content={data.body} title={data.title} institutionName={data.tenantName} header={data.header} companyValues={data.companyValues ?? {}} /></div>}
            <p className="m-0 break-all text-xs text-slate-500">Hash do documento: {data.documentHash}</p>
            <div className="grid gap-2">
              <strong className="text-sm text-slate-950">Quem já assinou e quem falta</strong>
              <div className="flex flex-wrap gap-2">
                {data.signers.map((signer) => (
                  <span key={signer.role} className="rounded-full border border-gray-200 px-3 py-1 text-xs font-bold text-slate-700">
                    {ROLE_LABEL[signer.role] === "contratante" ? "Contratante" : "Contratado"} ({signer.name}): {signer.status === "SIGNED" ? "assinado" : "aguardando"}
                  </span>
                ))}
              </div>
              {data.nextStep ? <p className="m-0 text-sm text-slate-600">{data.nextStep}</p> : null}
            </div>
            <div className="grid gap-2">
              <strong className="text-sm text-slate-950">Onde você assina no documento</strong>
              <div className="relative mx-auto aspect-[210/297] w-full max-w-sm overflow-hidden rounded-lg border border-gray-300 bg-white" data-testid="signature-document-page">
                <div className="absolute inset-0 overflow-hidden whitespace-pre-wrap p-5 text-[8px] leading-relaxed text-slate-600" aria-hidden="true">{data.body}</div>
                {data.fields.map((field) => {
                  const mine = field.role === data.signer.role;
                  return (
                    <div key={field.role} data-testid={`signature-field-${field.role.toLowerCase()}`}
                      className={`absolute grid place-items-center rounded border-2 text-[11px] font-extrabold ${mine ? "border-blue-600 bg-blue-100/80 text-blue-800" : "border-gray-300 bg-gray-100/70 text-slate-500"}`}
                      style={{ left: `${field.x * 100}%`, top: `${field.y * 100}%`, width: `${field.width * 100}%`, height: `${field.height * 100}%` }}>
                      {mine ? "Você assina aqui" : ROLE_LABEL[field.role]} · pág. {field.page}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
          {done ? (
            <section className="grid place-items-center gap-2 rounded-2xl border border-emerald-100 bg-white p-6 text-center">
              <CheckCircle2 size={34} className="text-emerald-600" />
              <p className="m-0 font-extrabold text-slate-950">Sua assinatura está registrada.</p>
              <p className="m-0 text-sm text-slate-600">{data.status === "COMPLETED" ? "As duas partes assinaram e o PDF final foi gerado com hash e trilha de auditoria." : "Falta a outra parte assinar pelo link dela. Pagamento, se houver, é um passo separado."}</p>
            </section>
          ) : blocked ? (
            <p className="rounded-xl border border-orange-100 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-800">{data.message || `Este link ${data.status === "EXPIRED" ? "expirou" : "foi cancelado"}. Peça um novo link à empresa.`}</p>
          ) : (
            <section id="assinatura" className="grid scroll-mt-4 gap-4 rounded-2xl border border-gray-200 bg-white p-5">
              <h2 className="m-0 text-base font-extrabold text-slate-950">Assine como {ROLE_LABEL[data.signer.role]}</h2>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => { setMethod("TYPED"); setReviewing(false); }} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold ${method === "TYPED" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-gray-200 text-slate-700"}`}><Type size={17} /> Nome cursivo</button>
                <button type="button" onClick={() => { setMethod("DRAWN"); setReviewing(false); }} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold ${method === "DRAWN" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-gray-200 text-slate-700"}`}><PenLine size={17} /> Desenhar</button>
              </div>
              {method === "TYPED" ? (
                <label className="grid gap-2 text-sm font-bold text-slate-800">Nome completo
                  <input value={typedName} onChange={(event) => { setTypedName(event.target.value); setReviewing(false); }} autoComplete="name"
                    className="min-h-12 rounded-xl border border-gray-300 px-3 text-base" />
                  <span className="grid min-h-24 place-items-center overflow-hidden rounded-xl border border-dashed border-gray-300 bg-zinc-50 px-3 text-center text-4xl text-slate-900"
                    style={{ fontFamily: '"Segoe Script", "Brush Script MT", "Apple Chancery", cursive' }}>
                    {typedName.trim() || "Seu nome"}
                  </span>
                </label>
              ) : (
                <div className="grid gap-2">
                  <p className="m-0 text-sm text-slate-600">Desenhe com o dedo, caneta ou mouse:</p>
                  <canvas ref={canvasRef} width={900} height={260} data-testid="signature-canvas"
                    className="h-44 w-full touch-none rounded-xl border border-dashed border-gray-300 bg-zinc-50"
                    onPointerDown={startDraw} onPointerMove={moveDraw}
                    onPointerUp={() => { drawingRef.current = false; }} onPointerCancel={() => { drawingRef.current = false; }} />
                  <button type="button" onClick={() => { clear(); setReviewing(false); }} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-bold text-slate-700"><Eraser size={16} /> Limpar e refazer</button>
                </div>
              )}
              <label className="flex items-start gap-3 rounded-xl border border-gray-100 bg-zinc-50 p-3 text-sm leading-relaxed text-slate-700">
                <input type="checkbox" checked={consent} onChange={(event) => { setConsent(event.target.checked); setReviewing(false); }} className="mt-1 size-5" />
                <span>Li o contrato completo e concordo em assiná-lo eletronicamente como {ROLE_LABEL[data.signer.role]}. Entendo que a Véxora registrará meu nome, método de assinatura, data/hora, IP e dispositivo na trilha de auditoria.</span>
              </label>
              {!reviewing ? (
                <button type="button" disabled={!canReview}
                  onClick={() => setReviewing(true)}
                  className="min-h-14 rounded-xl bg-blue-600 px-4 text-base font-extrabold text-white disabled:opacity-50">
                  Revisar antes de assinar
                </button>
              ) : (
                <div className="grid gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4">
                  <strong className="text-sm text-slate-950">Confira antes de confirmar</strong>
                  <p className="m-0 text-sm leading-relaxed text-slate-700">
                    Você, {method === "TYPED" ? typedName.trim() : data.signer.name}, assina como {ROLE_LABEL[data.signer.role]} o documento “{data.title}”
                    {method === "TYPED" ? " com nome em fonte cursiva" : " com desenho de dedo/caneta/mouse"},
                    no campo destacado no documento. Depois de confirmar, a assinatura fica registrada com hash e trilha de auditoria.
                    {data.signers.some((signer) => signer.role !== data.signer.role && signer.status !== "SIGNED")
                      ? " A outra parte ainda precisa assinar pelo link dela."
                      : " Com a sua assinatura, o contrato fica assinado pelas duas partes e o PDF final é gerado."}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" disabled={busy} onClick={() => setReviewing(false)}
                      className="min-h-12 rounded-xl border border-gray-300 bg-white px-3 text-sm font-bold text-slate-700">Voltar e corrigir</button>
                    <button type="button" disabled={busy || !canReview} onClick={() => void sign()}
                      className="min-h-12 rounded-xl bg-blue-600 px-3 text-sm font-extrabold text-white disabled:opacity-50">
                      {busy ? "Registrando assinatura…" : "Confirmar assinatura"}
                    </button>
                  </div>
                </div>
              )}
              <p className="m-0 text-xs leading-relaxed text-slate-500">Assinatura eletrônica simples com trilha de auditoria. Não é assinatura qualificada ICP-Brasil. Assinar não é pagar: pagamento, se houver, é um passo separado.</p>
            </section>
          )}
        </>
      ) : null}
    </main>
  );
}
