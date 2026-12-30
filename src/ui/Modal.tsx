import { useEffect, useRef, type ReactNode } from 'react';

export function Modal({ title, onClose, children, actions, wide, top }: {
  title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean; top?: boolean;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className={top ? 'modal-bg on-top' : 'modal-bg'} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-label={title}>
        <h3>{title}</h3>
        <div className="modal-body">{children}</div>
        <div className="modal-actions">{actions ?? <button onClick={onClose}>Cerrar</button>}</div>
      </div>
    </div>
  );
}

/** Diálogo de texto (sustituye a window.prompt, que no va bien en Android). */
export function PromptModal({ title, label, initial = '', multiline, onOk, onClose, okLabel = 'Aceptar', extra }: {
  title: string; label?: string; initial?: string; multiline?: boolean; okLabel?: string;
  onOk: (v: string) => void; onClose: () => void; extra?: ReactNode;
}) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const ok = () => { onOk(ref.current?.value ?? ''); onClose(); };
  return (
    <Modal title={title} onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={ok}>{okLabel}</button>
    </>}>
      <label className="field">
        {label && <span>{label}</span>}
        {multiline
          ? <textarea ref={ref} defaultValue={initial} rows={3} onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && ok()} />
          : <input ref={ref} defaultValue={initial} onKeyDown={(e) => e.key === 'Enter' && ok()} />}
      </label>
      {extra}
    </Modal>
  );
}
