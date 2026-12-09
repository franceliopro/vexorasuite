"use client";

import { useEffect, useState } from "react";

/**
 * Hero fixo da instituição acadêmica: aparece no topo de todas as abas e
 * módulos da empresa, com nome/subtítulo em texto sobre a foto de fundo
 * (cover/center) ou, sem foto escolhida, sobre o fundo institucional no
 * branding padrão da Véxora. A foto é configurável no Cadastro da
 * Instituição (recomendado 1920×640 px, proporção 3:1, JPG/WebP).
 * Sem logo na interface: o logo editável continua só nos documentos.
 */
export function FaeterHero({ companyName = "", compact = false }: { companyName?: string; compact?: boolean }) {
  const [institution, setInstitution] = useState<{ name?: string; subtitle?: string; heroImageDataUrl?: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/backend/auth/organization", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (live && data) setInstitution(data); })
      .catch(() => { /* mantém nome da empresa e fundo institucional */ });
    return () => { live = false; };
  }, []);

  const name = institution?.name || companyName || "Faculdade · EJA · Cursos teológicos";
  const subtitle = institution?.subtitle || "Faculdade · EJA · Cursos teológicos";

  return (
    <section
      data-testid="faeter-hero"
      aria-label="Hero da instituição"
      style={compact ? undefined : { aspectRatio: "3 / 1" }}
      className={`relative isolate w-full overflow-hidden rounded-2xl border border-gray-200 bg-gradient-to-r from-blue-800 via-blue-700 to-indigo-700 text-white shadow-token-sm dark:border-slate-700 ${compact ? "h-24 min-h-24" : "min-h-36 max-h-72"}`}
    >
      {institution?.heroImageDataUrl ? (
        <img src={institution.heroImageDataUrl} alt="" className="absolute inset-0 h-full w-full object-cover object-center" />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/70 via-slate-950/35 to-transparent" aria-hidden="true" />
      <div className={`relative flex h-full flex-col justify-end gap-1 ${compact ? "p-4" : "p-5 sm:p-7"}`}>
        <h2 className={`m-0 max-w-xl font-display font-extrabold leading-tight tracking-tight ${compact ? "text-xl" : "text-2xl sm:text-3xl"}`}>{name}</h2>
        <p className="m-0 max-w-lg text-sm font-medium text-blue-50">{subtitle}</p>
      </div>
    </section>
  );
}
