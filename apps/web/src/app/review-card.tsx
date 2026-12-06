'use client';

import { useEffect, useState } from 'react';

type Review = {
  id: string;
  rating: number;
  comment?: string | null;
  status: string;
  createdAt: string;
  contactId?: string | null;
};

/** Card de avaliação (estrelas + auditoria) exibido na ficha do contato. */
export function ReviewCard({ contactId }: { contactId: string }) {
  const [items, setItems] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/backend/reviews', { cache: 'no-store' });
      const body = (await res.json().catch(() => ({}))) as { items?: Review[] };
      const all = Array.isArray(body?.items) ? body.items : [];
      setItems(all.filter((r) => r.contactId === contactId));
    } catch {
      /* ignora */
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactId]);

  async function act(id: string, action: 'approve' | 'reject' | 'invite-google') {
    await fetch(`/api/backend/reviews/${id}/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: action === 'reject' ? JSON.stringify({ reason: '' }) : undefined,
    });
    void load();
  }

  if (loading || items.length === 0) return null;

  return (
    <div className="border-b border-slate-200 p-3 dark:border-slate-700">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Avaliação</p>
      {items.map((r) => (
        <div key={r.id} className="mb-2 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
          <div className="flex items-center gap-1">
            <span className="text-yellow-400">{'★'.repeat(r.rating)}</span>
            <span className="text-slate-400">{'★'.repeat(5 - r.rating)}</span>
            <span className="ml-2 text-[10px] font-bold uppercase text-slate-500">{r.status}</span>
          </div>
          {r.comment && <p className="text-xs text-slate-600 dark:text-slate-300">{r.comment}</p>}
          <div className="mt-1 flex gap-2">
            {r.status === 'PENDING' && (
              <>
                <button type="button" className="text-[11px] font-bold text-green-600" onClick={() => void act(r.id, 'approve')}>Aprovar</button>
                <button type="button" className="text-[11px] font-bold text-red-600" onClick={() => void act(r.id, 'reject')}>Rejeitar</button>
              </>
            )}
            {r.status === 'APPROVED' && (
              <button type="button" className="text-[11px] font-bold text-blue-600" onClick={() => void act(r.id, 'invite-google')}>Convidar no Google</button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}