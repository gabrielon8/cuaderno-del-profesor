import { useState } from 'react';
import { applyAcciones, parseAccionesText } from '../model/claudeActions';
import { claudeGuide } from '../model/claudeGuide';
import { notify } from './dialogs';
import { Modal } from './Modal';

/** Pegar en la app lo que Claude te da en el chat (alumnos, asistencia, tareas…). */
export function PasteOrdersButton({ label = '✦ Pegar lo que te dé Claude' }: { label?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const apply = () => {
    try {
      const acc = parseAccionesText(text);
      const r = applyAcciones(acc);
      setOpen(false); setText(''); setErr('');
      notify([
        r.hecho.length ? `Hecho:\n• ${r.hecho.join('\n• ')}` : 'No se ha cambiado nada.',
        r.problemas.length ? `\nNo he podido:\n• ${r.problemas.join('\n• ')}` : '',
      ].join('\n'));
    } catch (e) { setErr(String((e as Error).message ?? e)); }
  };
  return <>
    <button onClick={() => setOpen(true)}>{label}</button>
    {open && (
      <Modal wide title="✦ Pegar lo que te dé Claude" onClose={() => setOpen(false)} actions={<>
        <span className="spacer" />
        <button onClick={() => setOpen(false)}>Cancelar</button>
        <button className="primary" disabled={!text.trim()} onClick={apply}>Aplicar</button>
      </>}>
        <p className="hint">Cuando en el chat Claude te prepare algo para Mi día (entrenos, citas, compra, gastos…), te dará un bloque de texto. Cópialo entero y pégalo aquí. Si algo no encaja (un nombre que no existe, dos alumnos que se llaman igual), te lo dirá y no lo apuntará.</p>
        <textarea rows={12} value={text} onChange={(e) => { setText(e.target.value); setErr(''); }} placeholder='{"cuaderno-acciones": 1, "acciones": [ … ]}' style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
        {err && <p className="warn">{err}</p>}
        <p className="hint">Se puede deshacer con ↶.</p>
      </Modal>
    )}
  </>;
}

/** «📋 Instrucciones para Claude»: copia lo que hay que pegar al empezar un chat. */
export function ClaudeGuideButton() {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const d = new Date();
  const text = claudeGuide(new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10));
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg('✓ Copiado. Pégalo en el primer mensaje del chat.'); }
    catch { setMsg('No se ha podido copiar solo: selecciona el texto de abajo y cópialo.'); }
  };
  return <>
    <button onClick={() => { setOpen(true); setMsg(''); }}>📋 Instrucciones para Claude</button>
    {open && (
      <Modal wide title="📋 Instrucciones para Claude" onClose={() => setOpen(false)} actions={<>
        <span className="spacer" />
        <button onClick={() => setOpen(false)}>Cerrar</button>
        <button className="primary" onClick={copy}>Copiar</button>
      </>}>
        {msg && <p className="msg">{msg}</p>}
        <textarea readOnly rows={12} value={text} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} onFocus={(e) => e.target.select()} />
      </Modal>
    )}
  </>;
}
