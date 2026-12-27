import { useEffect, useRef, useState } from 'react';
import {
  absentOn, cleanSeating, fillSeats, makeTeams, pickRandom, placeStudent, saveSeating, seatingOf, seatKey, studentsIn,
  toggleGap, unseat, unseated,
} from '../model/seating';
import { addAnnotation, annotationCounts } from '../model/student';
import type { Doc, Seating, Student } from '../model/types';
import { today } from './Attendance';
import { ask } from './dialogs';
import { Modal } from './Modal';
import { openStudent } from './StudentFile';

const short = (s: Student) => `${s.firstName} ${s.lastName.split(' ')[0]?.[0] ?? ''}.`;
const initials = (s: Student) => `${s.firstName[0] ?? ''}${s.lastName[0] ?? ''}`;

export function ClassroomPlan({ doc, groupId }: { doc: Doc; groupId: string }) {
  const plan = cleanSeating(doc, groupId, seatingOf(doc, groupId));
  const [mode, setMode] = useState<'use' | 'edit'>(() => (Object.keys(plan.seats).length ? 'use' : 'edit'));
  const [sel, setSel] = useState<string | null>(null); // alumno seleccionado para colocar
  const [menu, setMenu] = useState<string | null>(null); // alumno con menú rápido
  const [picker, setPicker] = useState(false);
  const [teams, setTeams] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const counts = annotationCounts(doc, groupId);
  const absent = new Set(absentOn(doc, groupId, today()));
  const free = unseated(doc, groupId, plan);
  const save = (s: Seating, label?: string) => saveSeating(groupId, s, label);
  const gaps = new Set(plan.gaps ?? []);

  const clickSeat = (k: string) => {
    const id = plan.seats[k];
    if (mode === 'use') { if (id) setMenu(id); return; }
    if (sel) { save(placeStudent(plan, sel, k), 'Colocar alumno'); setSel(null); return; }
    if (id) setSel(id);
    else save(toggleGap(plan, k), 'Pasillo / pupitre');
  };

  return (
    <div className="panel plan">
      <div className="toolbar">
        <div className="seg">
          <button className={mode === 'use' ? 'on' : ''} onClick={() => { setMode('use'); setSel(null); }}>En clase</button>
          <button className={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')}>Colocar</button>
        </div>
        <button className="primary" onClick={() => setPicker(true)}>🎲 Alumno al azar</button>
        <button onClick={() => setTeams(true)}>👥 Hacer equipos</button>
        {mode === 'edit' && <>
          <label className="inline">Filas <input type="number" min={1} max={12} value={plan.rows}
            onChange={(e) => save(cleanSeating(doc, groupId, { ...plan, rows: Math.max(1, Math.min(12, +e.target.value || 1)) }), 'Tamaño del plano')} /></label>
          <label className="inline">Columnas <input type="number" min={1} max={12} value={plan.cols}
            onChange={(e) => save(cleanSeating(doc, groupId, { ...plan, cols: Math.max(1, Math.min(12, +e.target.value || 1)) }), 'Tamaño del plano')} /></label>
          <button onClick={() => save(fillSeats(doc, groupId, plan, 'list'), 'Sentar por lista')}>Por lista</button>
          <button onClick={() => save(fillSeats(doc, groupId, plan, 'alpha'), 'Sentar por apellidos')}>Por apellidos</button>
          <button onClick={() => ask('¿Repartir los sitios al azar? Se puede deshacer.').then((ok) => ok && save(fillSeats(doc, groupId, plan, 'random'), 'Sentar al azar'))}>Al azar</button>
          <button onClick={() => ask('¿Vaciar el plano?').then((ok) => ok && save({ ...plan, seats: {} }, 'Vaciar plano'))}>Vaciar</button>
        </>}
      </div>
      <p className="hint">
        {mode === 'edit'
          ? (sel ? `Toca el pupitre donde va ${short(studentsIn(doc, groupId).find((s) => s.id === sel)!)} (si está ocupado, se intercambian).`
            : 'Toca un alumno (de la lista o del plano) y luego su pupitre. Un pupitre vacío se convierte en pasillo y al revés.')
          : 'Toca un alumno para anotar 👍 / 👎 o abrir su ficha. Los ausentes de hoy salen en gris.'}
      </p>
      <div className="plan-board">
        <div className="teacher-desk">Pizarra · mesa del profesor</div>
        <div className="plan-grid" style={{ gridTemplateColumns: `repeat(${plan.cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: plan.rows }, (_, r) => Array.from({ length: plan.cols }, (_, c) => {
            const k = seatKey(r, c);
            const s = plan.seats[k] ? doc.students[plan.seats[k]] : undefined;
            if (gaps.has(k)) return <div key={k} className={`seat gap ${mode === 'edit' ? 'editable' : ''}`} onClick={() => mode === 'edit' && !sel && save(toggleGap(plan, k), 'Pasillo / pupitre')} />;
            const cnt = s && counts[s.id];
            return (
              <button key={k} className={['seat', s ? 'full' : 'empty', s && sel === s.id ? 'sel' : '', s && absent.has(s.id) ? 'absent' : '', s && highlight === s.id ? 'hl' : ''].join(' ')}
                onClick={() => clickSeat(k)}>
                {s ? <>
                  {s.photo ? <img src={s.photo} alt="" className="seat-photo" /> : <span className="seat-ini">{initials(s)}</span>}
                  <span className="seat-name">{s.num ? <small>{s.num}. </small> : null}{s.firstName}<small> {s.lastName.split(' ')[0]?.[0]}.</small></span>
                  {cnt && (cnt.pos || cnt.neg) ? <span className="seat-cnt"><b className="p">{cnt.pos || ''}</b><b className="n">{cnt.neg || ''}</b></span> : null}
                </> : mode === 'edit' ? <span className="hint">+</span> : null}
              </button>
            );
          }))}
        </div>
      </div>
      {mode === 'edit' && (
        <div className="unseated">
          <b>Sin sitio ({free.length}):</b>
          {free.map((s) => <button key={s.id} className={sel === s.id ? 'chip on' : 'chip'} onClick={() => setSel(sel === s.id ? null : s.id)}>{short(s)}</button>)}
          {sel && plan && Object.values(plan.seats).includes(sel) && <button className="chip" onClick={() => { save(unseat(plan, sel), 'Quitar del plano'); setSel(null); }}>Quitar del plano</button>}
          {!free.length && <span className="hint">Todos tienen sitio.</span>}
        </div>
      )}
      {menu && <QuickMenu doc={doc} studentId={menu} onClose={() => setMenu(null)} />}
      {picker && <RandomPicker doc={doc} groupId={groupId} onClose={() => { setPicker(false); setHighlight(null); }} onPick={setHighlight} />}
      {teams && <Teams doc={doc} groupId={groupId} onClose={() => setTeams(false)} />}
    </div>
  );
}

function QuickMenu({ doc, studentId, onClose }: { doc: Doc; studentId: string; onClose: () => void }) {
  const s = doc.students[studentId];
  const [text, setText] = useState('');
  const add = (kind: 'positivo' | 'negativo') => {
    addAnnotation({ studentId, date: today(), kind, text: text.trim() || (kind === 'positivo' ? 'Positivo' : 'Negativo') });
    onClose();
  };
  return (
    <Modal title={`${s.firstName} ${s.lastName}`} onClose={onClose} actions={<>
      <button onClick={() => { onClose(); openStudent(studentId); }}>Ver ficha</button>
      <span className="spacer" />
      <button onClick={onClose}>Cerrar</button>
    </>}>
      <input placeholder="Motivo (opcional)" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      <div className="row big-btns">
        <button className="pos" onClick={() => add('positivo')}>👍 Positivo</button>
        <button className="neg" onClick={() => add('negativo')}>👎 Negativo</button>
      </div>
    </Modal>
  );
}

const roundKey = (g: string) => `cuaderno-azar-${g}`;
const loadRound = (g: string): string[] => { try { return JSON.parse(localStorage.getItem(roundKey(g)) ?? '[]'); } catch { return []; } };
const saveRound = (g: string, d: string[]) => { try { localStorage.setItem(roundKey(g), JSON.stringify(d)); } catch { /* sin almacenamiento */ } };

export function RandomPicker({ doc, groupId, onClose, onPick, simple }: { doc: Doc; groupId: string; simple?: boolean; onClose: () => void; onPick?: (id: string | null) => void }) {
  const list = studentsIn(doc, groupId);
  const [skipAbsent, setSkipAbsent] = useState(true);
  const [noRepeat, setNoRepeat] = useState(true);
  const [done, setDone] = useState<string[]>(() => loadRound(groupId));
  const [shown, setShown] = useState<Student | null>(null);
  const [rolling, setRolling] = useState(false);
  const [msg, setMsg] = useState('');
  const timer = useRef<number>();
  useEffect(() => () => window.clearInterval(timer.current), []);
  const skip = skipAbsent ? absentOn(doc, groupId, today()) : [];

  const roll = () => {
    if (rolling || !list.length) return;
    const r = pickRandom(list, noRepeat ? done : [], skip);
    if (!r.student) { setMsg('No hay alumnos disponibles.'); return; }
    setMsg(r.newRound ? 'Ya habían salido todos: empieza una ronda nueva.' : '');
    setRolling(true);
    let i = 0;
    const pool = list.filter((s) => !skip.includes(s.id));
    timer.current = window.setInterval(() => {
      setShown(pool[Math.floor(Math.random() * pool.length)]);
      if (++i >= 14) {
        window.clearInterval(timer.current);
        setShown(r.student); setRolling(false); onPick?.(r.student!.id);
        if (noRepeat) { setDone(r.done); saveRound(groupId, r.done); }
      }
    }, 70);
  };
  const reset = () => { setDone([]); saveRound(groupId, []); setShown(null); onPick?.(null); setMsg('Ronda reiniciada.'); };
  const left = list.filter((s) => !skip.includes(s.id) && !done.includes(s.id)).length;

  return (
    <Modal title="Alumno al azar" onClose={onClose} actions={<>
      {noRepeat && <button onClick={reset}>Reiniciar ronda</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cerrar</button>
      <button className="primary" autoFocus onClick={roll} disabled={rolling}>{shown ? 'Otro' : '🎲 Sacar'}</button>
    </>}>
      <div className={`rnd ${rolling ? 'rolling' : ''}`}>
        {shown ? <>
          {shown.photo ? <img src={shown.photo} alt="" className="avatar big" /> : <span className="rnd-ini">{initials(shown)}</span>}
          <div className="rnd-name">{shown.firstName} <span>{simple ? `${shown.lastName[0] ?? ''}.` : shown.lastName}</span></div>
        </> : <div className="hint">Pulsa «Sacar»</div>}
      </div>
      {shown && !rolling && !simple && (
        <div className="row big-btns">
          <button className="pos" onClick={() => { addAnnotation({ studentId: shown.id, date: today(), kind: 'positivo', text: 'Positivo (salió al azar)' }); setMsg(`Anotado 👍 a ${shown.firstName}.`); }}>👍</button>
          <button className="neg" onClick={() => { addAnnotation({ studentId: shown.id, date: today(), kind: 'negativo', text: 'Negativo (salió al azar)' }); setMsg(`Anotado 👎 a ${shown.firstName}.`); }}>👎</button>
          <button onClick={() => openStudent(shown.id)}>Ficha</button>
        </div>
      )}
      {msg && <p className="hint">{msg}</p>}
      <label className="check"><input type="checkbox" checked={noRepeat} onChange={(e) => setNoRepeat(e.target.checked)} /> No repetir hasta que salgan todos {noRepeat && <small className="hint">(quedan {left})</small>}</label>
      <label className="check"><input type="checkbox" checked={skipAbsent} onChange={(e) => setSkipAbsent(e.target.checked)} /> Saltar a los que hoy tienen falta</label>
    </Modal>
  );
}

export function Teams({ doc, groupId, onClose, simple }: { doc: Doc; groupId: string; simple?: boolean; onClose: () => void }) {
  const [size, setSize] = useState(4);
  const [skipAbsent, setSkipAbsent] = useState(true);
  const make = () => {
    const skip = skipAbsent ? absentOn(doc, groupId, today()) : [];
    return makeTeams(studentsIn(doc, groupId).filter((s) => !skip.includes(s.id)), size);
  };
  const [teams, setTeams] = useState<Student[][]>(make);
  return (
    <Modal wide title="Equipos al azar" onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cerrar</button>
      <button className="primary" onClick={() => setTeams(make())}>🎲 Otra vez</button>
    </>}>
      <div className="row">
        <label className="inline">Alumnos por equipo <input type="number" min={2} max={10} value={size} onChange={(e) => setSize(Math.max(2, Math.min(10, +e.target.value || 2)))} /></label>
        <label className="check"><input type="checkbox" checked={skipAbsent} onChange={(e) => setSkipAbsent(e.target.checked)} /> Sin los ausentes de hoy</label>
      </div>
      <div className="teams">
        {teams.map((t, i) => (
          <div key={i} className="team"><b>Equipo {i + 1}</b>{t.map((s) => <div key={s.id}>{s.firstName} {simple ? `${s.lastName[0] ?? ''}.` : s.lastName}</div>)}</div>
        ))}
      </div>
    </Modal>
  );
}
