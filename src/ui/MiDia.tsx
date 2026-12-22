import { useEffect, useRef, useState } from 'react';
import { personalEvents, removeEvent, saveEvent } from '../model/calendar';
import { dayClasses } from '../model/classReport';
import { live } from '../model/grading';
import {
  addExpense, addShopping, capture, clearShopping, euros, monthExpenses, parseExpense, removeExpense, total, copyWeek, focusCandidates, focusOf, monday, personalTodos, removeWorkout,
  saveWorkout, setFocus, shopList, sportInfo, SPORTS, toggleShopping, workoutsOn,
} from '../model/midia';
import { addDays } from '../model/planner';
import { removeTodo, syncPhoneEvent, toggleTodo } from '../model/todos';
import { transact } from '../model/store';
import type { CalEvent, Doc, Sport, Todo, Workout } from '../model/types';
import { canDictate, dictate } from '../native';
import { today } from './Attendance';
import { Modal } from './Modal';

const at = (d: string) => new Date(`${d}T12:00:00`);
const dayName = (d: string) => at(d).toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '');
const dayNum = (d: string) => at(d).getDate();
const long = (d: string) => at(d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

type Edit = { w: Partial<Workout> & { date: string } } | { t: Todo } | { e: CalEvent } | null;

export function MiDia({ doc, onCole, onPlanner, listen, onListened }: {
  doc: Doc; onCole: () => void; onPlanner: () => void; listen?: boolean; onListened?: () => void;
}) {
  const t = today();
  const [edit, setEdit] = useState<Edit>(null);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [week, setWeek] = useState(() => monday(t));
  const [item, setItem] = useState('');
  const [spend, setSpend] = useState('');
  const [hearing, setHearing] = useState(false);
  const busy = useRef(false);
  const month = monthExpenses(doc, t.slice(0, 7));

  const classes = dayClasses(doc, t);
  const focus = focusOf(doc, t);
  const todos = personalTodos(doc).filter((x) => x.focus !== t);
  const agenda = personalEvents(doc, t, t);
  const next = personalEvents(doc, addDays(t, 1), addDays(t, 30)).slice(0, 8);
  const shop = shopList(doc);
  const todayW = workoutsOn(doc, t);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const planned = days.flatMap((d) => workoutsOn(doc, d)).filter((w) => w.sport !== 'descanso');
  const candidates = focusCandidates(doc, t);

  const send = () => {
    const r = capture(text, t);
    if (r) { setMsg(r.msg); setText(''); }
  };
  const hear = async () => {
    if (busy.current) return;
    busy.current = true; setHearing(true); setMsg('');
    try {
      const said = await dictate();
      const r = said ? capture(said, today()) : null;
      if (r) setMsg(`${r.msg} — he oído «${said}»`);
    } catch { setMsg('No puedo usar el micrófono aquí. Escríbelo o usa el 🎤 del teclado.'); }
    busy.current = false; setHearing(false);
  };
  // El botón 🎤 del widget abre la app escuchando.
  useEffect(() => { if (listen) { onListened?.(); hear(); } }, [listen]);
  const saveSpend = () => {
    const x = parseExpense(spend);
    if (x) { addExpense(x.amount, x.text, t); setSpend(''); } else setMsg('Pon el importe, por ejemplo «12,50 café».');
  };

  return (
    <div className="midia">
      <p className="midia-date">{long(t)}</p>
      <div className="midia-capture">
        <input value={text} placeholder="Apunta lo que sea: «dentista el jueves a las 17:00»"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
        <button className="primary" onClick={send}>Apuntar</button>
        {canDictate() && <button className={hearing ? 'midia-mic on' : 'midia-mic'} aria-label="Dictar" title="Dictar" onClick={hear}>🎤</button>}
      </div>
      {msg && <p className="midia-msg">{msg}</p>}
      {classes.length > 0 && <button className="midia-cole" onClick={onPlanner}>🏫 Cole de {classes[0].time.split('–')[0]} a {classes[classes.length - 1].time.split('–')[1]} · {classes.length} clases ›</button>}

      <div className="midia-grid">
        <section className="card">
          <h3>Las 3 de hoy <small>{focus.filter((x) => x.done).length} de {focus.length || 3}</small></h3>
          {focus.map((x, i) => (
            <div key={x.id} className="midia-row">
              <button className={x.done ? 'num done' : 'num'} title="Hecha" onClick={() => toggleTodo(x.id, t)}>{x.done ? '✓' : i + 1}</button>
              <span className={x.done ? 'grow struck' : 'grow'}>{x.personal ? '' : '🏫 '}{x.text}</span>
              <button className="link" title="Quitar de las 3" onClick={() => setFocus(x.id, t, false)}>✕</button>
            </div>
          ))}
          {focus.length < 3 && (candidates.length ? (
            <select value="" onChange={(e) => e.target.value && setFocus(e.target.value, t, true)}>
              <option value="">+ Elegir de mis tareas…</option>
              {candidates.map((x) => <option key={x.id} value={x.id}>{x.personal ? '' : '🏫 '}{x.text}</option>)}
            </select>
          ) : !focus.length && <p className="hint">Apunta arriba alguna tarea y podrás elegirla aquí.</p>)}
        </section>

        <section className="card">
          <h3>Entreno de hoy</h3>
          {!todayW.length && <p className="hint">Nada apuntado.</p>}
          {todayW.map((w) => (
            <div key={w.id} className="midia-train">
              <b>{sportInfo(w.sport).icon} {sportInfo(w.sport).label}{w.title ? ` · ${w.title}` : ''}</b>
              {w.detail && <p>{w.detail}</p>}
              <div>
                <button className={w.done ? '' : 'primary'} onClick={() => saveWorkout({ ...w, done: !w.done })}>{w.done ? '✓ Hecho (deshacer)' : '✓ Hecho'}</button>
                <button onClick={() => setEdit({ w })}>Cambiar</button>
              </div>
            </div>
          ))}
          <button className="link" onClick={() => setEdit({ w: { date: t, sport: 'gym' } })}>+ Añadir entreno</button>
        </section>

        <section className="card">
          <h3>Tu agenda de hoy</h3>
          {!agenda.length && <p className="hint">Sin citas.</p>}
          {agenda.map((e) => (
            <button key={e.id} className="midia-row as-btn" onClick={() => setEdit({ e })}>
              <b className="when">{e.start ?? 'Hoy'}</b><span className="grow">{e.title}</span>
            </button>
          ))}
          {next.length > 0 && <h4>Próximos días</h4>}
          {next.map((e) => (
            <button key={e.id} className="midia-row as-btn" onClick={() => setEdit({ e })}>
              <b className="when">{dayName(e.date)} {dayNum(e.date)}</b><span className="grow">{e.title}{e.start ? ` · ${e.start}` : ''}</span>
            </button>
          ))}
        </section>

        <section className="card">
          <h3>Tareas y recados</h3>
          {!todos.length && <p className="hint">Nada pendiente.</p>}
          {todos.map((x) => (
            <div key={x.id} className="midia-row">
              <button className="tick" title="Hecha" onClick={() => toggleTodo(x.id, t)} />
              <button className="grow as-btn" onClick={() => setEdit({ t: x })}>{x.important ? '⭐ ' : ''}{x.text}{x.due ? <small> · {x.due === t ? 'hoy' : `${dayName(x.due)} ${dayNum(x.due)}`}</small> : null}</button>
            </div>
          ))}
        </section>

        <section className="card">
          <h3>🛒 Compra <small>{shop.filter((x) => !x.done).length || ''}</small></h3>
          <div className="midia-chips">
            {shop.map((x) => <button key={x.id} className={x.done ? 'chip done' : 'chip'} onClick={() => toggleShopping(x.id)}>{x.text}</button>)}
          </div>
          <input value={item} placeholder="Añadir (Intro)" onChange={(e) => setItem(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && item.trim()) { addShopping(item.split(',')); setItem(''); } }} />
          {shop.some((x) => x.done) && <button className="link" onClick={clearShopping}>Quitar lo ya comprado</button>}
        </section>

        <section className="card">
          <h3>💶 Gastos <small>{euros(total(month))} este mes</small></h3>
          {month.slice(0, 6).map((x) => (
            <div key={x.id} className="midia-row">
              <span className="when">{dayNum(x.date)}/{at(x.date).getMonth() + 1}</span>
              <span className="grow">{x.text}</span><b>{euros(x.amount)}</b>
              <button className="link" title="Borrar" onClick={() => removeExpense(x.id)}>✕</button>
            </div>
          ))}
          <input value={spend} placeholder="Gasto: «12,50 café» (Intro)" inputMode="text" onChange={(e) => setSpend(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && spend.trim() && saveSpend()} />
        </section>

        <section className="card midia-week">
          <h3>Entrenos de la semana <small>{planned.filter((w) => w.done).length} de {planned.length} hechos</small></h3>
          <div className="toolbar">
            <button onClick={() => setWeek(addDays(week, -7))}>◀</button>
            <b>{dayNum(week)}/{at(week).getMonth() + 1} – {dayNum(days[6])}/{at(days[6]).getMonth() + 1}</b>
            <button onClick={() => setWeek(addDays(week, 7))}>▶</button>
            {week !== monday(t) && <button onClick={() => setWeek(monday(t))}>Esta semana</button>}
            <button onClick={() => { const n = copyWeek(week); setMsg(n ? `Copiados ${n} entrenos de la semana anterior.` : 'No había nada que copiar en los días vacíos.'); }}>Repetir la anterior</button>
          </div>
          {days.map((d) => (
            <div key={d} className={d === t ? 'midia-day hoy' : 'midia-day'}>
              <span className="dn">{dayName(d)} {dayNum(d)}</span>
              <div className="grow">
                {workoutsOn(doc, d).map((w) => (
                  <div key={w.id} className="midia-row">
                    <button className="grow as-btn" onClick={() => setEdit({ w })}>{sportInfo(w.sport).icon} <b>{sportInfo(w.sport).label}</b>{w.title ? ` · ${w.title}` : ''}</button>
                    {w.sport !== 'descanso' && <button className={w.done ? 'tick on' : 'tick'} title="Hecho" onClick={() => saveWorkout({ ...w, done: !w.done })}>{w.done ? '✓' : ''}</button>}
                  </div>
                ))}
              </div>
              <button className="link" aria-label={`Añadir entreno el ${long(d)}`} onClick={() => setEdit({ w: { date: d, sport: 'gym' } })}>+</button>
            </div>
          ))}
        </section>
      </div>
      <p className="hint">Aquí solo sale lo tuyo. <button className="link" onClick={onCole}>Ir al cuaderno del cole ›</button></p>

      {edit && 'w' in edit && <WorkoutEditor w={edit.w} exists={!!edit.w.id && live(doc.workouts).some((x) => x.id === edit.w.id)} onClose={() => setEdit(null)} />}
      {edit && 't' in edit && <PersonalTodo todo={edit.t} onClose={() => setEdit(null)} />}
      {edit && 'e' in edit && <PersonalEvent ev={edit.e} onClose={() => setEdit(null)} />}
    </div>
  );
}

function WorkoutEditor({ w, exists, onClose }: { w: Partial<Workout> & { date: string }; exists: boolean; onClose: () => void }) {
  const [sport, setSport] = useState<Sport>(w.sport ?? 'gym');
  const [date, setDate] = useState(w.date);
  const [title, setTitle] = useState(w.title ?? '');
  const [detail, setDetail] = useState(w.detail ?? '');
  return (
    <Modal title="Entreno" onClose={onClose} actions={<>
      {exists && <button onClick={() => { removeWorkout(w.id!); onClose(); }}>Borrar</button>}
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => { saveWorkout({ id: w.id, date, sport, title: title.trim(), detail: detail.trim(), done: w.done }); onClose(); }}>Guardar</button>
    </>}>
      <label>Qué toca <select value={sport} onChange={(e) => setSport(e.target.value as Sport)}>{SPORTS.map((s) => <option key={s.k} value={s.k}>{s.icon} {s.label}</option>)}</select></label>
      <label>Día <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      <label>Nombre <input value={title} placeholder="Full body A, 5 × 1 km…" onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Cómo hacerlo <textarea rows={6} value={detail} placeholder={'Calentar 10 min\n5 × 1 km a 6:45\nEnfriar 10 min'} onChange={(e) => setDetail(e.target.value)} /></label>
    </Modal>
  );
}

