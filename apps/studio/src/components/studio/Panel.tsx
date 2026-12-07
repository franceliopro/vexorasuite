'use client';
import { ReactNode } from 'react';

export function Panel({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="panel">
      {title && (
        <div className="mb-3 flex items-center justify-between">
          <h2 className="m-0 text-base font-bold">{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}