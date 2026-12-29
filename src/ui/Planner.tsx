import { openCloseDay } from '../model/closeDay';
import { addSessionPhotos, photoIdOf } from '../model/photos';
import { PhotoButton, PhotoStrip } from './Photos';
import { Profe20Button } from './Profe20';
import { SanctionsLine } from './Sanctions';
import { ResourcePicker, SessionLinkA } from './Resources';
import { sessionLinkFor } from '../model/resources';
import { useState } from 'react';
import { live } from '../model/grading';
import { exportPlannerPdf, notebookLabel, type PlannerPdfOpts } from '../model/export';
import { termRanges } from '../model/planner';
import {
  normalizeUrl,
  addDays, addPeriod, createDefaultPeriods, DAY_NAMES, dayOffNote, holidayOn, isDayOff, longDate, notebookAt, periodsOf, removePeriod,
  saveSession, sessionAt, setSlot, shiftPlans, shortDate, slotAt, toggleDayOff, updatePeriod, weekStart, weekday,
} from '../model/planner';
import type { Doc, SessionLink } from '../model/types';
import { today } from './Attendance';
import { ask, notify } from './dialogs';
import { Modal, PromptModal } from './Modal';
import { TodoBoard } from './Todos';
import { pendingTodos, urgentCount } from '../model/todos';
import { dayClasses, saveClassNote, type ClassEntry } from '../model/classReport';
import { eventsOn, eventTime, kindInfo } from '../model/calendar';

/** Eventos del calendario de ese día, en pequeño. */
function DayEvents({ doc, date }: { doc: Doc; date: string }) {
  const evs = eventsOn(doc, date);
  if (!evs.length) return null;
  return (
    <div className="p-events">
      {evs.map((e) => {
        const k = kindInfo(e.kind);
        return <span key={e.id} className="p-ev" style={{ borderLeftColor: k.color, background: k.bg }} title={`${k.label} · ${eventTime(e)} · ${e.title}`}>
          {e.start && <b>{e.start}</b>} {e.title}</span>;
      })}
    </div>
  );
}

export const PALETTE = ['#dbeafe', '#dcfce7', '#fef3c7', '#fce7f3', '#ede9fe', '#ffedd5', '#cffafe', '#e0e7ff', '#f1f5d8', '#fde2e2'];

/** Color fijo de cada cuaderno (por su posición). */
export function notebookColor(doc: Doc, id?: string): string | undefined {
  if (!id) return undefined;
  if (doc.notebooks[id]?.color) return doc.notebooks[id].color;
  const all = live(doc.notebooks).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const i = all.findIndex((n) => n.id === id);
  return i < 0 ? undefined : PALETTE[i % PALETTE.length];
}

export function allNotebooks(doc: Doc) {
  return live(doc.notebooks)
    .map((nb) => ({ id: nb.id, label: `${nb.subject} · ${doc.groups[nb.groupId]?.name ?? ''}`, order: `${doc.groups[nb.groupId]?.order ?? 0}-${nb.order}` }))
    .sort((a, b) => a.order.localeCompare(b.order));
}

interface Nav { onOpenNotebook: (id: string) => void; onAttendance: (groupId: string, date: string) => void }

/** Planificador semanal: horario de lunes a viernes con lo que toca en cada sesión. */
type Mode = 'day' | 'week' | 'diary';
const loadMode = (): Mode => {
  try { const m = localStorage.getItem('cuaderno-planner-mode'); if (m === 'day' || m === 'week' || m === 'diary') return m; } catch { /* sin almacenamiento */ }
  return typeof window !== 'undefined' && window.innerWidth < 700 ? 'day' : 'week';
};
/** Siguiente (dir 1) o anterior (dir -1) día de lunes a viernes. */
const schoolDay = (d: string, dir: 1 | -1) => { let x = addDays(d, dir); while (weekday(x) > 5) x = addDays(x, dir); return x; };
/** Si cae en fin de semana, el lunes siguiente. */
const toSchoolDay = (d: string) => (weekday(d) > 5 ? schoolDay(d, 1) : d);

