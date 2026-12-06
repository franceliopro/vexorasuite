import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { UpdateButton } from "../components/update-button";
import "./theme.css";
import "./vexora.css";
import "./overview.css";

export const metadata: Metadata = {
  title: "Véxora Suite",
  description: "Plataforma de atendimento e operações empresariais.",
  applicationName: "Véxora Suite",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Véxora" },
  icons: { apple: "/pwa/icon/180", icon: "/pwa/icon/192" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#f7f8fc",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR" data-theme="hybrid" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `try{const theme=localStorage.getItem("vexora:theme");if(["light","dark","hybrid"].includes(theme))document.documentElement.dataset.theme=theme;const mark=()=>{if(window.__TAURI_INTERNALS__&&/Android/i.test(navigator.userAgent))document.documentElement.dataset.nativeAndroid="true"};mark();addEventListener("load",mark,{once:true})}catch{}` }} /></head>
      <body>{children}<UpdateButton /></body>
    </html>
  );
}
