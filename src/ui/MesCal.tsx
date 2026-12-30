import { useState } from 'react';
import { saveEvent } from '../model/calendar';
import { itemsBetween, monthGrid } from '../model/mescal';
import { parseTodo } from '../model/todos';
import type { CalEvent, Doc } from '../model/types';
import { Fold } from './Fold';
import { today } from './Attendance';

const at = (d: string) => new Date(`${d}T12:00:00`);
const shift = (month: string, n: number) => { const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export function MesCal({ doc, onEvent }: { doc: Doc; onEvent: (e: CalEvent) => void }) {
  const t = today();
  const [month, setMonth] = useState(t.slice(0, 7));
  const [day, setDay] = useState(t);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const weeks = monthGrid(month);
  const items = itemsBetween(doc, weeks[0][0], weeks[weeks.length - 1][6]);
  const move = (n: number) => { const m = shift(month, n); setMonth(m); setDay(m === t.slice(0, 7) ? t : `${m}-01`); };
  const add = () => {
    if (!title.trim()) return;
    // Un día que ya ha pasado suele ser un despiste (tocar el 13 de este mes queriendo el del siguiente).
    let date = day;
    const next = day < t ? parseTodo(`x el día ${Number(day.slice(8))}`, t).due : undefined;
    const say = (d: string) => at(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
    if (next && confirm(`El ${say(day)} ya ha pasado. ¿Lo apunto el ${say(next)}?\n\n(Cancelar: se queda en el ${say(day)})`)) date = next;
    if (date !== day) { setMonth(date.slice(0, 7)); setDay(date); }
    saveEvent({ title: title.trim(), date, ...(time ? { start: time, remind: [60] } : {}), kind: 'otro', personal: true });
    setTitle(''); setTime('');
  };
  const list = items[day] ?? [];
  return (
    <Fold id="calendario" className="midia-cal c-agenda" title="📅 Mi calendario">
      <div className="toolbar">
        <button aria-label="Mes anterior" onClick={() => move(-1)}>◀</button>
        <b>{at(`${month}-01`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}</b>
        <button aria-label="Mes siguiente" onClick={() => move(1)}>▶</button>
        {(month !== t.slice(0, 7) || day !== t) && <button onClick={() => { setMonth(t.slice(0, 7)); setDay(t); }}>Hoy</button>}
      </div>
      <div className="midia-month">
        {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <span key={d} className="wd">{d}</span>)}
        {weeks.flat().map((d) => (
          <button key={d} className={['d', d === t ? 'hoy' : '', d === day ? 'sel' : '', d.slice(0, 7) !== month ? 'out' : '', d < t ? 'past' : ''].join(' ')}
            aria-label={`${at(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}: ${items[d]?.length ?? 0} cosas`} onClick={() => setDay(d)}>
            {Number(d.slice(8))}
            <span className="dots">{[...new Set((items[d] ?? []).map((i) => i.kind))].map((k) => <i key={k} className={k} />)}</span>
          </button>
        ))}
      </div>
      <p className="midia-legend"><i className="cita" /> Citas <i className="cumple" /> Cumpleaños <i className="entreno" /> Entrenos</p>
      <h4>{at(day).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</h4>
      {!list.length && <p className="hint">Nada apuntado.</p>}
      {list.map((i, n) => (
        <button key={n} className="midia-row as-btn" disabled={!i.event} onClick={() => i.event && onEvent(i.event)}>
          <b className="when">{i.kind === 'cumple' ? '🎂' : i.kind === 'entreno' ? (i.done ? '✓' : '·') : i.time || 'Día'}</b><span className="grow">{i.title}</span>
        </button>
      ))}
      <div className="midia-form">
        <input value={title} placeholder="Nueva cita este día" onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <input type="time" value={time} aria-label="Hora" onChange={(e) => setTime(e.target.value)} />
        <button onClick={add}>Añadir</button>
      </div>
      <p className="hint">Se guardan también en tu Google Calendar.</p>
    </Fold>
  );
}
