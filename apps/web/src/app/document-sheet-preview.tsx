"use client";
import { formatFieldValueBR, formatPhoneBR } from "../lib/br-masks";

/**
 * Padrão visual único dos documentos (ficha, contrato, recibo, orçamento,
 * catálogo, ordem de serviço): mesma folha da ficha Faeter — cabeçalho em
 * faixa com logo, contatos, banner do título e campos em blocos — com a
 * paleta da empresa vigente. A ficha Faeter mantém o layout exato próprio.
 */

export type DocumentPalette = { from: string; to: string; accent: string; banner: string; title: string };

export function paletteForSegment(segment?: string): DocumentPalette {
  if (segment === "music-school") return { from: "#111111", to: "#2b2b2b", accent: "#ffffff", banner: "#f4f4f5", title: "#111111" };
  if (segment === "vehicle-tracking") return { from: "#0b1e3a", to: "#1d4ed8", accent: "#f97316", banner: "#fff7ed", title: "#0b1e3a" };
  if (segment === "school") return { from: "#162a45", to: "#1f3b61", accent: "#c59b27", banner: "#eef2f7", title: "#162a45" };
  return { from: "#1e3a8a", to: "#2563eb", accent: "#93c5fd", banner: "#eff6ff", title: "#1e3a8a" };
}

function fieldLine(line: string): { label: string; value: string } | null {
  const match = line.trim().match(/^([^:\n]{2,60}):\s+(\S.*)$/);
  if (!match || match[1]!.trim().split(/\s+/).length > 7) return null;
  return { label: match[1]!.trim(), value: match[2]!.trim() };
}


