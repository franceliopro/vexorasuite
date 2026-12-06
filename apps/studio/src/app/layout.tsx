import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Véxora Studio",
  description: "Estúdio de criação com agentes de IA — sites Astro, criativos e publicação.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className="dark">
      <body>{children}</body>
    </html>
  );
}