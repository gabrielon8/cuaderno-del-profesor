import { CLASS_TODO } from '../model/classReport';
import { openCloseDay } from '../model/closeDay';
// Lista de tareas, pensada para verse sin buscarla: contador en la barra de arriba
// (rojo si hay atrasadas), tablero de colores al abrir la app y alta rápida escribiendo
// como se habla («fotocopias mañana a las 8 !»).
import { useEffect, useMemo, useRef, useState } from 'react';
import { digestTimes, parseTimes, setDigestTimes } from '../model/digest';
import { alertsVia, setAlertsVia } from '../model/phoneAlerts';
import { isNativeApp, nativeCanNotify, nativeNotifyPermission } from '../native';
import { live } from '../model/grading';
import { addDays } from '../model/planner';
import type { Doc, Todo } from '../model/types';
import {
  addTodo, BUCKETS, bucketOf, clearDone, parseTodo, pendingTodos, removeTodo, sortTodos, toggleTodo, updateTodo, urgentCount,
  type Bucket,
} from '../model/todos';
import { today } from './Attendance';
import { Modal } from './Modal';
import { notebookColor } from './Planner';

const fmt = (d: string) =>
  new Date(d + 'T12:00:00Z').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Contador siempre visible en la barra de arriba. */
export function TodoChip({ doc, onOpen }: { doc: Doc; onOpen: () => void }) {
  const t = today();
  const { overdue, today: td } = urgentCount(doc, t);
  const total = pendingTodos(doc).length;
  const n = overdue + td;
  // Número en la pestaña del navegador y en el icono de la app instalada.
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = n ? `(${n}) ${base}` : base;
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (n) nav.setAppBadge?.(n).catch(() => {}); else nav.clearAppBadge?.().catch(() => {});
  }, [n]);
  const cls = overdue ? 'todo-chip late' : td ? 'todo-chip today' : 'todo-chip';
  const tip = overdue ? `${overdue} atrasada${overdue > 1 ? 's' : ''}` : td ? `${td} para hoy` : total ? `${total} pendientes` : 'Sin tareas';
  return (
    <button className={cls} title={`Tareas: ${tip}`} aria-label={`Tareas: ${tip}`} onClick={onOpen}>
      ✅ <b className={overdue ? 'm-only' : ''}>{n || total || ''}</b>
      {overdue ? <span className="chip-txt"> {overdue} atrasada{overdue > 1 ? 's' : ''}{td ? ` · ${td} hoy` : ''}</span>
        : td ? <span className="chip-txt"> para hoy</span> : null}
    </button>
  );
}

