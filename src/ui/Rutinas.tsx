import { useEffect, useState } from 'react';
import { restFor, similar } from '../model/ejercicios';
import { restAlert } from '../native';
import {
  exercisesOn, exercisesText, lastWeight, parseExercises, progress, removeRoutine, routines, saveRoutine, setSet, setsOn, swapExercise, type Routine,
} from '../model/rutinas';
import type { Doc } from '../model/types';
import { liftText, recordOn } from '../model/entreno';
import { nextWeight } from '../model/planSemana';
import { Fold } from './Fold';
import { Modal } from './Modal';

const short = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const goal = (e: Routine['ex'][number]) => `${e.reps ? `${e.series} × ${e.reps}` : ''}${e.rir !== undefined ? ` · RIR ${e.rir}` : ''}`;

// ---------- Cronómetro de descanso ----------
// Se guarda la hora a la que termina, así no se descuadra al apagar la pantalla o cambiar de apartado.

interface Rest { end: number; exercise: string }
let rest: Rest | null = null;
const watchers = new Set<() => void>();
function setRest(next: Rest | null) {
  rest = next;
  restAlert(next?.end ?? 0, next?.exercise);
  watchers.forEach((w) => w());
}
const startRest = (exercise: string) => setRest({ end: Date.now() + restFor(exercise) * 1000, exercise });
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function RestBar() {
  const [, tick] = useState(0);
  useEffect(() => {
    const w = () => tick((n) => n + 1);
    watchers.add(w);
    let buzzed = 0;
    const id = window.setInterval(() => {
      if (!rest) return;
      if (Date.now() >= rest.end && buzzed !== rest.end) { buzzed = rest.end; navigator.vibrate?.([300, 150, 300]); }
      w();
    }, 500);
    return () => { watchers.delete(w); window.clearInterval(id); };
  }, []);
  if (!rest) return null;
  const left = Math.max(0, Math.ceil((rest.end - Date.now()) / 1000));
  return (
    <div className={left ? 'midia-rest' : 'midia-rest done'} role="timer">
      <b>{left ? mmss(left) : '¡Siguiente serie!'}</b>
      <span>{rest.exercise}</span>
      <button onClick={() => setRest({ ...rest!, end: Math.max(Date.now(), rest!.end) + 30_000 })}>+30 s</button>
      <button onClick={() => setRest(null)}>Cerrar</button>
    </div>
  );
}

// ---------- La hoja del día ----------

function Chart({ points }: { points: { date: string; kg: number; text: string }[] }) {
  const min = Math.min(...points.map((p) => p.kg)), max = Math.max(...points.map((p) => p.kg));
  const x = (i: number) => (points.length > 1 ? 12 + (i * 276) / (points.length - 1) : 150);
  const y = (kg: number) => (max === min ? 50 : 82 - ((kg - min) / (max - min)) * 64);
  return (
    <svg className="midia-chart" viewBox="0 0 300 100" role="img" aria-label="Kilos en cada día">
      <polyline fill="none" stroke="#2f6f5e" strokeWidth="2.5" points={points.map((p, i) => `${x(i)},${y(p.kg)}`).join(' ')} />
      {points.map((p, i) => <circle key={p.date} cx={x(i)} cy={y(p.kg)} r="4" fill="#2f6f5e"><title>{short(p.date)}: {p.text}</title></circle>)}
    </svg>
  );
}

