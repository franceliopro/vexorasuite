"use client";

/**
 * Ficha de Matrícula Faeter no formato/aparência do modelo oficial HTML
 * enviado pela instituição: folha branca arredondada, cabeçalho azul-marinho
 * com filete dourado, faixa do curso, grade de campos e assinatura/obs.
 * Só renderiza para o conteúdo da ficha Faeter; nenhum outro documento ou
 * empresa usa este layout.
 */

export function isFaeterEnrollmentContent(content: string): boolean {
  return /FORMULÁRIO DE MATRÍCULA/i.test(content)
    && /Nome Completo:/i.test(content)
    && /Ministério a que pertence:/i.test(content);
}

function parse(content: string): { course: string; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  let course = "";
  for (const rawLine of content.split(/\n/)) {
    const line = rawLine.trim();
    const courseMatch = line.match(/^CURSO:\s*(.*)$/i);
    if (courseMatch) { course = courseMatch[1]!.trim(); continue; }
    const match = line.match(/^([^:]{2,60}):\s*(.*)$/);
    if (match) fields[match[1]!.trim().toLocaleLowerCase("pt-BR")] = match[2]!.trim();
  }
  return { course, fields };
}

const CSS = `
.faeter-sheet{max-width:860px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;box-shadow:0 12px 32px rgba(22,42,69,.07);overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#1e293b;line-height:1.45;text-align:left}
.faeter-header{background:linear-gradient(135deg,#162a45 0%,#1f3b61 100%);color:#ffffff;padding:24px 28px;border-bottom:3px solid #c59b27}
.faeter-brand-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;margin-bottom:14px}
.faeter-brand-left{display:flex;align-items:center;gap:14px}
.faeter-logo-badge{width:54px;height:54px;border-radius:14px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1rem;letter-spacing:.5px;color:#f8e3a1;flex-shrink:0;overflow:hidden}
.faeter-logo-badge img{width:100%;height:100%;object-fit:contain}
.faeter-institution-title{font-size:1.25rem;font-weight:700;letter-spacing:.4px}
.faeter-institution-subtitle{font-size:.78rem;color:#cbd5e1;letter-spacing:.6px;text-transform:uppercase;margin-top:2px}
.faeter-contact-bar{display:flex;flex-wrap:wrap;gap:10px 18px;font-size:.8rem;color:#e2e8f0;padding-top:12px;border-top:1px solid rgba(255,255,255,.14)}
.faeter-contact-item{display:inline-flex;align-items:center;gap:6px}
.faeter-banner{background-color:#eef2f7;border-bottom:1px solid #e2e8f0;padding:16px 28px;text-align:center}
.faeter-course-name{font-size:.85rem;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:#1f3b61}
.faeter-form-title{font-size:1.2rem;font-weight:800;color:#162a45;letter-spacing:.6px;margin-top:3px}
.faeter-body{padding:24px 28px 28px;display:flex;flex-direction:column;gap:14px}
.faeter-row{display:grid;gap:14px}
.faeter-cols-1{grid-template-columns:1fr}
.faeter-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.faeter-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.faeter-cols-rg{grid-template-columns:1.5fr 1fr .7fr}
.faeter-cols-addr{grid-template-columns:1.6fr .7fr 1.2fr}
.faeter-cols-contact{grid-template-columns:1fr 1.4fr}
.faeter-field{background-color:#f9fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px 14px}
.faeter-field label{display:block;font-size:.68rem;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:#64748b;margin-bottom:4px}
.faeter-value{font-size:.94rem;font-weight:500;color:#1e293b;min-height:21px;word-break:break-word}
.faeter-bottom{display:grid;grid-template-columns:1fr 1.35fr;gap:14px;margin-top:2px}
.faeter-signature{background-color:#f9fafc;border:1px dashed #cbd5e1;border-radius:14px;padding:16px;display:flex;flex-direction:column;justify-content:flex-end;min-height:118px}
.faeter-signature-line{border-top:1.5px solid #475569;padding-top:6px;text-align:center;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:#64748b}
.faeter-obs{background-color:#f9fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px;min-height:118px}
.faeter-obs label{display:block;font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:#64748b;margin-bottom:6px}
.faeter-obs .faeter-value{font-size:.9rem;line-height:1.5}
@media (max-width:720px){.faeter-cols-2,.faeter-cols-3,.faeter-cols-rg,.faeter-cols-addr,.faeter-cols-contact,.faeter-bottom{grid-template-columns:1fr}.faeter-body,.faeter-header,.faeter-banner{padding-left:18px;padding-right:18px}}
@media print{.faeter-sheet{box-shadow:none;border:1px solid #cbd5e1;border-radius:12px}.faeter-field,.faeter-signature,.faeter-obs{background:#ffffff;break-inside:avoid}}
`;

type Cell = { label: string; value: string };