/** Escribir una tarea y ver al momento qué fecha y hora ha entendido la app. */
function QuickAdd({ autoFocus }: { autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [flash, setFlash] = useState('');
  const t = today();
  const p = useMemo(() => (text.trim() ? parseTodo(text, t) : null), [text, t]);
  const add = () => {
    if (!addTodo(text, t)) return;
    setFlash(`✓ Añadida «${p?.text}»`);
    setText('');
    setTimeout(() => setFlash(''), 2500);
  };
  return (
    <div className="todo-add">
      <div className="row">
        <input autoFocus={autoFocus} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder="Nueva tarea… p. ej. «fotocopias examen mañana a las 8 !»" aria-label="Nueva tarea" />
        <button className="primary" onClick={add} disabled={!p?.text}>Añadir</button>
      </div>
      <div className="todo-hint">
        {flash || (p ? (
          <>Se guarda como <b>{p.text || '…'}</b>
            {p.due ? <> · 📅 {fmt(p.due)}</> : <> · sin fecha</>}
            {p.time && <> · ⏰ {p.time} <small>(aviso en el móvil)</small></>}
            {p.important && <> · ⭐ importante</>}</>
        ) : <>Escribe «hoy», «mañana», «el lunes», «13/1», «a las 9» y «!» para importante.</>)}
      </div>
    </div>
  );
}

function TodoItem({ doc, t, onEdit }: { doc: Doc; t: Todo; onEdit: (id: string) => void }) {
  const nb = t.notebookId ? doc.notebooks[t.notebookId] : undefined;
  const late = !t.done && bucketOf(t, today()) === 'overdue';
  return (
    <li className={`todo${t.done ? ' done' : ''}${t.important ? ' imp' : ''}`}>
      <button className="todo-check" aria-label={t.done ? 'Marcar como pendiente' : 'Marcar como hecha'}
        onClick={() => toggleTodo(t.id, today())}>{t.done ? '✓' : ''}</button>
      <button className="todo-body" onClick={() => (t.id === CLASS_TODO && t.due && t.due <= today() ? openCloseDay(t.due) : onEdit(t.id))}>
        <span className="todo-text">{t.important && '⭐ '}{t.text}</span>
        <span className="todo-meta">
          {t.due && <span className={late ? 'late' : ''}>{fmt(t.due)}</span>}
          {t.time && <span>⏰ {t.time}</span>}
          {t.phone && t.due && !t.done && <span title="Aviso en el móvil">📱</span>}
          {nb && <span className="todo-nb" style={{ background: notebookColor(doc, nb.id) }}>{nb.subject}</span>}
        </span>
      </button>
    </li>
  );
}

/**
 * Tablero de tareas por urgencia. En Inicio (compact) se ven solo las que importan ya
 * (atrasadas, hoy, mañana y la semana) y las hechas hoy.
 */
export function TodoBoard({ doc, compact, onOpenAll }: { doc: Doc; compact?: boolean; onOpenAll?: () => void }) {
  const t = today();
  const [edit, setEdit] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const pend = pendingTodos(doc);
  const by = new Map<Bucket, Todo[]>();
  for (const x of pend) { const b = bucketOf(x, t); by.set(b, [...(by.get(b) ?? []), x]); }
  const doneToday = live(doc.todos).filter((x) => !x.personal && x.done && x.doneOn === t);
  const doneOld = live(doc.todos).filter((x) => !x.personal && x.done && (x.doneOn ?? '') < t);
  const shown = BUCKETS.filter((b) => (compact ? b.k !== 'later' && b.k !== 'someday' : true));
  const hidden = compact ? (by.get('later')?.length ?? 0) + (by.get('someday')?.length ?? 0) : 0;
  const empty = !pend.length && !doneToday.length;
  return (
    <section className={`todo-board${compact ? ' compact' : ''}`}>
      {compact && <h2 className="todo-h">✅ Tareas {onOpenAll && <button className="small" onClick={onOpenAll}>Ver todas{hidden ? ` (+${hidden})` : ''}</button>}</h2>}
      <QuickAdd autoFocus={!compact} />
      {!compact && <DigestSettings doc={doc} />}
      {empty && <p className="muted">No tienes tareas pendientes. 🎉</p>}
      <div className="todo-cols">
        {shown.map((b) => {
          const list = sortTodos(by.get(b.k) ?? []);
          if (!list.length) return null;
          return (
            <div key={b.k} className={`todo-col b-${b.k}`} style={{ background: b.bg, borderTopColor: b.color }}>
              <h3 style={{ color: b.color }}>{b.label} <span className="todo-count" style={{ background: b.color }}>{list.length}</span></h3>
              <ul>{list.map((x) => <TodoItem key={x.id} doc={doc} t={x} onEdit={setEdit} />)}</ul>
            </div>
          );
        })}
        {!!doneToday.length && (
          <div className="todo-col b-done">
            <h3>Hechas hoy <span className="todo-count">{doneToday.length}</span></h3>
            <ul>{doneToday.map((x) => <TodoItem key={x.id} doc={doc} t={x} onEdit={setEdit} />)}</ul>
          </div>
        )}
      </div>
      {!compact && !!doneOld.length && (
        <div className="row wrap">
          <button className="small" onClick={() => setShowDone(!showDone)}>{showDone ? 'Ocultar' : 'Ver'} hechas otros días ({doneOld.length})</button>
          <button className="small" onClick={() => clearDone(t)}>Quitar las hechas de otros días</button>
        </div>
      )}
      {showDone && !compact && (
        <ul className="todo-old">{sortTodos(doneOld).map((x) => <TodoItem key={x.id} doc={doc} t={x} onEdit={setEdit} />)}</ul>
      )}
      {edit && doc.todos[edit] && <TodoEditor doc={doc} todo={doc.todos[edit]} onClose={() => setEdit(null)} />}
    </section>
  );
}

function TodoEditor({ doc, todo, onClose }: { doc: Doc; todo: Todo; onClose: () => void }) {
  const [f, setF] = useState({
    text: todo.text, due: todo.due ?? '', time: todo.time ?? '', important: !!todo.important,
    notebookId: todo.notebookId ?? '', phone: !!todo.phone,
  });
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const t = today();
  const save = () => {
    if (!f.text.trim()) return;
    updateTodo(todo.id, {
      text: f.text.trim(), due: f.due || undefined, time: f.time || undefined, important: f.important || undefined,
      notebookId: f.notebookId || undefined, phone: f.phone || undefined,
    });
    onClose();
  };
  const quick = (d: string) => setF({ ...f, due: d });
  const nbs = live(doc.notebooks).sort((a, b) => a.subject.localeCompare(b.subject));
  return (
    <Modal title="Tarea" onClose={onClose} actions={<>
      <button className="danger" onClick={() => { removeTodo(todo.id); onClose(); }}>Borrar</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save}>Guardar</button>
    </>}>
      <label>Qué hay que hacer<input ref={ref} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} /></label>
      <label>Para cuándo<input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
      <div className="row wrap">
        <button className="small" onClick={() => quick(t)}>Hoy</button>
        <button className="small" onClick={() => quick(addDays(t, 1))}>Mañana</button>
        <button className="small" onClick={() => quick(addDays(t, 7))}>En una semana</button>
        <button className="small" onClick={() => setF({ ...f, due: '', phone: false })}>Sin fecha</button>
      </div>
      <label className="check"><input type="checkbox" checked={f.important} onChange={(e) => setF({ ...f, important: e.target.checked })} /> ⭐ Importante (sale la primera y con borde rojo)</label>
      <label className="check"><input type="checkbox" checked={f.phone} disabled={!f.due} onChange={(e) => setF({ ...f, phone: e.target.checked })} />
        📱 Aviso en el móvil {!f.due && <small>(ponle fecha)</small>}</label>
      {f.phone && f.due && (
        <label>A qué hora<input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
      )}
      {f.phone && f.due && <p className="muted small">Se crea un evento en tu Google Calendar con aviso{f.time ? ` a las ${f.time}` : ' a las 08:00'}. Al marcar la tarea como hecha, el evento se quita solo.</p>}
      <label>Cuaderno (opcional)
        <select value={f.notebookId} onChange={(e) => setF({ ...f, notebookId: e.target.value })}>
          <option value="">—</option>
          {nbs.map((n) => <option key={n.id} value={n.id}>{n.subject}{doc.groups[n.groupId] ? ` · ${doc.groups[n.groupId].name}` : ''}</option>)}
        </select>
      </label>
    </Modal>
  );
}

