import { useState } from 'react';
import { exercisesText, lastWeight, parseExercises, removeRoutine, routines, saveRoutine, setWeight, weightOn, type Routine } from '../model/rutinas';
import type { Doc } from '../model/types';
import { Modal } from './Modal';

const short = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const goal = (e: Routine['ex'][number]) => `${e.reps ? `${e.series} × ${e.reps}` : ''}${e.rir !== undefined ? ` · RIR ${e.rir}` : ''}`;

/** Los ejercicios de la rutina del día, con el hueco para apuntar el peso y lo que hiciste la última vez. */
export function RoutineSheet({ doc, routine, date }: { doc: Doc; routine: Routine; date: string }) {
  return (
    <div className="midia-routine">
      {routine.ex.map((e) => {
        const last = lastWeight(doc, e.n, date);
        const now = weightOn(doc, date, e.n);
        return (
          <div key={e.n} className="midia-ex">
            <span><b>{e.n}</b><small>{goal(e)}{last ? ` · última ${short(last.date)}: ${last.text}` : ''}</small></span>
            <input key={now} defaultValue={now} placeholder="kg × reps" aria-label={`Peso de ${e.n}`}
              onBlur={(ev) => setWeight(date, e.n, ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()} />
          </div>
        );
      })}
    </div>
  );
}

export function Rutinas({ doc }: { doc: Doc }) {
  const [edit, setEdit] = useState<{ id?: string; name: string; text: string } | null>(null);
  return (
    <section className="card">
      <h3>🏋️ Mis rutinas</h3>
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
    </section>
  );
}