export function FaeterEnrollmentPreview({
  content,
  companyValues = {},
  logoDataUrl = "",
  institutionName = "",
}: {
  content: string;
  companyValues?: Record<string, string>;
  logoDataUrl?: string;
  institutionName?: string;
}) {
  const parsed = parse(content);
  const f = parsed.fields;
  const get = (...labels: string[]) =>
    labels.map((label) => f[label.toLocaleLowerCase("pt-BR")] || "").find(Boolean) || "";
  const title = companyValues.empresa_nome || institutionName || "Instituição";
  const subtitle = companyValues.empresa_endereco || companyValues.empresa_subtitulo || "";
  const contacts: Array<[string, string]> = [
    ["Tel", companyValues.empresa_telefone || ""],
    ["Cel", companyValues.empresa_celular || ""],
    ["E-mail", companyValues.empresa_email || ""],
    ["REDES SOCIAIS", companyValues.empresa_social || ""],
    ["SITE", companyValues.empresa_site || ""],
  ].filter(([, value]) => value) as Array<[string, string]>;
  const rows: Array<{ cls: string; cells: Cell[] }> = [
    { cls: "faeter-cols-1", cells: [{ label: "Nome Completo", value: get("Nome Completo") }] },
    { cls: "faeter-cols-3", cells: [
      { label: "Sexo", value: get("Sexo") },
      { label: "Data de Nascimento", value: get("Data de Nascimento") },
      { label: "Naturalidade", value: get("Naturalidade") },
    ] },
    { cls: "faeter-cols-2", cells: [
      { label: "Nacionalidade", value: get("Nacionalidade") },
      { label: "Estado Civil", value: get("Estado Civil") },
    ] },
    { cls: "faeter-cols-2", cells: [
      { label: "Nome da Mãe", value: get("Nome da Mãe") },
      { label: "Nome do Pai", value: get("Nome do Pai") },
    ] },
    { cls: "faeter-cols-rg", cells: [
      { label: "RG/Órgão Expedidor", value: get("RG/Órgão Expedidor") },
      { label: "CPF/CNPJ", value: get("CPF/CNPJ", "CPF") },
      { label: "CEP", value: get("CEP") },
    ] },
    { cls: "faeter-cols-addr", cells: [
      { label: "Endereço", value: get("Endereço") },
      { label: "N°/Apto", value: get("N°/Apto", "Número/apto") },
      { label: "Bairro", value: get("Bairro") },
    ] },
    { cls: "faeter-cols-contact", cells: [
      { label: "Cidade", value: get("Cidade") },
      { label: "UF", value: get("UF") },
    ] },
    { cls: "faeter-cols-2", cells: [
      { label: "WhatsApp", value: get("WhatsApp") },
      { label: "E-mail", value: get("E-mail") },
    ] },
    { cls: "faeter-cols-2", cells: [
      { label: "Ministério a que pertence", value: get("Ministério a que pertence") },
      { label: "Nome de quem te indicou", value: get("Nome de quem te indicou", "Quem indicou") },
    ] },
  ];
  return (
    <div className="faeter-sheet" data-testid="faeter-enrollment-sheet">
      <style>{CSS}</style>
      <header className="faeter-header">
        <div className="faeter-brand-row">
          <div className="faeter-brand-left">
            <div className="faeter-logo-badge" aria-hidden="true">
              {logoDataUrl ? <img src={logoDataUrl} alt="" /> : "LOGO"}
            </div>
            <div>
              <div className="faeter-institution-title">{title}</div>
              {subtitle ? <div className="faeter-institution-subtitle">{subtitle}</div> : null}
            </div>
          </div>
        </div>
        {contacts.length || companyValues.empresa_contatos ? (
          <div className="faeter-contact-bar">
            {contacts.length
              ? contacts.map(([label, value]) => (
                  <span key={label} className="faeter-contact-item">{label}: {value}</span>
                ))
              : <span className="faeter-contact-item">{companyValues.empresa_contatos}</span>}
          </div>
        ) : null}
      </header>
      <section className="faeter-banner">
        <div className="faeter-course-name">{parsed.course || companyValues.curso || "Curso"}</div>
        <div className="faeter-form-title">Formulário de Matrícula</div>
      </section>
      <section className="faeter-body">
        {rows.map((row, ri) => (
          <div key={ri} className={`faeter-row ${row.cls}`}>
            {row.cells.map((cell) => (
              <div key={cell.label} className="faeter-field">
                <label>{cell.label}</label>
                <div className="faeter-value">{cell.value}</div>
              </div>
            ))}
          </div>
        ))}
        <div className="faeter-bottom">
          <div className="faeter-signature">
            <div className="faeter-value">{get("Assinatura")}</div>
            <div className="faeter-signature-line">Assinatura</div>
          </div>
          <div className="faeter-obs">
            <label>Obs:</label>
            <div className="faeter-value">{get("Obs", "Observações")}</div>
          </div>
        </div>
      </section>
    </div>
  );
}
