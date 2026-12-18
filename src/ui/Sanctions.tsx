import { useState } from 'react';
import { live } from '../model/grading';
import {
  SANCTION_PRESETS, addSanction, isDone, nextSchoolDays, removeSanction, sanctionsOn, sanctionsPending, setSanctionDone,
} from '../model/sanctions';
import type { Doc, Sanction } from '../model/types';
import { today } from './Attendance';
import { ask } from './dialogs';
import { fullName } from './Grid';
import { Modal } from './Modal';
import { openStudent } from './StudentFile';

const dmy = (d: string) => d.split('-').reverse().join('/');
const weekday = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'numeric' });

/** Fila de un castigo con su casilla de «cumplido». */
function Row({ doc, s, showDate, showGroup }: { doc: Doc; s: Sanction; showDate?: boolean; showGroup?: boolean }) {
  const st = doc.students[s.studentId];
  const done = isDone(doc, s);
  return (
    <li className={`sanction${done ? ' done' : ''}`}>
      <label className="check">
        <input type="checkbox" checked={done} onChange={(e) => setSanctionDone(s.id, e.target.checked, today())} />
        <b>{st ? fullName(st) : '¿?'}</b>
      </label>
      <span className="tag red">⛔ {s.what}</span>
      {showDate && <span className="hint">{dmy(s.date)}</span>}
      {showGroup && <span className="hint">{doc.groups[s.groupId]?.name}</span>}
      {s.reason && <span className="hint">· {s.reason}</span>}
      <span className="spacer" />
      {st && <button className="small" onClick={() => openStudent(st.id)}>Ficha</button>}
      <button className="small" title="Quitar" onClick={async () => { if (await ask(`¿Quitar el castigo de ${st?.firstName ?? ''} del ${dmy(s.date)}?`)) removeSanction(s.id); }}>✕</button>
    </li>
  );
}

/** Pestaña «⛔ Castigos» del grupo. */
export function SanctionsView({ doc, groupId }: { doc: Doc; groupId: string }) {
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const t = today();
  const [adding, setAdding] = useState(false);
  const all = live(doc.sanctions ?? {}).filter((s) => s.groupId === groupId);
  const todayList = sanctionsOn(doc, t, groupId);
  const pending = sanctionsPending(doc, t, groupId);
  const next = all.filter((s) => s.date > t).sort((a, b) => a.date.localeCompare(b.date));
  const past = all.filter((s) => s.date < t && isDone(doc, s)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  return (
    <div className="panel sanctions">
      <div className="toolbar"><button className="primary" onClick={() => setAdding(true)}>+ Castigo</button>
        <span className="hint">Cada castigo sale como tarea importante de ese día (contador rojo de arriba, widget del móvil), en el recreo del planificador y en la asistencia.</span></div>
      <h4>Hoy · {weekday(t)}</h4>
      {todayList.length ? <ul className="plain">{todayList.map((s) => <Row key={s.id} doc={doc} s={s} />)}</ul> : <p className="hint">Nadie castigado hoy.</p>}
      {pending.length > 0 && <><h4 className="warn">Sin cumplir de días anteriores</h4><ul className="plain">{pending.map((s) => <Row key={s.id} doc={doc} s={s} showDate />)}</ul></>}
      {next.length > 0 && <><h4>Próximos días</h4><ul className="plain">{next.map((s) => <Row key={s.id} doc={doc} s={s} showDate />)}</ul></>}
      {past.length > 0 && <details><summary>Cumplidos ({past.length})</summary><ul className="plain">{past.map((s) => <Row key={s.id} doc={doc} s={s} showDate />)}</ul></details>}
      {adding && <NewSanction groupId={groupId} students={students} onClose={() => setAdding(false)} />}
    </div>
  );
}

function NewSanction({ students, onClose }: { groupId: string; students: Doc['students'][string][]; onClose: () => void }) {
  const t = today();
  const [sel, setSel] = useState<string[]>([]);
  const [what, setWhat] = useState(SANCTION_PRESETS[0]);
  const [reason, setReason] = useState('');
  const [start, setStart] = useState(t);
  const [days, setDays] = useState(1);
  const [phone, setPhone] = useState(true);
  const dates = nextSchoolDays(start, Math.max(1, days));
  const save = () => { addSanction({ studentIds: sel, dates, what, reason, phone }); onClose(); };
  return (
    <Modal title="⛔ Nuevo castigo" onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!sel.length || !what.trim()} onClick={save}>Guardar</button>
    </>}>
      <p className="hint">¿A quién? (puedes marcar varios)</p>
      <div className="row wrap pick-students">
        {students.map((s) => (
          <button key={s.id} className={sel.includes(s.id) ? 'chip on' : 'chip'} onClick={() => setSel(sel.includes(s.id) ? sel.filter((x) => x !== s.id) : [...sel, s.id])}>{s.firstName} {s.lastName.split(' ')[0]}</button>
        ))}
      </div>
      <label className="field"><span>Qué</span><input list="sanction-presets" value={what} onChange={(e) => setWhat(e.target.value)} /></label>
      <datalist id="sanction-presets">{SANCTION_PRESETS.map((x) => <option key={x} value={x} />)}</datalist>
      <div className="row wrap">{SANCTION_PRESETS.map((x) => <button key={x} className={what === x ? 'chip on' : 'chip'} onClick={() => setWhat(x)}>{x}</button>)}</div>
      <label className="field"><span>Motivo (opcional; queda en la ficha)</span><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Pelea en el recreo, no trae los deberes…" /></label>
      <div className="row wrap">
        <label className="field"><span>Desde</span><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="field"><span>Días (lectivos)</span><input type="number" min={1} max={10} value={days} onChange={(e) => setDays(Number(e.target.value) || 1)} /></label>
      </div>
      <div className="row wrap">
        <button className="small" onClick={() => { setStart(t); setDays(1); }}>Hoy</button>
        <button className="small" onClick={() => { const d = new Date(`${t}T12:00:00`); d.setDate(d.getDate() + 1); setStart(nextSchoolDays(d.toISOString().slice(0, 10), 1)[0]); setDays(1); }}>Mañana</button>
      </div>
      <p className="hint">Días: {dates.map((d) => weekday(d)).join(' · ')}</p>
      <label className="check"><input type="checkbox" checked={phone} onChange={(e) => setPhone(e.target.checked)} /> Aviso en el móvil a las 9:00 (Google Calendar)</label>
    </Modal>
  );
}

