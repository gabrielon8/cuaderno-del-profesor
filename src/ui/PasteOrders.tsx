import { useState } from 'react';
import { applyAcciones, parseAccionesText } from '../model/claudeActions';
import { claudeGuide } from '../model/claudeGuide';
import type { Doc } from '../model/types';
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
        <p className="hint">Cuando en el chat Claude te prepare algo para el cuaderno (crear un alumno con sus datos, pasar lista, tareas, eventos…), te dará un bloque de texto. Cópialo entero y pégalo aquí. Si algo no encaja (un nombre que no existe, dos alumnos que se llaman igual), te lo dirá y no lo apuntará.</p>
        <textarea rows={12} value={text} onChange={(e) => { setText(e.target.value); setErr(''); }} placeholder='{"cuaderno-acciones": 1, "acciones": [ … ]}' style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
        {err && <p className="warn">{err}</p>}
        <p className="hint">Se puede deshacer con ↶.</p>
      </Modal>
    )}
  </>;
}

/** «📋 Instrucciones para Claude»: copia lo que hay que pegar al empezar un chat con Claude (también el gratis). */
export function ClaudeGuideButton({ doc }: { doc: Doc }) {
  const [open, setOpen] = useState(false);
  const saved = (() => { try { return JSON.parse(localStorage.getItem('cuaderno.instruccionesClaude') ?? '{}'); } catch { return {}; } })();
  const [students, setStudents] = useState<boolean>(saved.students ?? true);
  const [columns, setColumns] = useState<boolean>(saved.columns ?? true);
  const [msg, setMsg] = useState('');
  const d = new Date();
  const today = new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const text = open ? claudeGuide(doc, { students, columns }, today) : '';
  const copy = async () => {
    localStorage.setItem('cuaderno.instruccionesClaude', JSON.stringify({ students, columns }));
    try { await navigator.clipboard.writeText(text); setMsg('✓ Copiado. Ahora ve al chat de Claude, pégalo en el primer mensaje y dile lo que quieres apuntar.'); }
    catch { setMsg('No se ha podido copiar solo: selecciona el texto de abajo, cópialo y pégalo en el chat.'); }
  };
  return <>
    <button onClick={() => { setOpen(true); setMsg(''); }}>📋 Instrucciones para Claude</button>
    {open && (
      <Modal wide title="📋 Instrucciones para Claude" onClose={() => setOpen(false)} actions={<>
        <span className="spacer" />
        <button onClick={() => setOpen(false)}>Cerrar</button>
        <button className="primary" onClick={copy}>Copiar</button>
      </>}>
        <p className="hint">Para hablar con Claude en un chat nuevo (también con Claude gratis): <b>1.</b> pulsa «Copiar»; <b>2.</b> en el chat, pégalo al principio y debajo escribe lo que quieres apuntar («la madre de Baddy no vino el jueves»); <b>3.</b> Claude te dará un bloque de texto: cópialo y pégalo aquí en «✦ Pegar lo que te dé Claude». Cópialo de nuevo cada vez que empieces un chat nuevo: lleva la fecha de hoy.</p>
        <label className="check"><input type="checkbox" checked={students} onChange={(e) => setStudents(e.target.checked)} /> Incluir los <b>nombres de los alumnos</b> (para que Claude escriba bien a quién se refiere)</label>
        <label className="check"><input type="checkbox" checked={columns} onChange={(e) => setColumns(e.target.checked)} /> Incluir las <b>columnas de notas</b> de este trimestre (para apuntar notas de exámenes)</label>
        {students && <p className="hint">🔒 Son datos de tus alumnos: pégalo solo en tu cuenta de Claude, como haces ahora.</p>}
        {msg && <p className="msg">{msg}</p>}
        <textarea readOnly rows={12} value={text} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} onFocus={(e) => e.target.select()} />
      </Modal>
    )}
  </>;
}