function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\+\+[^+]+\+\+)/g).filter(Boolean);
  return <>{parts.map((part, i) => part.startsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong>
    : part.startsWith("++") ? <u key={i}>{part.slice(2, -2)}</u>
    : part.startsWith("*") ? <em key={i}>{part.slice(1, -1)}</em> : <span key={i}>{part}</span>)}</>;
}
function Line({ line }: { line: string }) {
  let rest = line.trim(); let align: "left" | "center" | "right" = "left"; let size = ".94rem"; let color: string | undefined;
  const alignMatch = rest.match(/^\[(left|center|right)\]\s*/i); if (alignMatch) { align = alignMatch[1]!.toLowerCase() as typeof align; rest = rest.slice(alignMatch[0].length); }
  const sizeMatch = rest.match(/^\[size:(sm|md|lg|xl)\]\s*/i); if (sizeMatch) { size = { sm: ".82rem", md: ".94rem", lg: "1.1rem", xl: "1.3rem" }[sizeMatch[1]!.toLowerCase() as "sm"] ?? size; rest = rest.slice(sizeMatch[0].length); }
  const colorMatch = rest.match(/^\[color:(#[0-9a-f]{6})\]\s*/i); if (colorMatch) { color = colorMatch[1]; rest = rest.slice(colorMatch[0].length); }
  const style = { textAlign: align, fontSize: size, color } as const;
  if (rest.startsWith("## ")) return <div className="doc-section" style={style}><Rich text={rest.slice(3)} /></div>;
  if (rest.startsWith("# ")) return <div className="doc-banner-title" style={style}><Rich text={rest.slice(2)} /></div>;
  if (rest.startsWith("- ")) return <div className="doc-text" style={style}>• <Rich text={rest.slice(2)} /></div>;
  const field = fieldLine(rest.replace(/\*\*/g, ""));
  if (field) return <div className="doc-field"><span className="doc-label">{field.label}</span><div className="doc-value" style={style}><Rich text={formatFieldValueBR(field.label, field.value)} /></div></div>;
  return <div className="doc-text" style={style}><Rich text={rest} /></div>;
}

export type SheetHeaderConfig = {
  enabled?: boolean; logoDataUrl?: string; logoWidth?: number; companyText?: string;
  numberLabel?: string; showNumber?: boolean; backgroundColor?: string; textColor?: string;
  accentColor?: string; showLogo?: boolean; logoAlign?: string; textAlign?: string;
  showName?: boolean; showSubtitle?: boolean; showContacts?: boolean; showAddress?: boolean; fontScale?: number;
};
export function DocumentSheetPreview({ content, title, companyValues = {}, logoDataUrl = "", institutionName = "", header }: {
  content: string; title?: string; companyValues?: Record<string, string>; logoDataUrl?: string; institutionName?: string; header?: SheetHeaderConfig | null;
}) {
  const basePalette = paletteForSegment(companyValues.empresa_segmento);
  const palette = {
    ...basePalette,
    from: header?.backgroundColor || basePalette.from,
    to: header?.backgroundColor || basePalette.to,
    accent: header?.accentColor || basePalette.accent,
  };
  const headFg = header?.textColor || "#ffffff";
  const headAlign = (header?.textAlign === "center" || header?.textAlign === "right" ? header.textAlign : "left") as "left" | "center" | "right";
  const logoAlign = header?.logoAlign === "center" || header?.logoAlign === "right" ? header.logoAlign : "left";
  const fontScale = Math.min(140, Math.max(80, header?.fontScale ?? 100)) / 100;
  const hiddenKeys = [
    ...(header?.showName === false ? ["empresa_nome"] : []),
    ...(header?.showSubtitle === false ? ["empresa_subtitulo"] : []),
    ...(header?.showContacts === false ? ["empresa_contatos", "empresa_telefone", "empresa_celular", "empresa_email", "empresa_social", "empresa_site"] : []),
    ...(header?.showAddress === false ? ["empresa_endereco"] : []),
  ];
  const companyLines = header?.companyText
    ? header.companyText.split(/\n/).filter((line) => !hiddenKeys.some((k) => line.includes(`{{${k}}}`)))
        .map((line) => line.replace(/\{\{(\w+)\}\}/g, (_, k) => companyValues[k] ?? "")).map((l) => l.trim()).filter(Boolean)
    : [];
  const paragraphs = content.split(/\n{2,}/).map((p) => p.split(/\n/).map((l) => l.trim()).filter(Boolean)).filter((p) => p.length);
  const first = paragraphs[0]?.join(" ") ?? "";
  const bannerTitle = title || (first.length <= 90 ? first : "Documento");
  const body = title || first.length > 90 ? paragraphs : paragraphs.slice(1);
  const contacts = ([
    ["Tel", companyValues.empresa_telefone ? formatPhoneBR(companyValues.empresa_telefone) : undefined], ["Cel", companyValues.empresa_celular ? formatPhoneBR(companyValues.empresa_celular) : undefined],
    ["E-mail", companyValues.empresa_email], ["REDES SOCIAIS", companyValues.empresa_social],
    ["SITE", companyValues.empresa_site],
  ] as Array<[string, string | undefined]>).filter(([, v]) => v?.trim());
  return (
    <div className="doc-sheet" style={{ ["--doc-from" as string]: palette.from, ["--doc-to" as string]: palette.to, ["--doc-accent" as string]: palette.accent, ["--doc-banner" as string]: palette.banner, ["--doc-title" as string]: palette.title }}>
      <style>{`
.doc-sheet{background:#fff;border:1px solid #e2e8f0;border-radius:18px;box-shadow:0 12px 32px rgba(22,42,69,.07);overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;line-height:1.45;color:#1e293b}
.doc-head{background:linear-gradient(135deg,var(--doc-from),var(--doc-to));color:#fff;padding:24px 28px;border-bottom:3px solid var(--doc-accent)}
.doc-brand{display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px}
.doc-brand-left{display:flex;gap:14px;align-items:center}
.doc-logo{width:54px;height:54px;border-radius:14px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center;font-weight:800;color:#f8e3a1;overflow:hidden;flex:none}
.doc-logo img{width:100%;height:100%;object-fit:cover}
.doc-inst{font-size:1.25rem;font-weight:700;letter-spacing:.4px}
.doc-sub{font-size:.78rem;color:#cbd5e1;text-transform:uppercase;letter-spacing:.6px}
.doc-contacts{display:flex;flex-wrap:wrap;gap:10px 18px;font-size:.8rem;color:#e2e8f0;padding-top:12px;margin-top:14px;border-top:1px solid rgba(255,255,255,.14)}
.doc-banner{background:var(--doc-banner);border-bottom:1px solid #e2e8f0;padding:16px 28px;text-align:center}
.doc-banner-title{font-size:1.2rem;font-weight:800;color:var(--doc-title)}
.doc-body{padding:24px 28px 28px;display:flex;flex-direction:column;gap:14px}
.doc-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.doc-field{background:#f9fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px 14px}
.doc-label{display:block;font-size:.68rem;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:#64748b;margin-bottom:4px}
.doc-value{font-size:.94rem;font-weight:500;color:#1e293b;min-height:21px;overflow-wrap:break-word;white-space:pre-wrap}
.doc-text{font-size:.94rem;white-space:pre-wrap;overflow-wrap:break-word}
.doc-section{font-size:.85rem;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:var(--doc-to)}
.doc-sign{background:#f9fafc;border:1px dashed #cbd5e1;border-radius:14px;padding:16px;min-height:90px;display:flex;flex-direction:column;justify-content:flex-end}
.doc-sign-line{border-top:1.5px solid #475569;padding-top:6px;text-align:center;font-size:.68rem;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:#64748b}
@media(max-width:720px){.doc-grid{grid-template-columns:1fr}.doc-head,.doc-banner,.doc-body{padding-left:18px;padding-right:18px}}
@media print{.doc-sheet{box-shadow:none;border-color:#cbd5e1;border-radius:12px}.doc-field,.doc-sign{background:#fff;break-inside:avoid}}
`}</style>
      {header?.enabled === false ? null : (
      <header className="doc-head" style={{ color: headFg }}>
        <div className="doc-brand" style={{ justifyContent: logoAlign === "center" ? "center" : logoAlign === "right" ? "flex-end" : "flex-start" }}>
          <div className="doc-brand-left" style={{ flexDirection: logoAlign === "right" ? "row-reverse" : "row", textAlign: headAlign }}>
          {header?.showLogo === false ? null : (
            <div className="doc-logo" style={{ width: Math.min(96, Math.max(36, (header?.logoWidth ?? 120) / 2)), height: Math.min(96, Math.max(36, (header?.logoWidth ?? 120) / 2)) }}>
              {(header?.logoDataUrl || logoDataUrl) ? <img src={header?.logoDataUrl || logoDataUrl} alt="" /> : "LOGO"}
            </div>
          )}
          <div style={{ textAlign: headAlign }}>
            {companyLines.length ? companyLines.slice(0, 4).map((line, i) => (
              <div key={i} className={i === 0 ? "doc-inst" : "doc-sub"} style={{ color: headFg, fontSize: `${(i === 0 ? 1.25 : 0.8) * fontScale}rem`, textTransform: i === 0 ? "none" : undefined }}><Rich text={line} /></div>
            )) : (<>
              {header?.showName === false ? null : <div className="doc-inst" style={{ color: headFg, fontSize: `${1.25 * fontScale}rem` }}>{companyValues.empresa_nome || institutionName}</div>}
              {(header?.showAddress === false ? companyValues.empresa_subtitulo : companyValues.empresa_endereco || companyValues.empresa_subtitulo) && header?.showSubtitle !== false
                ? <div className="doc-sub" style={{ color: headFg }}>{header?.showAddress === false ? companyValues.empresa_subtitulo : companyValues.empresa_endereco || companyValues.empresa_subtitulo}</div> : null}
            </>)}
          </div>
          </div>
          {header?.showNumber && (header.numberLabel || companyValues.documento)
            ? <div style={{ fontWeight: 700, fontSize: `${0.85 * fontScale}rem` }}>{header.numberLabel} {companyValues.documento ?? ""}</div> : null}
        </div>
        {companyLines.length || header?.showContacts === false ? null : contacts.length > 0
          ? <div className="doc-contacts" style={{ color: headFg }}>{contacts.map(([label, value]) => <span key={label}>{label}: {value}</span>)}</div>
          : companyValues.empresa_contatos ? <div className="doc-contacts" style={{ color: headFg }}><span>{companyValues.empresa_contatos}</span></div> : null}
      </header>
      )}
      <div className="doc-banner"><div className="doc-banner-title">{bannerTitle}</div></div>
      <div className="doc-body">
        {body.map((lines, index) => {
          const flat = lines.join(" ");
          if (/^_{5,}/.test(flat)) return <div key={index} className="doc-sign"><div className="doc-sign-line">Assinatura</div></div>;
          return <div key={index} className="doc-body" style={{ padding: 0, gap: 14 }}>{lines.map((line, li) => {
            const segments = line.split(/\s*\|\|\s*/);
            if (segments.length > 1) return (
              <div key={li} style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 14 }}>
                {segments.map((segment, si) => {
                  const m = segment.match(/^\[(\d{1,2})\]\s*(.*)$/);
                  const span = Math.min(12, Math.max(1, m ? Number(m[1]) : Math.floor(12 / segments.length)));
                  return <div key={si} style={{ gridColumn: `span ${span}` }}><Line line={m ? m[2]! : segment} /></div>;
                })}
              </div>
            );
            const single = line.match(/^\[(\d{1,2})\]\s*(.*)$/);
            return <Line key={li} line={single ? single[2]! : line} />;
          })}</div>;
        })}
      </div>
    </div>
  );
}