/** Recordatorio de pendientes a horas fijas. Los avisos de tareas los da la app nativa del móvil. */
function DigestSettings({ doc }: { doc: Doc }) {
  const cur = digestTimes(doc);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(cur.join(', ') || '8:15, 11:45, 14:00');
  const save = (times: string[]) => { setDigestTimes(times); setText(times.join(', ') || text); setOpen(false); };
  return (
    <div className="digest-set">
      <button className="small" onClick={() => setOpen(!open)}>
        🔔 Avisos en el móvil: {cur.length ? cur.join(' · ') : 'desactivados'}{alertsVia(doc) === 'app' ? ' (desde la app)' : ''}
      </button>
      {open && <div className="digest-box">
        <p className="muted">De lunes a viernes lectivos, a estas horas te llega un aviso con tus tareas pendientes
          (las de hoy y las atrasadas). Solo avisa si hay alguna. Los avisos de tareas los da la <b>app nativa</b> del
          móvil, aunque esté cerrada; no se apuntan en Google Calendar, donde solo van los eventos.</p>
        <label>Horas <input value={text} onChange={(e) => setText(e.target.value)} placeholder="8:15, 11:45, 14:00" /></label>
        <AlertsVia doc={doc} />
        <div className="row">
          <button className="primary" onClick={() => save(parseTimes(text))} disabled={!parseTimes(text).length}>Guardar</button>
          {!!cur.length && <button onClick={() => save([])}>Desactivar</button>}
        </div>
      </div>}
    </div>
  );
}

/** Por dónde llegan los avisos al móvil: Google Calendar o la app nativa. */
export function AlertsVia({ doc }: { doc: Doc }) {
  const via = alertsVia(doc);
  const [msg, setMsg] = useState('');
  const choose = async (v: 'calendar' | 'app') => {
    if (v === 'app' && isNativeApp()) {
      if (!nativeCanNotify()) { setMsg('Esta app nativa es antigua: instala la 2.3 o posterior para tener avisos propios.'); return; }
      if (!(await nativeNotifyPermission(true))) { setMsg('Android no ha dado permiso para avisar. Actívalo en Ajustes › Aplicaciones › Cuaderno del profesor › Notificaciones.'); return; }
    }
    setMsg(''); setAlertsVia(v);
  };
  return (
    <fieldset className="alerts-via">
      <legend>¿Por dónde te llegan los avisos de los <b>eventos</b>?</legend>
      <label><input type="radio" checked={via === 'calendar'} onChange={() => choose('calendar')} /> Por <b>Google Calendar</b> (como hasta ahora)</label>
      <label><input type="radio" checked={via === 'app'} onChange={() => choose('app')} /> Desde la <b>app del cuaderno</b> en el móvil (app nativa)</label>
      <p className="muted">{via === 'app'
        ? 'Los avisos de tutorías, reuniones y demás eventos los da la app nativa del móvil, aunque esté cerrada. En Google Calendar los eventos siguen, pero sin aviso, para que no suene dos veces. Abre la app nativa de vez en cuando (al menos una vez a la semana) para que tenga los avisos al día.'
        : 'Los avisos de los eventos los da Google Calendar. Las tareas avisan desde la app nativa.'}</p>
      {via === 'app' && !isNativeApp() && <p className="muted">Estás en la web: aquí no suena nada; los avisos llegan a la app nativa del móvil.</p>}
      {msg && <p className="warn-box">{msg}</p>}
    </fieldset>
  );
}
