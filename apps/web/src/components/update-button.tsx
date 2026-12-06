'use client';

import { useRef, useState } from 'react';
import { RefreshCw, Download } from 'lucide-react';

type UpdateState = 'idle' | 'checking' | 'available' | 'installing';

/** Botão de atualização do app desktop (Tauri Updater). No navegador, apenas informa. */
export function UpdateButton() {
  const [state, setState] = useState<UpdateState>('idle');
  const pending = useRef<{ downloadAndInstall: () => Promise<void> } | null>(null);

  async function checkUpdate() {
    const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
    if (!isTauri) {
      alert('A atualização está disponível apenas no app desktop.');
      return;
    }
    setState('checking');
    try {
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check();
      if (!update) {
        setState('idle');
        alert('Você está na versão mais recente.');
        return;
      }
      pending.current = update;
      setState('available');
    } catch (error) {
      setState('idle');
      alert('Não foi possível verificar atualização: ' + (error instanceof Error ? error.message : 'erro'));
    }
  }

  async function installUpdate() {
    const update = pending.current;
    if (!update) return;
    setState('installing');
    try {
      await update.downloadAndInstall();
      alert('Atualização instalada. O app será reiniciado.');
      setState('idle');
    } catch (error) {
      setState('available');
      alert('Não foi possível instalar: ' + (error instanceof Error ? error.message : 'erro'));
    }
  }

  const label =
    state === 'available'
      ? 'Atualização disponível'
      : state === 'checking'
        ? 'Verificando…'
        : state === 'installing'
          ? 'Instalando…'
          : 'Atualizar';

  const highlight = state === 'available';

  return (
    <button
      type="button"
      onClick={() => void (state === 'available' ? installUpdate() : checkUpdate())}
      disabled={state === 'checking' || state === 'installing'}
      className={`fixed bottom-4 right-4 z-[70] flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold shadow-lg transition-colors disabled:opacity-50 ${
        highlight ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-blue-600 text-white hover:bg-blue-700'
      }`}
      aria-label={highlight ? 'Atualização disponível — clicar para instalar' : 'Verificar atualizações'}
      title={highlight ? 'Clique para instalar' : 'Verificar atualizações'}
    >
      {highlight ? <Download className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
      {label}
    </button>
  );
}