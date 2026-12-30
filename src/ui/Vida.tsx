import { useState } from 'react';
import type { Doc } from '../model/types';
import { addBirthday, addHabit, birthdays, dayRings, habitProgress, habits, isTraining, timesOn, setTimes, type Period, removeBirthday, removeHabit, streak } from '../model/vida';
import { Fold } from './Fold';
import { today } from './Attendance';

const short = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

function Ring({ label, value, part, color }: { label: string; value: string; part: number; color: string }) {
  const r = 30, len = 2 * Math.PI * r;
  return (
    <div className="midia-ring" style={{ background: `${color}24` }}>
      <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`${label}: ${value}`}>
        <circle cx="38" cy="38" r={r} fill="none" stroke={`${color}45`} strokeWidth="8" />
        {part > 0 && <circle cx="38" cy="38" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={`${Math.min(1, part) * len} ${len}`} transform="rotate(-90 38 38)" />}
        <text x="38" y="44" textAnchor="middle">{value}</text>
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function Panel({ doc }: { doc: Doc }) {
  const r = dayRings(doc, today());
  const ratio = (x: { done: number; total: number }) => (x.total ? x.done / x.total : 0);
  const count = (x: { done: number; total: number }) => (x.total ? `${x.done}/${x.total}` : '–');
  return (
    <section className="card midia-panel">
      <Ring label="Entrenos semana" value={count(r.trains)} part={ratio(r.trains)} color="#2f6f5e" />
      <Ring label="Objetivos" value={count(r.habits)} part={r.habits.part} color="#5e60b8" />
    </section>
  );
}

const IDEAS: [string, Period, number][] = [
  ['Entrenar', 'semana', 5], ['Leer', 'semana', 5], ['Beber agua', 'dia', 8], ['Dormir antes de las 23:00', 'semana', 5], ['Estirar', 'semana', 3],
  ['Caminar', 'semana', 5], ['Llamar a la familia', 'semana', 1], ['Revisar gastos', 'mes', 4], ['Ordenar la casa', 'semana', 1],
];
const often = (per: Period, n: number) => (per === 'dia' ? (n === 1 ? 'cada día' : `${n} veces al día`) : `${n} ${n === 1 ? 'día' : 'días'} ${per === 'semana' ? 'a la semana' : 'al mes'}`);

export function Objetivos({ doc }: { doc: Doc }) {
  const t = today();
  const [name, setName] = useState('');
  const [per, setPer] = useState<Period>('semana');
  const [times, setTimes_] = useState('5');
  const [adding, setAdding] = useState(false);
  const list = habits(doc);
  const add = (n: string, p: Period, x: number) => { addHabit(n, p, x); setName(''); setAdding(false); };
  const ideas = IDEAS.filter(([n]) => !list.some((h) => h.name.toLowerCase() === n.toLowerCase()));
  return (
    <Fold id="objetivos" className="c-habit" title="🎯 Objetivos">
      {list.map((h) => {
        const p = habitProgress(doc, h, t);
        const today_ = timesOn(doc, h, t);
        const daily = (h.per ?? 'dia') === 'dia';
        const run = streak(doc, h, t);
        return (
          <div key={h.id} className="midia-goal">
            <div className="midia-row">
              <span className="grow"><b>{h.name}</b> <small>{often(h.per ?? 'dia', p.goal)}{run > 1 ? ` · 🔥 ${run}` : ''}</small></span>
              <b>{p.done}/{p.goal}</b>
              <button className="link" title="Quitar" onClick={() => window.confirm(`¿Quitar el objetivo «${h.name}»?`) && removeHabit(h.id)}>✕</button>
            </div>
            <div className="midia-bar"><i className={p.part >= 1 ? 'full' : ''} style={{ width: `${p.part * 100}%` }} /></div>
            {isTraining(h) ? <small className="hint">Se cuenta solo al marcar «✓ Hecho» en tus entrenos.</small> : (
              <div className="midia-goal-btns">
                {daily ? <>
                  <button aria-label={`Sumar ${h.name}`} onClick={() => setTimes(h.id, t, today_ + 1)}>+1 hoy</button>
                  {today_ > 0 && <button className="link" onClick={() => setTimes(h.id, t, today_ - 1)}>Quitar una</button>}
                </> : (
                  <button className={today_ ? 'primary' : ''} onClick={() => setTimes(h.id, t, today_ ? 0 : 1)}>{today_ ? '✓ Hecho hoy' : 'Hecho hoy'}</button>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!list.length && <p className="hint">Ponte objetivos (leer 5 días a la semana, agua 8 veces al día…) y ve llenando las barras.</p>}
      <button className="link" onClick={() => setAdding(!adding)}>{adding ? 'Cerrar' : '+ Nuevo objetivo'}</button>
      {adding && <>
        <div className="midia-chips">{ideas.map(([n, p, x]) => <button key={n} type="button" className="chip" onClick={() => add(n, p, x)}>{n} · {often(p, x)}</button>)}</div>
        <div className="midia-form"><input value={name} placeholder="Otro objetivo" onChange={(e) => setName(e.target.value)} /></div>
        <div className="midia-form">
          <input type="number" min={1} max={31} value={times} aria-label="Cuántas veces" onChange={(e) => setTimes_(e.target.value)} />
          <select value={per} aria-label="Frecuencia" onChange={(e) => setPer(e.target.value as Period)}>
            <option value="dia">veces al día</option>
            <option value="semana">días a la semana</option>
            <option value="mes">días al mes</option>
          </select>
          <button onClick={() => name.trim() && add(name, per, Number(times))}>Añadir</button>
        </div>
      </>}
    </Fold>
  );
}

export function Cumples({ doc }: { doc: Doc }) {
  const t = today();
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const list = birthdays(doc, t);
  const save = () => { if (name.trim() && date) { addBirthday(name, date); setName(''); setDate(''); } };
  return (
    <Fold id="cumples" className="c-bday" title="🎂 Cumpleaños">
      {list.slice(0, 5).map((b) => (
        <div key={b.id} className="midia-row">
          <span className="when">{short(b.date)}</span>
          <span className="grow">{b.name} <small>· {b.in === 0 ? '¡hoy!' : b.in === 1 ? 'mañana' : `en ${b.in} días`}</small></span>
          <button className="link" title="Quitar" onClick={() => removeBirthday(b.id)}>✕</button>
        </div>
      ))}
      <div className="midia-form">
        <input value={name} placeholder="Nombre" onChange={(e) => setName(e.target.value)} />
        <input type="date" value={date} aria-label="Fecha del cumpleaños" onChange={(e) => setDate(e.target.value)} />
        <button onClick={save}>Añadir</button>
      </div>
    </Fold>
  );
}