/** Los ejercicios de la rutina del día, con el hueco para apuntar el peso y lo que hiciste la última vez. */
export function RoutineSheet({ doc, routine, date }: { doc: Doc; routine: Routine; date: string }) {
  const [graph, setGraph] = useState('');
  const [swap, setSwap] = useState<{ orig: string; n: string } | null>(null);
  const [other, setOther] = useState('');
  const [always, setAlways] = useState(false);
  const [extra, setExtra] = useState<Record<string, number>>({});
  const choose = (next: string) => { swapExercise(routine, swap!.orig, next, date, always); setSwap(null); setOther(''); setAlways(false); };
  const points = graph ? progress(doc, graph).slice(-20) : [];
  return (
    <div className="midia-routine">
      {exercisesOn(doc, routine, date).map((e) => {
        const last = lastWeight(doc, e.n, date);
        const sets = setsOn(doc, date, e.n);
        const next = nextWeight(doc, e, date);
        const record = sets.length ? recordOn(doc, date, e.n) : null;
        const count = Math.max(e.series, sets.length, extra[e.orig] ?? 0);
        return (
          <div key={e.orig} className="midia-ex">
            <span>
              <b>{e.n}</b>
              <small>{goal(e)}{last ? ` · última ${short(last.date)}: ${last.text.split('·').map((x) => x.trim()).filter(Boolean).join(' · ')}` : ''}</small>
              {next && !sets.length && <span className={next.up ? 'yo-up' : 'yo-same'}>{next.up ? `📈 Hoy, sube a ${next.kg.toLocaleString('es-ES')} kg` : `Hoy, repite ${next.kg.toLocaleString('es-ES')} kg`}</span>}
              {record && <span className="yo-record" role="status">🏆 ¡Récord! {liftText(record)}</span>}
              <span className="midia-ex-tools">
                <button className="link" onClick={() => startRest(e.n)}>⏱ Descanso</button>
                <button className="link" onClick={() => setGraph(e.n)}>📈 Progreso</button>
                <button className="link" onClick={() => setSwap({ orig: e.orig, n: e.n })}>🔁 Cambiar</button>
              </span>
            </span>
            <div className="midia-sets">
              {Array.from({ length: count }, (_, n) => (
                <label key={`${e.n}-${n}-${sets[n] ?? ''}`}>
                  <small>Serie {n + 1}</small>
                  <input defaultValue={sets[n] ?? ''} placeholder="kg × reps" aria-label={`Serie ${n + 1} de ${e.n}`}
                    onBlur={(ev) => { const v = ev.target.value.trim(); if (v !== (sets[n] ?? '')) { setSet(date, e.n, n, v); if (v) startRest(e.n); } }}
                    onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()} />
                </label>
              ))}
              <button type="button" aria-label={`Añadir serie de ${e.n}`} onClick={() => setExtra({ ...extra, [e.orig]: count + 1 })}>+ serie</button>
            </div>
          </div>
        );
      })}
      {graph && (
        <Modal title={graph} onClose={() => setGraph('')} actions={<button onClick={() => setGraph('')}>Cerrar</button>}>
          {points.length ? <>
            <Chart points={points} />
            {[...points].reverse().slice(0, 8).map((p) => <div key={p.date} className="midia-row"><span className="when">{short(p.date)}</span><span className="grow">{p.text}</span></div>)}
          </> : <p className="hint">Aún no hay pesos apuntados de este ejercicio.</p>}
        </Modal>
      )}
      {swap && (
        <Modal title={`Cambiar «${swap.n}»`} onClose={() => setSwap(null)} actions={<button onClick={() => setSwap(null)}>Cancelar</button>}>
          <label><input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} /> Cambiarlo para siempre en la rutina (si no, solo ese día)</label>
          {swap.n !== swap.orig && <button onClick={() => choose(swap.orig)}>↩ Volver a «{swap.orig}»</button>}
          <div className="midia-options">
            {similar(swap.n).map((n) => <button key={n} onClick={() => choose(n)}>{n}</button>)}
          </div>
          {!similar(swap.n).length && <p className="hint">No tengo parecidos de este. Escríbelo abajo.</p>}
          <div className="midia-form">
            <input value={other} placeholder="Otro ejercicio" onChange={(e) => setOther(e.target.value)} />
            <button onClick={() => other.trim() && choose(other)}>Usar</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** La hoja plegable: se cierra con un botón (y sola al marcar el entreno como hecho). Se recuerda en este móvil. */
export function RoutineBox({ doc, routine, date, done }: { doc: Doc; routine: Routine; date: string; done?: boolean }) {
  const key = `rutina-${date}-${routine.id}-${done ? 'hecha' : ''}`;
  const [, redraw] = useState(0);
  const saved = localStorage.getItem('rutina-abierta');
  const [savedKey, savedValue] = saved?.split('=') ?? [];
  const open = savedKey === key ? savedValue === '1' : !done;
  const toggle = () => { localStorage.setItem('rutina-abierta', `${key}=${open ? 0 : 1}`); redraw((n) => n + 1); };
  if (!open) return <button type="button" className="midia-fold" aria-expanded="false" onClick={toggle}>▼ Ver ejercicios ({routine.ex.length})</button>;
  const close = <button type="button" className="midia-fold" aria-expanded="true" onClick={toggle}>▲ Cerrar ejercicios</button>;
  return <>{close}<RoutineSheet doc={doc} routine={routine} date={date} />{close}</>;
}

export function Rutinas({ doc }: { doc: Doc }) {
  const [edit, setEdit] = useState<{ id?: string; name: string; text: string } | null>(null);
  return (
    <Fold id="rutinas" className="c-train wide" title="🏋️ Mis rutinas">
      {routines(doc).map((r) => (
        <button key={r.id} className="midia-row as-btn" onClick={() => setEdit({ id: r.id, name: r.name, text: exercisesText(r.ex) })}>
          <span className="grow">{r.name}</span><small>{r.ex.length} ejercicios</small>
        </button>
      ))}
      <button className="link" onClick={() => setEdit({ name: '', text: '' })}>+ Nueva rutina</button>
      {edit && (
        <Modal title="Rutina" onClose={() => setEdit(null)} actions={<>
          {edit.id && <button onClick={() => { if (window.confirm(`¿Borrar la rutina «${edit.name}»?`)) { removeRoutine(edit.id!); setEdit(null); } }}>Borrar</button>}
          <button onClick={() => setEdit(null)}>Cancelar</button>
          <button className="primary" onClick={() => {
            const ex = parseExercises(edit.text);
            if (!edit.name.trim() || !ex.length) return;
            saveRoutine(edit.name, ex);
            const old = routines(doc).find((r) => r.id === edit.id);
            if (old && old.name !== edit.name.trim()) removeRoutine(old.id);
            setEdit(null);
          }}>Guardar</button>
        </>}>
          <label>Nombre <input value={edit.name} placeholder="Full body A" onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
          <label>Un ejercicio por línea <textarea rows={10} value={edit.text} placeholder={'Jalón neutro 2x6-8 RIR1\nPrensa 2x7-9 RIR1'} onChange={(e) => setEdit({ ...edit, text: e.target.value })} /></label>
        </Modal>
      )}
    </Fold>
  );
}