export function Planner({ doc, initialDate, initialMode, onDocs, ...nav }: { doc: Doc; initialDate?: string; initialMode?: Mode; onDocs?: () => void } & Nav) {
  const [mode, setModeRaw] = useState<Mode>(() => initialMode ?? loadMode());
  const setMode = (m: Mode) => { setModeRaw(m); try { localStorage.setItem('cuaderno-planner-mode', m); } catch { /* sin almacenamiento */ } };
  const [date, setDate] = useState(() => toSchoolDay(initialDate ?? today()));
  const monday = weekStart(date);
  const [editTimetable, setEditTimetable] = useState(false);
  const [showTodos, setShowTodos] = useState(false);
  const urg = urgentCount(doc, today());
  const nTodo = urg.overdue + urg.today || pendingTodos(doc).length;
  const [open, setOpen] = useState<{ date: string; periodId: string } | null>(null);
  const [offFor, setOffFor] = useState<string | null>(null);
  const [pdfOpen, setPdfOpen] = useState(false);
  const periods = periodsOf(doc);
  const days = [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
  const t = today();

  if (!periods.length) {
    return (
      <div className="panel">
        <div className="card">
          <h3>Tu horario</h3>
          <p>Para planificar, primero crea el horario: las franjas del día y qué asignatura das en cada una. <b>Se hace una sola vez y se repite todas las semanas del curso.</b></p>
          <div className="row wrap">
            <button className="primary" onClick={() => { createDefaultPeriods(); setEditTimetable(true); }}>Crear horario típico (9:00–14:00)</button>
          </div>
          <p className="hint">Se crean 6 sesiones de 45 minutos con recreo de 11:15 a 11:45. Luego puedes cambiar horas, añadir o quitar franjas.</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="toolbar">
        <div className="seg">
          <button className={mode === 'day' ? 'on' : ''} onClick={() => setMode('day')}>Día</button>
          <button className={mode === 'week' ? 'on' : ''} onClick={() => setMode('week')}>Semana</button>
          <button className={mode === 'diary' ? 'on' : ''} onClick={() => setMode('diary')}>📖 Diario</button>
        </div>
        <div className="navgrp">{mode !== 'day' ? <>
          <button onClick={() => setDate(addDays(date, -7))} aria-label="Semana anterior">◀</button>
          <b>{shortDate(days[0])} – {shortDate(days[4])}</b>
          <button onClick={() => setDate(addDays(date, 7))} aria-label="Semana siguiente">▶</button>
        </> : <>
          <button onClick={() => setDate(schoolDay(date, -1))} aria-label="Día anterior">◀</button>
          <b className="day-title">{longDate(date)}</b>
          <button onClick={() => setDate(schoolDay(date, 1))} aria-label="Día siguiente">▶</button>
        </>}</div>
        <button onClick={() => setDate(toSchoolDay(t))} disabled={mode !== 'day' ? monday === weekStart(t) : date === toSchoolDay(t)}>Hoy</button>
        <input type="date" aria-label="Ir a la fecha" value={date} onChange={(e) => e.target.value && setDate(toSchoolDay(e.target.value))} />
        <span className="spacer" />
        <button onClick={() => setEditTimetable(true)}>🕘 Horario</button>
        <button className={`todo-chip inline${urg.overdue ? ' late' : urg.today ? ' today' : ''}`} onClick={() => setShowTodos(true)}>✅ Tareas{nTodo ? <b> {nTodo}</b> : null}</button>
        <button onClick={() => openCloseDay(mode === 'day' && date <= t ? date : undefined)}>🏁 Cerrar el día</button>
        {onDocs && <button onClick={onDocs}>📁 Documentación</button>}
        <button onClick={() => setPdfOpen(true)}>⬇ PDF…</button>
      </div>
      {!Object.values(doc.slots).some((x) => !x._del) && <div className="info-box">
        <b>Configura tu horario una sola vez</b> y se repetirá todas las semanas del curso. Después solo tendrás que poner el título de cada sesión.
        <button className="primary" onClick={() => setEditTimetable(true)}>🕘 Configurar horario</button>
      </div>}
      {mode === 'diary' ? <WeekDiary doc={doc} days={days} onOpen={(d, periodId) => setOpen({ date: d, periodId })} /> : mode === 'day' ? <DayView doc={doc} date={date} onOpen={(periodId) => setOpen({ date, periodId })}
        onAttendance={nav.onAttendance} onDayOff={() => setOffFor(date)} /> : <>
      <div className="grid-wrap">
        <table className="planner">
          <thead>
            <tr>
              <th className="p-time" />
              {days.map((d, i) => (
                <th key={d} className={d === t ? 'today' : ''}>
                  <button className="day-head" title="Ver este día" onClick={() => { setDate(d); setMode('day'); }}>
                    {DAY_NAMES[i]} <small>{shortDate(d)}</small>
                  </button>
                  <DayEvents doc={doc} date={d} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => p.label ? (
              <tr key={p.id} className="p-break"><td className="p-time">{p.start}<br />{p.end}</td><td colSpan={5}>{p.label}</td></tr>
            ) : (
              <tr key={p.id}>
                <td className="p-time">{p.start}<br />{p.end}</td>
                {days.map((d, i) => {
                  if (isDayOff(doc, d)) {
                    const first = p === periods.find((x) => !x.label);
                    return <td key={d} className="p-off">{first && <>No lectivo{dayOffNote(doc, d) ? <><br /><small>{dayOffNote(doc, d)}</small></> : null}</>}</td>;
                  }
                  const nbId = notebookAt(doc, d, p.id);
                  const slot = slotAt(doc, i + 1, p.id);
                  const s = sessionAt(doc, d, p.id);
                  const label = nbId ? notebookLabel(doc, nbId) : slot?.text;
                  return (
                    <td key={d} className={`p-cell${s?.done ? ' done' : ''}`} style={{ background: notebookColor(doc, nbId) }}
                      onClick={() => setOpen({ date: d, periodId: p.id })}>
                      {label && <div className="p-subj">{label}</div>}
                      {s?.title && <div className="p-title">{s.title}</div>}{s?.plan && <div className="p-plan">{s.plan}</div>}
                      {s?.homework && <div className="p-hw">📝 {s.homework}</div>}
                      {!!s?.links?.length && <div className="p-hw">🔗 {s.links.length}</div>}
                      {s?.diary && <div className="p-diary" title={s.diary}>✓ Diario</div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Toca una sesión para planificarla o escribir lo que se hizo. Toca el nombre de un día para verlo solo (y marcarlo como no lectivo si hace falta).</p>
      </>}

      {editTimetable && <TimetableEditor doc={doc} onClose={() => setEditTimetable(false)} />}
      {showTodos && (
        <Modal wide title="✅ Tareas" onClose={() => setShowTodos(false)} actions={<button className="primary" onClick={() => setShowTodos(false)}>Cerrar</button>}>
          <TodoBoard doc={doc} />
        </Modal>
      )}
      {pdfOpen && <PlannerPdfModal doc={doc} date={date} onClose={() => setPdfOpen(false)} />}
      {open && <SessionEditor doc={doc} {...open} {...nav} onClose={() => setOpen(null)} />}
      {offFor && <PromptModal title={`No lectivo · ${longDate(offFor)}`} label="Motivo (opcional)" initial=""
        onOk={(note) => toggleDayOff(offFor, note)} onClose={() => setOffFor(null)} />}
    </>
  );
}

/** Editar las franjas del horario y qué se da en cada casilla. */
export function TimetableEditor({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const periods = periodsOf(doc);
  const nbs = allNotebooks(doc);
  const [textFor, setTextFor] = useState<Set<string>>(new Set());
  return (
    <Modal wide title="Horario semanal" onClose={onClose} actions={<button className="primary" onClick={onClose}>Hecho</button>}>
      <div className="grid-wrap">
        <table className="timetable">
          <thead><tr><th>Franja</th>{DAY_NAMES.map((d) => <th key={d}>{d}</th>)}</tr></thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.id}>
                <td className="tt-period">
                  <div className="row">
                    <input type="time" value={p.start} aria-label="Empieza" onChange={(e) => e.target.value && updatePeriod(p.id, { start: e.target.value })} />
                    <input type="time" value={p.end} aria-label="Acaba" onChange={(e) => e.target.value && updatePeriod(p.id, { end: e.target.value })} />
                  </div>
                  <div className="row">
                    <input placeholder="Clase (o «Recreo»)" defaultValue={p.label ?? ''} aria-label="Etiqueta de la franja"
                      onBlur={(e) => e.target.value.trim() !== (p.label ?? '') && updatePeriod(p.id, { label: e.target.value.trim() || undefined })} />
                    <button className="danger" title="Borrar franja" onClick={() =>
                      ask(`¿Borrar la franja ${p.start}–${p.end}? Lo planificado en ella deja de verse en el horario.`).then((ok) => ok && removePeriod(p.id))}>✕</button>
                  </div>
                </td>
                {p.label ? <td colSpan={5} className="tt-break">{p.label}</td> : DAY_NAMES.map((_, i) => {
                  const day = i + 1;
                  const slot = slotAt(doc, day, p.id);
                  const key = `${day}|${p.id}`;
                  const isText = !slot?.notebookId && (!!slot?.text || textFor.has(key));
                  return (
                    <td key={day} style={{ background: notebookColor(doc, slot?.notebookId) }}>
                      <select value={slot?.notebookId ?? (isText ? '__text' : '')} aria-label={`${DAY_NAMES[i]} ${p.start}`}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === '__text') { setTextFor(new Set(textFor).add(key)); if (slot?.notebookId) setSlot(day, p.id, null); }
                          else { const n = new Set(textFor); n.delete(key); setTextFor(n); setSlot(day, p.id, v ? { notebookId: v } : null); }
                        }}>
                        <option value="">—</option>
                        {nbs.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
                        <option value="__text">Otro (texto)…</option>
                      </select>
                      {isText && <input placeholder="Guardia, exclusiva…" defaultValue={slot?.text ?? ''} aria-label="Texto"
                        onBlur={(e) => setSlot(day, p.id, e.target.value.trim() ? { text: e.target.value } : null)} />}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row"><button onClick={addPeriod}>+ Franja</button></div>
      <p className="hint"><b>Este horario se repite todas las semanas.</b> Si un día concreto cambia (una excursión, un cambio de hora), ábrelo en el planificador y elige «Solo este día».</p>
      <p className="hint">Escribe una etiqueta como «Recreo» o «Comedor» para que la franja no sea de clase. Si un cuaderno no aparece en la lista, créalo antes desde Inicio.</p>
    </Modal>
  );
}

/** Planificar una sesión y escribir lo que se hizo (cuaderno de clase). */
export function SessionEditor({ doc, date, periodId, onClose, onOpenNotebook, onAttendance }: {
  doc: Doc; date: string; periodId: string; onClose: () => void;
} & Nav) {
  const s = sessionAt(doc, date, periodId);
  const p = doc.periods[periodId];
  const weekday = ((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1;
  const slot = slotAt(doc, weekday, periodId);
  const [nbId, setNbId] = useState(notebookAt(doc, date, periodId) ?? '');
  const [title, setTitle] = useState(s?.title ?? '');
  const [plan, setPlan] = useState(s?.plan ?? '');
  const [showPlan, setShowPlan] = useState(!!s?.plan);
  const timetableNb = slot?.notebookId ?? '';
  const [every, setEvery] = useState(true);
  const [diary, setDiary] = useState(s?.diary ?? '');
  const [homework, setHomework] = useState(s?.homework ?? '');
  const [done, setDone] = useState(!!s?.done);
  const [links, setLinks] = useState<SessionLink[]>(s?.links ?? []);
  const [picking, setPicking] = useState(false);
  const [newUrl, setNewUrl] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const nb = nbId ? doc.notebooks[nbId] : undefined;
  const dirty = JSON.stringify(links) !== JSON.stringify(s?.links ?? []) || title !== (s?.title ?? '') || plan !== (s?.plan ?? '') || diary !== (s?.diary ?? '') || homework !== (s?.homework ?? '') || done !== !!s?.done
    || nbId !== (notebookAt(doc, date, periodId) ?? '');
  const nbChanged = nbId !== (notebookAt(doc, date, periodId) ?? '');
  const save = () => {
    if (!dirty) return;
    if (nbChanged && every && weekday <= 5) {
      // Cambia el horario de todas las semanas y quita la excepción de este día.
      setSlot(weekday, periodId, nbId ? { notebookId: nbId } : null);
      saveSession(date, periodId, { title, plan, diary, homework, links, done, notebookId: undefined });
    } else {
      saveSession(date, periodId, { title, plan, diary, homework, links, done, notebookId: nbId && nbId !== timetableNb ? nbId : undefined });
    }
  };

  const shift = async (dir: 1 | -1) => {
    if (!nbId) return;
    if (dir === -1 && (title.trim() || plan.trim()) && !(await ask(`Al adelantar, lo planificado en esta sesión («${(title.trim() || plan.trim()).slice(0, 60)}») se quita y cada sesión siguiente pasa un puesto antes. ¿Seguir?`))) return;
    save();
    const n = shiftPlans(nbId, date, periodId, dir);
    onClose();
    notify(n ? `Movida la planificación de ${n} sesión(es) de ${nb?.subject}. Puedes deshacerlo con ↶.` : 'No había nada planificado que mover.');
  };

  return (
    <Modal title={`${longDate(date)}${p ? ` · ${p.start}–${p.end}` : ''}`} onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => { save(); onClose(); }}>Guardar</button>
    </>}>
      <label className="field"><span>Asignatura</span>
        <select value={nbId} onChange={(e) => setNbId(e.target.value)}>
          <option value="">{slot?.text ? `— ${slot.text} —` : '— Ninguna —'}</option>
          {allNotebooks(doc).map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
        </select>
      </label>
      {nbChanged && <div className="radio-row">
        <label className="check"><input type="radio" checked={every} onChange={() => setEvery(true)} /> Todos los {DAY_NAMES[weekday - 1]?.toLowerCase()} (cambia el horario)</label>
        <label className="check"><input type="radio" checked={!every} onChange={() => setEvery(false)} /> Solo este día</label>
      </div>}
      <label className="field"><span>Título</span>
        <input value={title} autoFocus onChange={(e) => setTitle(e.target.value)} placeholder="p. ej. Examen, Pág. 52, Plickers, Tablas del 6…" />
      </label>
      {showPlan ? <label className="field"><span>Detalle (opcional)</span>
        <textarea rows={3} value={plan} onChange={(e) => setPlan(e.target.value)} placeholder="Objetivos, actividades, material, seguimiento…" />
      </label> : <button className="link" onClick={() => setShowPlan(true)}>+ Añadir detalle</button>}
      <label className="field"><span>Deberes</span>
        <input value={homework} onChange={(e) => setHomework(e.target.value)} placeholder="p. ej. Ficha 12" />
      </label>
      <fieldset className="field"><legend>Recursos y enlaces</legend>
        <ul className="links">
          {links.map((l, i) => (
            <li key={i}>{photoIdOf(l) ? <PhotoStrip links={[l]} /> : <SessionLinkA l={l} />}
              <button className="small" onClick={() => setLinks(links.filter((_, k) => k !== i))} title="Quitar">✕</button></li>
          ))}
        </ul>
        <div className="row wrap">
          <input value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="Pega un enlace (YouTube, Drive, Genially…)" style={{ flex: 2, minWidth: 180 }} />
          <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Título (opcional)" style={{ flex: 1, minWidth: 120 }} />
          <button disabled={!newUrl.trim()} onClick={() => {
            const url = normalizeUrl(newUrl);
            if (!url) return notify('Eso no parece un enlace. Copia la dirección completa, por ejemplo https://www.youtube.com/…');
            setLinks([...links, { url, ...(newTitle.trim() ? { title: newTitle.trim() } : {}) }]); setNewUrl(''); setNewTitle('');
          }}>Añadir</button>
          <button onClick={() => setPicking(true)}>📎 De Recursos…</button>
          {nb && <Profe20Button doc={doc} notebookId={nb.id} text={`${title} ${plan}`} links={links} onAdd={(l) => setLinks((cur) => [...cur, l])} />}
        </div>
        <div className="row"><PhotoButton onAdd={(ls) => setLinks((cur) => [...cur, ...ls])} />
          <small className="hint">Páginas del libro, fichas… Se abren en grande en clase.</small></div>
        {picking && <ResourcePicker onClose={() => setPicking(false)} onPick={(r) => { const l = sessionLinkFor(r); if (!links.some((x) => x.url === l.url)) setLinks([...links, l]); }} />}
      </fieldset>
      <label className="field"><span>Qué se hizo (cuaderno de clase)</span>
        <textarea rows={4} value={diary} onChange={(e) => setDiary(e.target.value)} placeholder="Cómo fue la sesión, qué quedó pendiente, incidencias…" />
      </label>
      <label className="check"><input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} /> Sesión dada</label>
      {nb && <fieldset className="field">
        <legend>Planificación de {nb.subject} desde esta sesión</legend>
        <div className="row wrap">
          <button onClick={() => void shift(1)} title="Esta sesión queda libre y todo lo planificado pasa a la sesión siguiente">Retrasar una sesión ⟶</button>
          <button onClick={() => void shift(-1)} title="Lo de la sesión siguiente pasa a esta, y así sucesivamente">⟵ Adelantar una sesión</button>
        </div>
        <small>Mueve el título, el detalle, los deberes y los enlaces de todas las sesiones siguientes de {nb.subject}. El diario no se mueve.</small>
      </fieldset>}
      {nb && <div className="row wrap">
        <button onClick={() => { save(); onClose(); onAttendance(nb.groupId, date); }}>Pasar lista</button>
        <button onClick={() => { save(); onClose(); onOpenNotebook(nb.id); }}>Abrir cuaderno de notas</button>
      </div>}
    </Modal>
  );
}

/** «Qué se hizo» de una clase: se escribe ahí mismo y se guarda al salir del cuadro. */
function DiaryBox({ date, c }: { date: string; c: Pick<ClassEntry, 'periodId' | 'notebookId' | 'session'> }) {
  const cur = c.session?.diary ?? '';
  return <textarea key={cur} className="diary-box" rows={cur.length > 90 ? 4 : 2} defaultValue={cur} aria-label="Qué se hizo"
    placeholder="Qué se hizo, cómo fue, qué quedó pendiente…"
    onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
    onBlur={(e) => e.target.value !== cur && saveClassNote(date, c.periodId, c.notebookId, { diary: e.target.value }, today())} />;
}

/** 📖 Diario: las clases de la semana seguidas, con lo previsto y el cuadro para escribir qué se hizo. */
function WeekDiary({ doc, days, onOpen }: { doc: Doc; days: string[]; onOpen: (date: string, periodId: string) => void }) {
  const [nbId, setNbId] = useState('');
  const t = today();
  const list = days.map((d) => ({ d, off: isDayOff(doc, d), cl: dayClasses(doc, d).filter((c) => !nbId || c.notebookId === nbId) }));
  const past = list.filter((x) => x.d <= t).flatMap((x) => x.cl);
  const done = past.filter((c) => c.session?.diary?.trim()).length;
  return (
    <div className="week-diary">
      <div className="row wrap">
        <select value={nbId} onChange={(e) => setNbId(e.target.value)} aria-label="Asignatura">
          <option value="">Todas las asignaturas</option>
          {allNotebooks(doc).map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
        </select>
        {past.length > 0 && <small className="hint">{done === past.length ? '✓ Semana al día' : `${done} de ${past.length} clases escritas`}</small>}
      </div>
      {list.map(({ d, off, cl }) => (off || cl.length > 0) && (
        <section key={d}>
          <h3 className={d === t ? 'today' : ''}>{longDate(d)}{off && <small> · No lectivo{dayOffNote(doc, d) ? ` · ${dayOffNote(doc, d)}` : ''}</small>}</h3>
          {cl.map((c) => {
            const s = c.session;
            return (
              <div key={c.periodId} className={`card diary-entry${d > t ? ' future' : ''}`} style={{ borderLeft: `6px solid ${notebookColor(doc, c.notebookId) ?? '#ccc'}` }}>
                <div className="row"><b>{c.label}</b>{c.time && <small> · {c.time}</small>}<span className="spacer" />
                  <button className="small" onClick={() => onOpen(d, c.periodId)}>Editar</button></div>
                {(s?.title || s?.plan) && <p className="d-plan"><small>Previsto:</small> {s.title && <b>{s.title}</b>}{s.title && s.plan ? ' · ' : ''}{s.plan}</p>}
                {s?.homework && <p className="d-hw"><small>Deberes:</small> {s.homework}</p>}
                {d <= t || s?.diary ? <DiaryBox date={d} c={c} /> : !s?.title && !s?.plan && <p className="hint">Sin planificar</p>}
              </div>
            );
          })}
        </section>
      ))}
      {list.every((x) => !x.cl.length && !x.off) && <p className="hint">Esta semana no hay clases{nbId ? ' de esta asignatura' : ''}.</p>}
    </div>
  );
}

/** Un solo día: las franjas en vertical, cómodo en el móvil. */
function DayView({ doc, date, onOpen, onAttendance, onDayOff }: {
  doc: Doc; date: string; onOpen: (periodId: string) => void;
  onAttendance: (groupId: string, date: string) => void; onDayOff: () => void;
}) {
  const periods = periodsOf(doc);
  const off = isDayOff(doc, date);
  const wd = weekday(date);
  return (
    <div className="day-view">
      <DayEvents doc={doc} date={date} />
      {off ? (
        <div className="card p-off day-off">
          <b>No lectivo</b>{dayOffNote(doc, date) ? ` · ${dayOffNote(doc, date)}` : ''}
          {holidayOn(doc, date) && !doc.days[date]
            ? <div><small>Es parte de un periodo de vacaciones o festivo. Se cambia en Calendario › 🏖 Vacaciones y festivos.</small></div>
            : <div><button onClick={() => ask(`¿Volver a hacer lectivo el ${longDate(date)}?`).then((ok) => ok && toggleDayOff(date))}>Volver a hacerlo lectivo</button></div>}
        </div>
      ) : periods.map((p) => {
        if (p.label) return <div key={p.id} className="dv-break">{p.start}–{p.end} · {p.label}{/recreo/i.test(p.label) && <SanctionsLine doc={doc} date={date} compact />}</div>;
        const nbId = notebookAt(doc, date, p.id);
        const slot = slotAt(doc, wd, p.id);
        const s = sessionAt(doc, date, p.id);
        const nb = nbId ? doc.notebooks[nbId] : undefined;
        const label = nbId ? notebookLabel(doc, nbId) : slot?.text;
        return (
          <div key={p.id} className={`dv-item${s?.done ? ' done' : ''}${label ? '' : ' empty'}`} style={{ background: notebookColor(doc, nbId) }}>
            <div className="dv-time">{p.start}<br />{p.end}</div>
            <div className="dv-body" role="button" tabIndex={0} onClick={() => onOpen(p.id)}
              onKeyDown={(e) => e.key === 'Enter' && onOpen(p.id)}>
              <div className="p-subj">{label || 'Libre'}{s?.done && <span className="tag ok">dada</span>}</div>
              {s?.title && <div className="dv-title">{s.title}</div>}{s?.plan ? <div className="dv-plan">{s.plan}</div> : !s?.title && nb && <div className="hint">Sin planificar · toca para escribir</div>}
              {s?.homework && <div className="p-hw">📝 Deberes: {s.homework}</div>}
              {!!s?.links?.length && <div className="p-links" onClick={(e) => e.stopPropagation()}>{s.links.filter((l) => !photoIdOf(l)).map((l, i) => <SessionLinkA key={i} l={l} />)}<PhotoStrip links={s.links} /></div>}
              {nb && date <= today() ? <DiaryBox date={date} c={{ periodId: p.id, notebookId: nb.id, session: s }} />
                : s?.diary && <div className="dv-diary">✓ {s.diary}</div>}
            </div>
            {nb && <div className="dv-side"><button className="dv-att" onClick={() => onAttendance(nb.groupId, date)}>Pasar lista</button>
              <PhotoButton small onAdd={(ls) => addSessionPhotos(date, p.id, ls)} />
              <Profe20Button small doc={doc} notebookId={nb.id} text={`${s?.title ?? ''} ${s?.plan ?? ''}`} links={s?.links ?? []} onAdd={(l) => addSessionPhotos(date, p.id, [l])} /></div>}
          </div>
        );
      })}
      {!off && <div className="row"><button onClick={onDayOff}>Marcar este día como no lectivo</button></div>}
    </div>
  );
}

/** Descargar la planificación en PDF: semana, mes, trimestre o entre fechas. */
function PlannerPdfModal({ doc, date, onClose }: { doc: Doc; date: string; onClose: () => void }) {
  const terms = termRanges(date);
  const curTerm = Math.max(0, terms.findIndex((t) => date >= t.from && date <= t.to));
  const [what, setWhat] = useState<'week' | 'month' | 'term' | 'range'>('month');
  const [month, setMonth] = useState(date.slice(0, 7));
  const [termIdx, setTermIdx] = useState(curTerm);
  const [from, setFrom] = useState(terms[curTerm].from);
  const [to, setTo] = useState(terms[curTerm].to);
  const [layout, setLayout] = useState<PlannerPdfOpts['layout']>('weeks');
  const [nbId, setNbId] = useState('');
  const [empty, setEmpty] = useState(false);
  const range = (): { from: string; to: string; title: string } => {
    if (what === 'week') { const m = weekStart(date); return { from: m, to: addDays(m, 4), title: 'Planificación semanal' }; }
    if (what === 'month') {
      const [y, m] = month.split('-').map(Number);
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const name = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}`, title: `Planificación de ${name}` };
    }
    if (what === 'term') return { ...terms[termIdx], title: `Planificación del ${terms[termIdx].name}` };
    return { from, to, title: 'Planificación' };
  };
  const go = () => {
    const r = range();
    if (!r.from || !r.to || r.from > r.to) return notify('Revisa las fechas.');
    exportPlannerPdf(doc, { ...r, layout, notebookId: nbId || undefined, includeEmpty: empty }).catch((e) => notify('No se pudo exportar: ' + (e as Error).message));
    onClose();
  };
  const radio = (k: typeof what, label: string) => <label className="check"><input type="radio" name="pdf-what" checked={what === k} onChange={() => setWhat(k)} /> {label}</label>;
  return (
    <Modal title="Descargar la planificación en PDF" onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={go}>Descargar PDF</button>
    </>}>
      <fieldset className="field"><legend>Qué periodo</legend>
        {radio('week', 'Esta semana')}
        {radio('month', 'Un mes')}
        {what === 'month' && <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />}
        {radio('term', 'Un trimestre')}
        {what === 'term' && <select value={termIdx} onChange={(e) => setTermIdx(+e.target.value)}>
          {terms.map((t, i) => <option key={i} value={i}>{t.name} ({shortDate(t.from)} – {shortDate(t.to)})</option>)}
        </select>}
        {radio('range', 'Entre dos fechas')}
        {what === 'range' && <div className="row"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /> a <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>}
      </fieldset>
      <label className="field"><span>Asignatura</span>
        <select value={nbId} onChange={(e) => setNbId(e.target.value)}>
          <option value="">Todas</option>
          {allNotebooks(doc).map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
        </select>
      </label>
      <fieldset className="field"><legend>Formato</legend>
        <label className="check"><input type="radio" name="pdf-layout" checked={layout === 'weeks'} onChange={() => setLayout('weeks')} /> Horario: una página por semana (apaisado)</label>
        <label className="check"><input type="radio" name="pdf-layout" checked={layout === 'list'} onChange={() => setLayout('list')} /> Lista por días: título, detalle y deberes de cada sesión</label>
        {layout === 'list' && <label className="check"><input type="checkbox" checked={empty} onChange={(e) => setEmpty(e.target.checked)} /> Incluir también las sesiones sin planificar</label>}
      </fieldset>
      <small className="hint">Las fechas de los trimestres son aproximadas; si no cuadran con tu calendario escolar, usa «Entre dos fechas». Los días no lectivos salen marcados.</small>
    </Modal>
  );
}
