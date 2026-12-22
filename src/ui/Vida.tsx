import { useState } from 'react';
import { euros, monday } from '../model/midia';
import { addDays } from '../model/planner';
import type { Doc } from '../model/types';
import {
  addBirthday, addHabit, addMark, birthdays, dayRings, goal5k, habits, habitsDone, marks, mealsOn, menuToShopping,
  parseRaceTime, raceTime, removeBirthday, removeHabit, removeMark, setGoal5k, setMeal, streak, toggleHabit, weekSummary,
} from '../model/vida';
import { today } from './Attendance';

const short = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '');

function Ring({ label, value, part, color }: { label: string; value: string; part: number; color: string }) {
  const r = 30, len = 2 * Math.PI * r;
  return (
    <div className="midia-ring">
      <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`${label}: ${value}`}>
        <circle cx="38" cy="38" r={r} fill="none" stroke="#e8e6e0" strokeWidth="8" />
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
  const b = ratio(r.budget);
  return (
    <section className="card midia-panel">
      <Ring label="Las 3 de hoy" value={count(r.focus)} part={ratio(r.focus)} color="#f2a541" />
      <Ring label="Entrenos semana" value={count(r.trains)} part={ratio(r.trains)} color="#2f6f5e" />
      <Ring label="Hábitos hoy" value={count(r.habits)} part={ratio(r.habits)} color="#5e60b8" />
      <Ring label="Topes del mes" value={r.budget.total ? `${Math.round(b * 100)}%` : '–'} part={b} color={b > 1 ? '#c62828' : b > 0.8 ? '#e69500' : '#1f4e79'} />
    </section>
  );
}

export function Habitos({ doc }: { doc: Doc }) {
  const t = today();
  const [name, setName] = useState('');
  const done = habitsDone(doc, t);
  const last = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  return (
    <section className="card">
      <h3>🔁 Hábitos</h3>
      {habits(doc).map((h) => (
        <div key={h.id} className="midia-row">
          <button className={done.includes(h.id) ? 'tick on' : 'tick'} aria-label={`Hecho hoy: ${h.name}`} onClick={() => toggleHabit(h.id, t)}>{done.includes(h.id) ? '✓' : ''}</button>
          <span className="grow">{h.name} <small title="Últimos 7 días">{last.map((d) => (habitsDone(doc, d).includes(h.id) ? '●' : '○')).join('')}{streak(doc, h.id, t) > 1 ? ` 🔥 ${streak(doc, h.id, t)}` : ''}</small></span>
          <button className="link" title="Quitar" onClick={() => window.confirm(`¿Quitar el hábito «${h.name}»?`) && removeHabit(h.id)}>✕</button>
        </div>
      ))}
      <div className="midia-form">
        <input value={name} placeholder="Nuevo hábito (leer, agua…)" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { addHabit(name); setName(''); } }} />
        <button onClick={() => { addHabit(name); setName(''); }}>Añadir</button>
      </div>
    </section>
  );
}