function PersonalTodo({ todo, onClose }: { todo: Todo; onClose: () => void }) {
  const [x, setX] = useState(todo);
  const save = () => {
    transact('Editar tarea', (tx) => {
      const next: Todo = { ...x, text: x.text.trim() || todo.text, phone: !!(x.due && x.time) };
      if (!next.due) delete next.due;
      if (!next.time) delete next.time;
      tx.put('todos', next);
      syncPhoneEvent(tx, next);
    });
    onClose();
  };
  return (
    <Modal title="Tarea" onClose={onClose} actions={<>
      <button onClick={() => { removeTodo(todo.id); onClose(); }}>Borrar</button>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save}>Guardar</button>
    </>}>
      <label>Tarea <input value={x.text} onChange={(e) => setX({ ...x, text: e.target.value })} /></label>
      <label>Día <input type="date" value={x.due ?? ''} onChange={(e) => setX({ ...x, due: e.target.value })} /></label>
      <label>Avisar a las <input type="time" value={x.time ?? ''} onChange={(e) => setX({ ...x, time: e.target.value })} /></label>
      <label><input type="checkbox" checked={!!x.important} onChange={(e) => setX({ ...x, important: e.target.checked })} /> Importante</label>
      <label><input type="checkbox" checked={!x.personal} onChange={(e) => setX({ ...x, personal: !e.target.checked })} /> Es del cole (pasa al cuaderno)</label>
    </Modal>
  );
}

function PersonalEvent({ ev, onClose }: { ev: CalEvent; onClose: () => void }) {
  const [x, setX] = useState(ev);
  return (
    <Modal title="Cita" onClose={onClose} actions={<>
      <button onClick={() => { removeEvent(ev.id); onClose(); }}>Borrar</button>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => { const { _ts, _dev, _del, ...data } = x; saveEvent({ ...data, title: x.title.trim() || ev.title }); onClose(); }}>Guardar</button>
    </>}>
      <label>Cita <input value={x.title} onChange={(e) => setX({ ...x, title: e.target.value })} /></label>
      <label>Día <input type="date" value={x.date} onChange={(e) => e.target.value && setX({ ...x, date: e.target.value, end: undefined })} /></label>
      <label>Hora <input type="time" value={x.start ?? ''} onChange={(e) => setX({ ...x, start: e.target.value || undefined, endTime: undefined })} /></label>
      <label><input type="checkbox" checked={!x.personal} onChange={(e) => setX({ ...x, personal: !e.target.checked })} /> Es del cole (pasa al calendario del cuaderno)</label>
    </Modal>
  );
}