/** Aviso de los castigados de un día (para el recreo del planificador y la asistencia). */
export function SanctionsLine({ doc, date, groupId, compact }: { doc: Doc; date: string; groupId?: string; compact?: boolean }) {
  const list = sanctionsOn(doc, date, groupId).filter((s) => !isDone(doc, s));
  if (!list.length) return null;
  return (
    <div className={`sanction-line${compact ? ' compact' : ''}`}>
      ⛔ {list.map((s) => {
        const st = doc.students[s.studentId];
        return <span key={s.id} className="tag red" title={s.reason}>{st ? `${st.firstName} ${st.lastName.split(' ')[0]}` : '¿?'}: {s.what.toLowerCase()}{!groupId ? ` (${doc.groups[s.groupId]?.name ?? ''})` : ''}</span>;
      })}
    </div>
  );
}

/** Botón de la barra de arriba: castigados de hoy sin cumplir (todos los grupos). */
export function SanctionChip({ doc }: { doc: Doc }) {
  const [open, setOpen] = useState(false);
  const t = today();
  const list = sanctionsOn(doc, t);
  const left = list.filter((s) => !isDone(doc, s)).length;
  const pend = sanctionsPending(doc, t).length;
  if (!list.length && !pend) return null;
  return <>
    <button className={`todo-chip ${left ? 'red' : ''}`} onClick={() => setOpen(true)} title="Castigados de hoy">⛔ {left || '✓'}{pend ? ` · ${pend} sin cumplir` : ''}</button>
    {open && <Modal title={`⛔ Castigados hoy · ${weekday(t)}`} onClose={() => setOpen(false)}>
      {list.length ? <ul className="plain">{list.map((s) => <Row key={s.id} doc={doc} s={s} showGroup />)}</ul> : <p className="hint">Nadie hoy.</p>}
      {pend > 0 && <><h4 className="warn">Sin cumplir de días anteriores</h4><ul className="plain">{sanctionsPending(doc, t).map((s) => <Row key={s.id} doc={doc} s={s} showDate showGroup />)}</ul></>}
    </Modal>}
  </>;
}
