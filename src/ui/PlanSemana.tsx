import { useMemo, useState } from 'react';
import { dayText } from '../model/entreno';
import { sportInfo, workoutText, workoutsOn } from '../model/midia';
import { acceptPlan, planPrefs, proposeWeek, savePlanPrefs, type PlanItem, type PlanPrefs } from '../model/planSemana';
import { addDays } from '../model/planner';
import type { Doc } from '../model/types';
import { Modal } from './Modal';

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'], NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/** «Proponer mi semana»: días que puede, la propuesta para retocar y «Vale». */
export function PlanSemana({ doc, from, date, onMsg, onClose }: { doc: Doc; from: string; date: string; onMsg: (m: string) => void; onClose: () => void }) {
  const [prefs, setPrefs] = useState<PlanPrefs>(() => planPrefs(doc));
  const plan = useMemo(() => proposeWeek(doc, from, date, prefs), [doc, from, date, prefs]);
  const [mine, setMine] = useState<PlanItem[] | null>(null);
  const items = mine ?? plan.items;
  const change = (p: Partial<PlanPrefs>) => { const next = { ...prefs, ...p }; setPrefs(next); savePlanPrefs(next); setMine(null); };
  const edit = (i: number, x: Partial<PlanItem> | null) => setMine(x ? items.map((y, n) => (n === i ? { ...y, ...x } : y)).sort((a, b) => a.date.localeCompare(b.date)) : items.filter((_, n) => n !== i));
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)), kept = days.flatMap((d) => workoutsOn(doc, d).map((w) => ({ d, w })));
  return (
    <Modal wide title={`✨ Semana del ${dayText(from)}`} onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!items.length} onClick={() => { acceptPlan(items); onMsg(`Semana lista: ${items.length} ${items.length === 1 ? 'entreno puesto' : 'entrenos puestos'}.`); onClose(); }}>Vale, ponla</button></>}>
      <div className="plan-prefs">
        <span>Puedo los</span>
        <div className="midia-chips">{LETTERS.map((l, i) => { const on = prefs.days.includes(i + 1); return <button key={l} className={on ? 'chip on' : 'chip'} aria-pressed={on} aria-label={NAMES[i]} onClick={() => change({ days: on ? prefs.days.filter((d) => d !== i + 1) : [...prefs.days, i + 1] })}>{l}</button>; })}</div>
        <label>Gym <select value={prefs.gym} onChange={(e) => change({ gym: Number(e.target.value) })}>{[0, 1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Correr <select value={prefs.run} onChange={(e) => change({ run: Number(e.target.value) })}>{[0, 1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select></label>
      </div>
      {plan.soft && <p className="yo-forgot">🌙 {plan.soft}</p>}
      {!items.length && <p>{kept.length ? 'Ya tienes la semana puesta: no hace falta añadir nada.' : 'Elige algún día para entrenar.'}</p>}
      {items.map((x, i) => (
        <div key={`${x.date}-${x.sport}-${i}`} className="plan-row">
          <select aria-label={`Día de ${x.title || sportInfo(x.sport).label}`} value={x.date} onChange={(e) => edit(i, { date: e.target.value })}>{days.filter((d) => d >= date).map((d) => <option key={d} value={d}>{dayText(d)}</option>)}</select>
          <span className="grow"><b>{sportInfo(x.sport).icon} {[workoutText(x).label, workoutText(x).extra].filter(Boolean).join(' · ')}</b>{x.detail && <small>{x.detail}</small>}</span>
          <button className="midia-ico" aria-label="Quitar" onClick={() => edit(i, null)}>×</button>
        </div>))}
      {kept.length > 0 && <p className="hint">Ya puesto: {kept.map(({ d, w }) => `${dayText(d)}, ${workoutText(w).extra || workoutText(w).label}`).join(' · ')}.</p>}
      {plan.ups.length > 0 && <p><b>📈 Toca subir peso:</b> {plan.ups.join(' · ')}</p>}
      {plan.notes.map((n) => <p key={n} className="hint">{n}</p>)}
      <label className="plan-bell"><input type="checkbox" checked={prefs.notify} onChange={(e) => change({ notify: e.target.checked })} /> Avisarme el domingo a las <input type="time" value={prefs.at} aria-label="Hora del aviso" onChange={(e) => e.target.value && change({ at: e.target.value })} /></label>
    </Modal>
  );
}
