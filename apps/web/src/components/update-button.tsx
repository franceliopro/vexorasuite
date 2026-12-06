'use client';

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';

/** Botão de atualização do app desktop (Tauri Updater). No navegador, apenas informa. */
export function UpdateButton() {
  const [busy, setBusy] = useState(false);

  async function checkUpdate() {
    const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
    if (!isTauri) {
      alert('A atualização está disponível apenas no app desktop.');
      return;
    }
    setBusy(true);
    try {
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check();
      if (!update) {
        alert('Você está na versão mais recente.');
        return;
      }
      await update.downloadAndInstall();
      alert('Atualização instalada. O app será reiniciado.');
    } catch (error) {
      alert('Não foi possível verificar atualização: ' + (error instanceof Error ? error.message : 'erro'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void checkUpdate()}
      disabled={busy}
      className="fixed bottom-4 right-4 z-[70] flex items-center gap-2 rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-blue-700 disabled:opacity-50"
      aria-label="Verificar atualizações"
      title="Verificar atualizações"
    >
      <RefreshCw className="h-4 w-4" />
      {busy ? 'Verificando…' : 'Atualizar'}
    </button>
  );
}