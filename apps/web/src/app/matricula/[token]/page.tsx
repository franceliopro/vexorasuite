"use client";

import { use, useEffect } from "react";

export default function ExternalEnrollmentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  useEffect(() => {
    const apiBase = window.location.origin + "/api/backend";
    const url = window.location.origin + "/matricula-fermata.html?token=" + encodeURIComponent(token) + "&api=" + encodeURIComponent(apiBase);
    window.location.replace(url);
  }, [token]);
  return (
    <main style={{ display: "grid", placeItems: "center", minHeight: "100dvh", fontFamily: "system-ui, sans-serif" }}>
      <p>Redirecionando para o formulário de matrícula…</p>
    </main>
  );
}
