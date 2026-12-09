"use client";

/**
 * Família de símbolos própria da Faeter: glifos preenchidos em duas
 * tonalidades (chama, livro aberto, arco de turma, selo de prova,
 * pergaminho, moeda), desenhados para viver sem quadradinho de fundo —
 * o desenho carrega a cor, não a caixa. Nada de ícone de linha genérico
 * dentro de fundo pastel, que é a cara da escola de música.
 */
export type FaeterGlyphName =
  | "home" | "cohorts" | "students" | "finance"
  | "subjects" | "exams" | "dropouts" | "overdue" | "certificate";

const PATHS: Record<FaeterGlyphName, { main: string; accent: string }> = {
  home: {
    main: "M6 34c6-2.4 12-2.4 18 0 6-2.4 12-2.4 18 0v10c-6-2.4-12-2.4-18 0-6-2.4-12-2.4-18 0z",
    accent: "M24 4c3.4 4.6 7 8.2 7 13a7 7 0 1 1-14 0c0-2.8 1.4-5 3-7 .4 1.8 1.2 3 2.4 4C22 10.6 22.6 7.2 24 4z",
  },
  cohorts: {
    main: "M8 44V22C8 13 15 6 24 6s16 7 16 16v22h-6V22c0-5.5-4.5-10-10-10S14 16.5 14 22v22z",
    accent: "M24 24a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm-11 2a3.6 3.6 0 1 1 0 7.2A3.6 3.6 0 0 1 13 26zm22 0a3.6 3.6 0 1 1 0 7.2A3.6 3.6 0 0 1 35 26zM15 44c1-4 4.6-6 9-6s8 2 9 6z",
  },
  students: {
    main: "M14 6h20a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4zm0 6v24h20V12z",
    accent: "M24 16a4.6 4.6 0 1 1 0 9.2A4.6 4.6 0 0 1 24 16zm-6.5 16c1.2-3.4 3.6-5 6.5-5s5.3 1.6 6.5 5z",
  },
  finance: {
    main: "M24 5a19 19 0 1 1 0 38 19 19 0 0 1 0-38zm0 6a13 13 0 1 0 0 26 13 13 0 0 0 0-26z",
    accent: "M24 15c2.2 3 4.6 5.4 4.6 8.6a4.6 4.6 0 1 1-9.2 0c0-1.8.9-3.2 2-4.6.2 1.2.8 2 1.6 2.6-.3-2.2.1-4.4 1-6.6z",
  },
  subjects: {
    main: "M24 12C19 8.6 12.5 7.4 6 8.6v30c6.5-1.2 13 0 18 3.4 5-3.4 11.5-4.6 18-3.4v-30c-6.5-1.2-13 0-18 3.4zm0 24.4c-4-2.6-9-3.6-13-3V14c4-.6 9 .4 13 3 4-2.6 9-3.6 13-3v19.4c-4-.6-9 .4-13 3z",
    accent: "M31 8.8l5-.4v14l-2.5-2-2.5 2z",
  },
  exams: {
    main: "M24 5l3.2 3.6 4.7-1 1.6 4.6 4.8.8-.4 4.8 3.8 3-2.8 3.9 2 4.4-4.3 2.1.2 4.8-4.8-.2-2.6 4-4-2.6-4 2.6-2.6-4-4.8.2.2-4.8-4.3-2.1 2-4.4-2.8-3.9 3.8-3-.4-4.8 4.8-.8 1.6-4.6 4.7 1z",
    accent: "M17.5 24.5l4.6 4.6 8.4-9.4 2.7 2.5-11.1 12.4-7.3-7.3z",
  },
  dropouts: {
    main: "M15 10v9H6l9.5 10.5A13 13 0 1 0 37 22h-6a7.5 7.5 0 1 1-11.6 6.2L15 23.4V32H9V10z",
    accent: "M31 34h12v6H31z",
  },
  overdue: {
    main: "M24 6a18 18 0 1 1 0 36 18 18 0 0 1 0-36zm0 6a12 12 0 1 0 0 24 12 12 0 0 0 0-24z",
    accent: "M22 15h4v9l7 4-2 3.4-9-5.2z",
  },
  certificate: {
    main: "M8 8h32v24H8zm4 4v16h24V12z",
    accent: "M30 26a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm-2.4 8.6L25 44l5-2.6L35 44l-2.6-9.4zM14 16h14v3H14zm0 6h10v3H14z",
  },
};

export function FaeterGlyph({
  name,
  size = 34,
  color,
  accentColor = "#E86A17",
  className,
}: {
  name: FaeterGlyphName;
  size?: number;
  color: string;
  accentColor?: string;
  className?: string;
}) {
  const path = PATHS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      className={className}
      data-faeter-glyph={name}
    >
      <path d={path.main} fill={color} />
      <path d={path.accent} fill={accentColor} />
    </svg>
  );
}
