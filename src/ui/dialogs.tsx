import { useSyncExternalStore } from 'react';
import { Modal } from './Modal';

// Confirmaciones y avisos propios: window.confirm/alert no funcionan bien
// en Android (WebView) ni en vistas incrustadas.

type Item = { msg: string; kind: 'ask' | 'note'; resolve: (ok: boolean) => void };
let queue: Item[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

export function ask(msg: string): Promise<boolean> {
  return new Promise((resolve) => { queue = [...queue, { msg, kind: 'ask', resolve }]; emit(); });
}
export function notify(msg: string): void {
  queue = [...queue, { msg, kind: 'note', resolve: () => {} }]; emit();
}

export function DialogHost() {
  const q = useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => queue);
  const cur = q[0];
  if (!cur) return null;
  const done = (ok: boolean) => { cur.resolve(ok); queue = queue.slice(1); emit(); };
  return (
    <Modal top title={cur.kind === 'ask' ? '¿Seguro?' : 'Aviso'} onClose={() => done(false)} actions={
      cur.kind === 'ask'
        ? <><button onClick={() => done(false)}>Cancelar</button><button className="primary" autoFocus onClick={() => done(true)}>Sí, seguir</button></>
        : <button className="primary" autoFocus onClick={() => done(true)}>Entendido</button>
    }>
      <p style={{ whiteSpace: 'pre-line' }}>{cur.msg}</p>
    </Modal>
  );
}
