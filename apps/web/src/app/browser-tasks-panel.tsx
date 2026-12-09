"use client";
import { useCallback, useEffect, useState } from "react";

type BrowserTask = {
  id: string;
  objective: string;
  url: string;
  status: "QUEUED" | "RUNNING" | "WAITING_APPROVAL" | "DONE" | "FAILED" | "CANCELLED";
  result?: { title?: string; text?: string; waitingReason?: string; gate?: string | null } | null;
  evidence?: { screenshotJpegBase64?: string | null; finalUrl?: string } | null;
  error?: string | null;
  createdAt: string;
};

const STATUS_LABEL: Record<BrowserTask["status"], string> = {
  QUEUED: "Na fila",
  RUNNING: "Navegando (somente leitura)",
  WAITING_APPROVAL: "Parada — aguardando aprovação",
  DONE: "Concluída",
  FAILED: "Falhou",
  CANCELLED: "Cancelada",
};

/**
 * Fila do agente de navegador (Pergunte a IA/Studio). Somente leitura:
 * o agente nunca submete formulário, faz login, resolve CAPTCHA, publica
 * ou compra; diante dessas barreiras para e pede aprovação para continuar
 * apenas a leitura do conteúdo visível.
 */
export function BrowserTasksPanel() {
  const [tasks, setTasks] = useState<BrowserTask[]>([]);
  const [objective, setObjective] = useState("");
  const [url, setUrl] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/backend/studio/browser-tasks", { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw Error(data?.message || "Fila indisponível para esta empresa.");
      setTasks(Array.isArray(data?.tasks) ? data.tasks : []);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Falha ao carregar a fila.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  const act = async (path: string, body?: Record<string, unknown>) => {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw Error(data?.message || "Não foi possível concluir a ação.");
      await refresh();
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Falha de conexão com a API.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-4 rounded-token border border-line bg-surface p-5 shadow-token">
      <header>
        <h2 className="text-body font-extrabold">Agente de navegador (somente leitura)</h2>
        <p className="text-small text-ink-secondary">
          Navega em páginas públicas HTTPS e traz texto e evidência. Para diante de formulário,
          login ou CAPTCHA e aguarda sua aprovação — nunca submete, publica ou compra.
        </p>
      </header>
      <form
        className="grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await act("/api/backend/studio/browser-tasks", { objective, url })) {
            setObjective("");
            setUrl("");
          }
        }}
      >
        <label className="grid gap-1 text-small font-bold">
          Objetivo
          <input
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            maxLength={500}
            required
            placeholder="Ex.: conferir preços e condições nesta página"
            className="rounded-token-sm border border-line bg-surface px-3 py-2 font-normal"
          />
        </label>
        <label className="grid gap-1 text-small font-bold">
          URL (https)
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            maxLength={2048}
            required
            inputMode="url"
            placeholder="https://exemplo.com.br/pagina"
            className="rounded-token-sm border border-line bg-surface px-3 py-2 font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="justify-self-start rounded-token-sm bg-blue-600 px-4 py-2 text-small font-extrabold text-white disabled:opacity-60"
        >
          Enfileirar navegação
        </button>
      </form>
      {notice && <p role="alert" className="text-small font-bold">{notice}</p>}
      <ul className="grid gap-3">
        {tasks.map((task) => (
          <li key={task.id} className="grid gap-2 rounded-token-sm border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-small">{task.objective}</strong>
              <span className="text-2xs font-extrabold uppercase tracking-wide">
                {STATUS_LABEL[task.status]}
              </span>
            </div>
            <span className="break-all text-small text-ink-secondary">{task.url}</span>
            {task.result?.waitingReason && <p className="text-small">{task.result.waitingReason}</p>}
            {task.error && <p className="text-small">{task.error}</p>}
            {task.result?.text && (
              <details>
                <summary className="cursor-pointer text-small font-bold">Texto extraído</summary>
                <p className="mt-2 whitespace-pre-wrap text-small">{task.result.text}</p>
              </details>
            )}
            {task.evidence?.screenshotJpegBase64 && (
              // Evidência da própria tarefa, gerada pelo worker isolado.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                alt="Captura da página visitada pelo agente"
                src={`data:image/jpeg;base64,${task.evidence.screenshotJpegBase64}`}
                className="max-w-full rounded-token-sm border border-line"
              />
            )}
            <div className="flex gap-2">
              {task.status === "WAITING_APPROVAL" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(`/api/backend/studio/browser-tasks/${task.id}/approve`, {})
                  }
                  className="rounded-token-sm bg-blue-600 px-3 py-1.5 text-small font-extrabold text-white disabled:opacity-60"
                >
                  Aprovar continuar leitura
                </button>
              )}
              {(task.status === "QUEUED" || task.status === "WAITING_APPROVAL" || task.status === "RUNNING") && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(`/api/backend/studio/browser-tasks/${task.id}/cancel`, {})
                  }
                  className="rounded-token-sm border border-line px-3 py-1.5 text-small font-bold disabled:opacity-60"
                >
                  Cancelar
                </button>
              )}
            </div>
          </li>
        ))}
        {!tasks.length && <li className="text-small text-ink-secondary">Nenhuma navegação na fila.</li>}
      </ul>
    </section>
  );
}
