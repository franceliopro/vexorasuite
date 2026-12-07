'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Panel } from './Panel';
import { createProjectFromPrompt, type Project } from '@/lib/studio-api';

const EXAMPLES = [
  'Site e 6 artes de redes sociais para clínica de estética — campanha de limpeza de pele',
  'Landing page para loja de roupas — coleção de verão com desconto',
  'Site de apresentação para consultório odontológico com agendamento',
];

export function PromptHome({ onCreated }: { onCreated: (project: Project) => void }) {
  const [prompt, setPrompt] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');

  async function create() {
    const text = prompt.trim();
    if (!text || state === 'loading') return;
    setState('loading');
    setError('');
    try {
      const project = await createProjectFromPrompt(text);
      setState('idle');
      setPrompt('');
      onCreated(project);
    } catch (e) {
      setState('error');
      setError(e instanceof Error ? e.message : 'Erro ao criar o projeto.');
    }
  }

  return (
    <Panel title="Vibecode — o que você quer apresentar?">
      <div className="grid gap-3">
        <textarea
          className="input font-ui"
          rows={4}
          placeholder="Ex: Site e 6 artes de redes sociais para clínica de estética — campanha de limpeza de pele"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="chip font-ui" onClick={() => setPrompt(ex)}>{ex}</button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <button className="btn font-ui" onClick={create} disabled={state === 'loading'}>
            <Plus className="h-4 w-4" /> {state === 'loading' ? 'Criando…' : 'Criar projeto'}
          </button>
          <span className="text-xs text-[var(--muted)]">Cria o projeto real (POST /studio/projects) e abre o painel dele.</span>
        </div>
        {state === 'error' && <p className="text-xs text-[var(--red)]">{error}</p>}
      </div>
    </Panel>
  );
}