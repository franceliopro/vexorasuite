'use client';

import { useEffect, useState } from 'react';

type Review = {
  id: string;
  rating: number;
  comment?: string | null;
  contactName?: string | null;
  status: string;
  origin: string;
  createdAt: string;
};

export default function ReviewsPage() {
  const [items, setItems] = useState<Review[]>([]);
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/backend/reviews?status=${status}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Falha ao carregar as avaliações.');
      const body = (await res.json()) as { items?: Review[] };
      setItems(body.items || []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Erro ao carregar.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  async function act(id: string, action: 'approve' | 'reject' | 'invite-google') {
    await fetch(`/api/backend/reviews/${id}/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: action === 'reject' ? JSON.stringify({ reason: '' }) : undefined,
    });
    void load();
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold mb-4">Avaliações — Auditoria</h1>
        <div className="mb-4 flex flex-wrap gap-2">
          {['all', 'PENDING', 'APPROVED', 'REJECTED', 'INVITED'].map((s) => (
            <button key={s} onClick={() => setStatus(s)} className={`btn btn-sm ${status === s ? 'btn-primary' : 'btn-secondary'}`}>
              {s}
            </button>
          ))}
        </div>
        {error && <p className="text-red-600 mb-3">{error}</p>}
        {loading ? (
          <p>Carregando...</p>
        ) : (
          <div className="space-y-3">
            {items.map((r) => (
              <div key={r.id} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-yellow-400">{'★'.repeat(r.rating)}</span>
                    <span className="text-gray-300">{'★'.repeat(5 - r.rating)}</span>
                    <span className="badge badge-gray">{r.status}</span>
                  </div>
                  <p className="font-medium text-gray-900">{r.contactName || 'Cliente'}</p>
                  {r.comment && <p className="text-sm text-gray-500">{r.comment}</p>}
                  <p className="text-xs text-gray-400">
                    {r.origin} · {new Date(r.createdAt).toLocaleString('pt-BR')}
                  </p>
                </div>
                <div className="flex gap-2">
                  {r.status === 'PENDING' && (
                    <>
                      <button className="btn btn-primary btn-sm" onClick={() => act(r.id, 'approve')}>Aprovar</button>
                      <button className="btn btn-danger btn-sm" onClick={() => act(r.id, 'reject')}>Rejeitar</button>
                    </>
                  )}
                  {r.status === 'APPROVED' && (
                    <button className="btn btn-secondary btn-sm" onClick={() => act(r.id, 'invite-google')}>Convidar no Google</button>
                  )}
                </div>
              </div>
            ))}
            {items.length === 0 && <p className="text-gray-400">Nenhuma avaliação encontrada.</p>}
          </div>
        )}
      </div>
    </div>
  );
}