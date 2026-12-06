'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';

export default function AvaliarPage() {
  const params = useParams();
  const token = String(params?.token || '');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  const apiBase = process.env.NEXT_PUBLIC_API_URL || '';

  async function submit() {
    if (rating < 1 || rating > 5) {
      setError('Escolha de 1 a 5 estrelas.');
      return;
    }
    setStatus('sending');
    setError('');
    try {
      const res = await fetch(`${apiBase}/api/public/reviews`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token, rating, comment }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { message?: string })?.message || 'Não foi possível enviar sua avaliação.');
      }
      setStatus('done');
    } catch (caught) {
      setStatus('error');
      setError(caught instanceof Error ? caught.message : 'Erro ao enviar.');
    }
  }

  if (status === 'done') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="bg-white rounded-2xl shadow p-8 text-center max-w-md w-full">
          <h1 className="text-2xl font-bold mb-2">Obrigado! ⭐</h1>
          <p className="text-gray-500">Sua nota foi registrada. Agradecemos o feedback!</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="bg-white rounded-2xl shadow p-8 max-w-md w-full">
        <h1 className="text-2xl font-bold mb-1">Como foi seu atendimento?</h1>
        <p className="text-gray-500 mb-6">Dê uma nota de 1 a 5 estrelas.</p>
        <div className="flex justify-center gap-2 mb-6">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setRating(n)}
              className={`text-4xl transition-transform hover:scale-110 ${n <= rating ? 'text-yellow-400' : 'text-gray-300'}`}
              aria-label={`${n} estrelas`}
            >
              ★
            </button>
          ))}
        </div>
        <textarea
          className="input w-full mb-4"
          rows={3}
          placeholder="Comentário (opcional)"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
        <button type="button" onClick={submit} disabled={status === 'sending'} className="btn btn-primary w-full">
          {status === 'sending' ? 'Enviando...' : 'Enviar avaliação'}
        </button>
      </div>
    </div>
  );
}