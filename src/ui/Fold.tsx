import { useEffect, useState, type ReactNode } from 'react';

const KEY = 'midia-plegado';
const read = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };

/** Una tarjeta de «Mi día» que se abre y se cierra tocando el título. Se recuerda en este dispositivo. */
export function Fold({ id, title, color, extra, className = '', closed = false, children }: { id: string; title: ReactNode; color?: string; extra?: ReactNode; className?: string; closed?: boolean; children: ReactNode }) {
  const [shut, setShut] = useState(() => read()[id] ?? closed);
  const put = (v: boolean) => { localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: v })); setShut(v); };
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent<{ id?: string; shut: boolean }>).detail; if (!d.id || d.id === id) put(d.shut); };
    window.addEventListener('midia-plegar', f); return () => window.removeEventListener('midia-plegar', f);
  }, [id]);
  return (
    <section className={`card ${className}${shut ? ' shut' : ''}`} data-fold={id}>
      <h3><button className="fold-h" aria-expanded={!shut} onClick={() => put(!shut)}>{color && <i style={{ background: color }} />}<span>{title}</span><b aria-hidden="true">▾</b></button>{!shut && extra}</h3>
      {!shut && children}
    </section>
  );
}
/** Abre o cierra una tarjeta (o todas, sin `id`). */
export const foldAll = (shut: boolean, id?: string) => window.dispatchEvent(new CustomEvent('midia-plegar', { detail: { id, shut } }));