export function Menu({ doc, onMsg }: { doc: Doc; onMsg: (m: string) => void }) {
  const t = today();
  const week = monday(t);
  const [open, setOpen] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i)).filter((d) => open || d === t);
  return (
    <section className="card">
      <h3>🍽 Menú <small>{open ? 'esta semana' : 'hoy'}</small></h3>
      {days.map((d) => {
        const m = mealsOn(doc, d);
        return (
          <div key={d} className="midia-meal">
            <span>{day(d)} {Number(d.slice(8))}</span>
            {(['comida', 'cena'] as const).map((k) => <input key={`${d}${k}${m[k] ?? ''}`} defaultValue={m[k] ?? ''} placeholder={k === 'comida' ? 'Comida' : 'Cena'} aria-label={`${k} del ${short(d)}`}
              onBlur={(e) => setMeal(d, k, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />)}
          </div>
        );
      })}
      <button className="link" onClick={() => setOpen(!open)}>{open ? 'Ver solo hoy' : 'Ver la semana'}</button>{' '}
      <button className="link" onClick={() => { const n = menuToShopping(week); onMsg(n ? `${n} cosas añadidas a la compra.` : 'Para mandar cosas a la compra, escribe «Lentejas: chorizo, zanahoria».'); }}>Ingredientes a la compra</button>
    </section>
  );
}

export function Cumples({ doc }: { doc: Doc }) {
  const t = today();
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const list = birthdays(doc, t);
  const save = () => { if (name.trim() && date) { addBirthday(name, date); setName(''); setDate(''); } };
  return (
    <section className="card">
      <h3>🎂 Cumpleaños</h3>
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
    </section>
  );
}

export function CincoK({ doc }: { doc: Doc }) {
  const [time, setTime] = useState('');
  const [msg, setMsg] = useState('');
  const list = marks(doc).slice(-12);
  const goal = goal5k(doc);
  const values = [...list.map((m) => m.secs), ...(goal ? [goal] : [])];
  const min = Math.min(...values) - 30, max = Math.max(...values) + 30;
  const x = (i: number) => (list.length > 1 ? 10 + (i * 280) / (list.length - 1) : 150);
  const y = (s: number) => 10 + ((max - s) / (max - min)) * 80; // más rápido, más abajo
  const save = () => { const s = parseRaceTime(time); if (s) { addMark(today(), s); setTime(''); setMsg(''); } else setMsg('Escríbelo así: 31:20'); };
  const setGoal = () => { const v = window.prompt('Tu objetivo en 5K (por ejemplo 28:00):', goal ? raceTime(goal) : ''); const s = v ? parseRaceTime(v) : null; if (s) setGoal5k(s); };
  return (
    <section className="card">
      <h3>🏁 5K <small>{list.length ? raceTime(list[list.length - 1].secs) : ''}{goal ? ` · objetivo ${raceTime(goal)}` : ''}</small></h3>
      {list.length > 0 && (
        <svg className="midia-chart" viewBox="0 0 300 100" role="img" aria-label="Tus tiempos de 5K">
          {goal && <line x1="0" x2="300" y1={y(goal)} y2={y(goal)} stroke="#f2a541" strokeDasharray="4 4" />}
          <polyline fill="none" stroke="#2f6f5e" strokeWidth="2.5" points={list.map((m, i) => `${x(i)},${y(m.secs)}`).join(' ')} />
          {list.map((m, i) => <circle key={m.id} cx={x(i)} cy={y(m.secs)} r="4" fill="#2f6f5e"><title>{short(m.date)}: {raceTime(m.secs)}</title></circle>)}
        </svg>
      )}
      {!list.length && <p className="hint">Apunta tu tiempo y verás cómo baja.</p>}
      {list.length > 0 && <p className="hint">Última: {short(list[list.length - 1].date)} <button className="link" onClick={() => removeMark(list[list.length - 1].id)}>borrar</button></p>}
      <div className="midia-form">
        <input value={time} placeholder="Tiempo de hoy: 31:20" onChange={(e) => setTime(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        <button onClick={save}>Apuntar</button>
        <button onClick={setGoal}>Objetivo</button>
      </div>
      {msg && <p className="hint">{msg}</p>}
    </section>
  );
}

export function Resumen({ doc }: { doc: Doc }) {
  const t = today();
  const s = weekSummary(doc, t);
  const next = birthdays(doc, t).filter((b) => b.in <= 7);
  return (
    <section className="card">
      <h3>📊 Tu semana</h3>
      <div className="midia-row"><span className="grow">Entrenos</span><b>{s.trainsDone} de {s.trains}</b></div>
      <div className="midia-row"><span className="grow">Hábitos</span><b>{s.habitTotal ? `${Math.round((s.habitOk / s.habitTotal) * 100)} %` : '–'}</b></div>
      <div className="midia-row"><span className="grow">Tareas hechas</span><b>{s.tasksDone} <small>· quedan {s.tasksLeft}</small></b></div>
      <div className="midia-row"><span className="grow">Gastado</span><b>{euros(s.spent)} <small>· la anterior {euros(s.spentBefore)}</small></b></div>
      {next.length > 0 && <p className="hint">🎂 Esta semana: {next.map((b) => `${b.name} (${short(b.date)})`).join(', ')}.</p>}
    </section>
  );
}
