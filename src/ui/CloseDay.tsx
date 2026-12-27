import { useEffect, useRef, useState } from 'react';
import { allPresent } from '../model/actions';
import { dayClasses, saveClassNote, type ClassEntry } from '../model/classReport';
import { carried, carryOver, closeDay, dayLists, isClosed, nearClassDay, nextClass } from '../model/closeDay';
import { longDate } from '../model/planner';
import { printSettings, savePrintSettings } from '../model/prints';
import type { Doc } from '../model/types';
import { canDictate, dictate } from '../native';
import { notebookColor } from './Planner';
import { today } from './Attendance';

/** 🏁 Cerrar el día: dos minutos al acabar las clases. Todo se guarda solo, en la planificación y el diario. */
export function CloseDay({ doc, date, onDate, onList, onDone }: {
  doc: Doc; date?: string; onDate: (d: string) => void; onList: (groupId: string, date: string) => void; onDone: () => void;
}) {
  const t = today();
  const d = date ?? (dayClasses(doc, t).length ? t : nearClassDay(doc, t, -1) ?? t);
  const classes = dayClasses(doc, d), lists = dayLists(doc, d);
  const prev = nearClassDay(doc, d, -1), next = nearClassDay(doc, d, 1);
  const noDiary = classes.filter((c) => !c.session?.diary?.trim()).length, noList = lists.filter((l) => !l.done).length;
  const p = printSettings(doc);
  return (
    <div className="panel close-day">
      <div className="toolbar"><div className="navgrp">
        <button disabled={!prev} onClick={() => prev && onDate(prev)} aria-label="Día de clase anterior">◀</button>
        <b className="day-title">{d === t ? 'Hoy, ' : ''}{longDate(d)}</b>
        <button disabled={!next || next > t} onClick={() => next && onDate(next)} aria-label="Día de clase siguiente">▶</button>
      </div></div>
      {!classes.length && <p className="hint">Ese día no tienes clases en el horario.</p>}
      {lists.map((l) => (
        <div key={l.group.id} className="card cd-list">
          <b>{l.done ? '✅' : '⬜'} Lista de {l.group.name}</b>
          {l.done ? <span>{l.missing ? `${l.missing} ${l.missing === 1 ? 'falta' : 'faltas'}` : 'No faltó nadie'}</span> : <span>Sin pasar</span>}
          <span className="spacer" />
          {!l.done && <button onClick={() => allPresent(l.group.id, d)}>Han venido todos</button>}
          <button className={l.done ? '' : 'primary'} onClick={() => onList(l.group.id, d)}>{l.done ? 'Ver' : 'Pasar lista'}</button>
        </div>
      ))}
      {classes.map((c) => <ClassCard key={d + c.periodId} doc={doc} date={d} c={c} />)}
      {classes.length > 0 && <div className="cd-end">
        <span>{noDiary || noList
          ? `Falta: ${[noList && 'pasar lista', noDiary && `el diario de ${noDiary} ${noDiary === 1 ? 'clase' : 'clases'}`].filter(Boolean).join(' y ')}.`
          : 'Todo apuntado. 🎉'}</span>
        <button className="primary" onClick={() => { closeDay(d, t); onDone(); }}>{isClosed(doc, d) ? '✓ Día cerrado' : '🏁 Cerrar el día'}</button>
      </div>}
      <label className="cd-at"><input type="checkbox" checked={p.clases !== false} onChange={(e) => savePrintSettings({ ...p, clases: e.target.checked })} /> 🔔 Avisarme en el móvil los días de clase a las{' '}
        <input type="time" key={p.clasesAt} defaultValue={p.clasesAt || '14:00'} disabled={p.clases === false} aria-label="Hora del aviso"
          onBlur={(e) => e.target.value && e.target.value !== p.clasesAt && savePrintSettings({ ...p, clasesAt: e.target.value })} /></label>
    </div>
  );
}

function ClassCard({ doc, date, c }: { doc: Doc; date: string; c: ClassEntry }) {
  const s = c.session, t = today();
  const next = nextClass(doc, date, c), left = carried(doc, date, c);
  const [open, setOpen] = useState(false);
  const save = (data: Parameters<typeof saveClassNote>[3]) => saveClassNote(date, c.periodId, c.notebookId, data, t);
  const planned = [s?.title, s?.plan].filter((x) => x?.trim()).join(' · ');
  return (
    <div className="card cd-class" style={{ borderLeftColor: notebookColor(doc, c.notebookId) }}>
      <h3>{s?.diary?.trim() ? '✅' : '⬜'} {c.label} <small>{c.time}</small></h3>
      {planned && <p className="cd-plan"><small>Previsto:</small> {planned}
        {!s?.diary?.trim() && <button className="link" onClick={() => save({ diary: `Hecho lo previsto: ${planned}` })}>✓ Hecho tal cual</button>}</p>}
      <Field label="Qué se hizo" rows={2} value={s?.diary ?? ''} placeholder="Qué se hizo, cómo fue, qué costó…" onSave={(v) => save({ diary: v })} />
      <Field label="Deberes" rows={1} value={s?.homework ?? ''} placeholder="Ninguno" onSave={(v) => save({ homework: v })} />
      {next && (open || left
        ? <Field label={`No dio tiempo: pasa a la clase del ${longDate(next.date)}`} rows={1} value={left} autoFocus={open && !left} placeholder="p. ej. ejercicios 4 y 5 de la pág. 52" onSave={(v) => { carryOver(date, c, v); setOpen(false); }} />
        : <button className="link" onClick={() => setOpen(true)}>↪ No dio tiempo a algo…</button>)}
    </div>
  );
}

function Field({ label, value, rows, placeholder, autoFocus, onSave }: {
  label: string; value: string; rows: number; placeholder?: string; autoFocus?: boolean; onSave: (v: string) => void;
}) {
  const [v, setV] = useState(value);
  const now = useRef(v); now.current = v;
  const saved = useRef(value);
  const [hearing, setHearing] = useState(false);
  const [err, setErr] = useState('');
  // Si cambia desde fuera (sincronización, deshacer) y no se está escribiendo otra cosa, se ve lo nuevo.
  useEffect(() => { if (now.current === saved.current) setV(value); saved.current = value; }, [value]);
  const put = (x: string) => { if (x !== saved.current) onSave(x); };
  const hear = async () => {
    setHearing(true); setErr('');
    try {
      const said = (await dictate()).trim();
      if (said) {
        const cur = now.current.trim();
        const x = (cur ? `${cur}${/[.!?…]$/.test(cur) ? ' ' : '. '}` : '') + said[0].toUpperCase() + said.slice(1);
        setV(x); put(x);
      }
    } catch { setErr('No puedo usar el micrófono aquí. Escríbelo o usa el 🎤 del teclado.'); }
    setHearing(false);
  };
  return (
    <div className="cd-field">
      <label><span>{label}</span>
        <textarea rows={Math.max(rows, Math.min(6, Math.ceil(v.length / 70)))} value={v} placeholder={placeholder} autoFocus={autoFocus} onChange={(e) => setV(e.target.value)} onBlur={() => put(v)} /></label>
      {canDictate() && <button className={hearing ? 'cd-mic on' : 'cd-mic'} disabled={hearing} onClick={hear} aria-label={`Dictar: ${label}`} title="Dictar">🎤</button>}
      {err && <small className="cd-err">{err}</small>}
    </div>
  );
}
