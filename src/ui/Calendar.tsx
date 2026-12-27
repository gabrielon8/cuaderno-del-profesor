import { TutoriaPrepModal } from './TutoriaPrep';
import { MeetingPrint } from './Prints';
import { applyPrints, printId } from '../model/prints';
import { useState } from 'react';
import {
  defaultRemind, eventsBetween, eventsOn, eventTime, KINDS, kindInfo, REMIND_ALLDAY, REMIND_TIMED, remindLabel,
  removeEvent, saveEvent, type EventData,
} from '../model/calendar';
import { live } from '../model/grading';
import { addDays, dayOffNote, isDayOff, removeHoliday, saveHoliday, longDate, shortDate, weekStart, weekday } from '../model/planner';
import type { CalEvent, Doc, EventKind } from '../model/types';
import { parseConvocatoria } from '../model/convocatoria';
import { useCalSync } from '../sync/gcal';
import { useSync } from '../sync/sync';
import { today } from './Attendance';
import { ask } from './dialogs';
import { Modal } from './Modal';
import { eventAnnotationId } from '../model/calendar';
import { allNotebooks } from './Planner';
import { openStudent } from './StudentFile';
import { askNotifications, notificationsOn, notificationsSupported } from './reminders';

type Mode = 'month' | 'week' | 'list';
const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const monthTitle = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const firstOfMonth = (d: string) => d.slice(0, 8) + '01';
const addMonths = (d: string, n: number) => {
  const [y, m] = d.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1 + n, 1));
  return x.toISOString().slice(0, 10);
};

const loadMode = (): Mode => {
  try { const m = localStorage.getItem('cuaderno-cal-mode'); if (m === 'month' || m === 'week' || m === 'list') return m; } catch { /* nada */ }
  return typeof window !== 'undefined' && window.innerWidth < 700 ? 'list' : 'month';
};

/** Calendario de eventos: mes, semana y próximos. */
export function CalendarView({ doc, initialEvent }: { doc: Doc; initialEvent?: string }) {
  const [mode, setModeRaw] = useState<Mode>(loadMode);
  const setMode = (m: Mode) => { setModeRaw(m); try { localStorage.setItem('cuaderno-cal-mode', m); } catch { /* nada */ } };
  const t = today();
  const [date, setDate] = useState(t);
  const [edit, setEdit] = useState<EventData | null>(() => (initialEvent && doc.events[initialEvent] ? doc.events[initialEvent] : null));
  const [hidden, setHidden] = useState<Set<EventKind>>(new Set());
  const [notif, setNotif] = useState(notificationsOn());
  const [holidays, setHolidays] = useState(false);
  const [paste, setPaste] = useState(false);
  const drive = useSync();
  const cal = useCalSync();
  const show = (e: CalEvent) => !hidden.has(e.kind);
  const newOn = (d: string) => setEdit({ title: '', date: d, kind: 'tutoria', start: '16:00', endTime: '17:00', remind: defaultRemind('tutoria', false) });

  const nav = mode === 'month'
    ? { prev: () => setDate(addMonths(firstOfMonth(date), -1)), next: () => setDate(addMonths(firstOfMonth(date), 1)), title: monthTitle(date) }
    : mode === 'week'
      ? { prev: () => setDate(addDays(date, -7)), next: () => setDate(addDays(date, 7)), title: `${shortDate(weekStart(date))} – ${shortDate(addDays(weekStart(date), 6))}` }
      : null;

  return (
    <>
      <div className="toolbar">
        <div className="seg">
          <button className={mode === 'month' ? 'on' : ''} onClick={() => setMode('month')}>Mes</button>
          <button className={mode === 'week' ? 'on' : ''} onClick={() => setMode('week')}>Semana</button>
          <button className={mode === 'list' ? 'on' : ''} onClick={() => setMode('list')}>Próximos</button>
        </div>
        {nav && <div className="navgrp">
          <button onClick={nav.prev} aria-label="Anterior">◀</button>
          <b className="cal-title">{nav.title}</b>
          <button onClick={nav.next} aria-label="Siguiente">▶</button>
        </div>}
        {nav && <button onClick={() => setDate(t)}>Hoy</button>}
        <span className="spacer" />
        <button onClick={() => setHolidays(true)}>🏖 Vacaciones y festivos</button>
        <button onClick={() => setPaste(true)}>📋 Pegar convocatoria</button>
        <button className="primary" onClick={() => newOn(mode === 'month' && firstOfMonth(date) !== firstOfMonth(t) ? firstOfMonth(date) : t)}>+ Evento</button>
      </div>
      <div className="chips cal-legend">
        {KINDS.map((k) => (
          <button key={k.k} className={`chip${hidden.has(k.k) ? ' off' : ''}`} style={{ background: hidden.has(k.k) ? '#fff' : k.bg, borderColor: k.color }}
            title={hidden.has(k.k) ? 'Mostrar' : 'Ocultar'}
            onClick={() => { const h = new Set(hidden); h.has(k.k) ? h.delete(k.k) : h.add(k.k); setHidden(h); }}>
            <span className="dot" style={{ background: k.color }} /> {k.label}
          </button>
        ))}
      </div>

      {!live(doc.holidays ?? {}).length && (
        <div className="info-box">🏖 Aún no has puesto las vacaciones ni los festivos.
          <button className="small" onClick={() => setHolidays(true)}>Añadir vacaciones y festivos</button></div>
      )}
      {mode === 'month' ? <MonthGrid doc={doc} date={date} show={show} onDay={newOn} onEvent={setEdit} />
        : mode === 'week' ? <WeekList doc={doc} date={date} show={show} onDay={newOn} onEvent={setEdit} />
          : <Upcoming doc={doc} show={show} onEvent={setEdit} />}

      <div className="hint cal-status">
        {drive.phase === 'off' ? <>Google Calendar: sin conectar. Conecta Google en «💾 Copias y datos» para que los eventos salgan también en tu Google Calendar.</>
          : cal.phase === 'off' ? <>Google Calendar desactivado (se activa en «💾 Copias y datos»).</>
            : cal.phase === 'error' || cal.phase === 'needs-consent' ? <span className="err">Google Calendar: {cal.phase === 'needs-consent' ? 'falta tu permiso (en «💾 Copias y datos»).' : cal.error}</span>
              : <>Sincronizado con Google Calendar{cal.lastSync ? ` · ${new Date(cal.lastSync).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : ''}.</>}
        {' '}
        {notificationsSupported() && !notif && <button className="small" onClick={() => askNotifications().then(setNotif)}>🔔 Activar avisos en este dispositivo</button>}
        {notif && <>🔔 Avisos activados en este dispositivo.</>}
      </div>

      {paste && <PasteConvocatoria onClose={() => setPaste(false)} onRead={(e) => { setPaste(false); setEdit(e); }} />}
      {edit && <EventEditor key={edit.id ?? 'new'} doc={doc} initial={edit} onClose={() => setEdit(null)} />}
      {holidays && <HolidaysEditor doc={doc} onClose={() => setHolidays(false)} />}
    </>
  );
}

function Chip({ e, onClick, compact }: { e: CalEvent; onClick: () => void; compact?: boolean }) {
  const k = kindInfo(e.kind);
  return (
    <button className={`ev-chip${e.start ? '' : ' allday'}`} style={{ background: e.start ? k.bg : k.color, color: e.start ? '#222' : '#fff', borderLeftColor: k.color }}
      title={`${k.label} · ${eventTime(e)} · ${e.title}${e.notes ? `\n📝 ${e.notes}` : ''}`} onClick={(x) => { x.stopPropagation(); onClick(); }}>
      {e.start && <b>{e.start}</b>} {compact && e.title.length > 22 ? e.title.slice(0, 21) + '…' : e.title}{e.notes ? ' 📝' : ''}
    </button>
  );
}

interface ViewProps { doc: Doc; date: string; show: (e: CalEvent) => boolean; onDay: (d: string) => void; onEvent: (e: CalEvent) => void }

function MonthGrid({ doc, date, show, onDay, onEvent }: ViewProps) {
  const first = firstOfMonth(date);
  const start = weekStart(first);
  const month = first.slice(0, 7);
  const t = today();
  const weeks: string[][] = [];
  for (let d = start; d.slice(0, 7) <= month || weeks.length < 5; d = addDays(d, 7)) {
    weeks.push([0, 1, 2, 3, 4, 5, 6].map((i) => addDays(d, i)));
    if (weeks.length >= 6) break;
  }
  return (
    <div className="month">
      {WEEK.map((w) => <div key={w} className="m-head">{w}</div>)}
      {weeks.flat().map((d) => {
        const evs = eventsOn(doc, d).filter(show);
        const cls = ['m-day', d.slice(0, 7) !== month ? 'other' : '', weekday(d) > 5 || isDayOff(doc, d) ? 'off' : '', d === t ? 'today' : ''].join(' ');
        return (
          <div key={d} className={cls} role="button" tabIndex={0} onClick={() => onDay(d)} onKeyDown={(e) => e.key === 'Enter' && onDay(d)}
            title={isDayOff(doc, d) ? dayOffNote(doc, d) || 'No lectivo' : 'Añadir evento este día'}>
            <span className="m-num">{Number(d.slice(8))}</span>
            {weekday(d) <= 5 && dayOffNote(doc, d) && <span className="m-off">{dayOffNote(doc, d)}</span>}
            {evs.slice(0, 4).map((e) => <Chip key={e.id} e={e} compact onClick={() => onEvent(e)} />)}
            {evs.length > 4 && <small>+{evs.length - 4} más</small>}
          </div>
        );
      })}
    </div>
  );
}

function WeekList({ doc, date, show, onDay, onEvent }: ViewProps) {
  const monday = weekStart(date);
  const t = today();
  return (
    <div className="week-list">
      {[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const d = addDays(monday, i);
        const evs = eventsOn(doc, d).filter(show);
        return (
          <div key={d} className={`w-day${d === t ? ' today' : ''}${i > 4 || isDayOff(doc, d) ? ' off' : ''}`}>
            <div className="w-head"><b>{longDate(d)}</b>{isDayOff(doc, d) && <small> · No lectivo{dayOffNote(doc, d) ? `: ${dayOffNote(doc, d)}` : ''}</small>}
              <span className="spacer" /><button className="small" onClick={() => onDay(d)}>+</button></div>
            {evs.map((e) => <EventRow key={e.id} doc={doc} e={e} onClick={() => onEvent(e)} />)}
          </div>
        );
      })}
    </div>
  );
}

function Upcoming({ doc, show, onEvent }: { doc: Doc; show: (e: CalEvent) => boolean; onEvent: (e: CalEvent) => void }) {
  const t = today();
  const evs = eventsBetween(doc, t, addDays(t, 90)).filter(show);
  if (!evs.length) return <p className="hint">No hay eventos en los próximos 3 meses. Pulsa «+ Evento» para añadir uno.</p>;
  const days = [...new Set(evs.map((e) => (e.date < t ? t : e.date)))];
  return (
    <div className="week-list">
      {days.map((d) => (
        <div key={d} className={`w-day${d === t ? ' today' : ''}`}>
          <div className="w-head"><b>{d === t ? 'Hoy' : d === addDays(t, 1) ? 'Mañana' : longDate(d)}</b></div>
          {evs.filter((e) => (e.date < t ? t : e.date) === d).map((e) => <EventRow key={e.id} doc={doc} e={e} onClick={() => onEvent(e)} />)}
        </div>
      ))}
    </div>
  );
}

/** Para quién es: grupo o asignatura y alumno. */
export function eventWho(doc: Doc, e: CalEvent): string {
  const parts: string[] = [];
  const nb = e.notebookId ? doc.notebooks[e.notebookId] : undefined;
  if (nb && !nb._del) parts.push(`${nb.subject} · ${doc.groups[nb.groupId]?.name ?? ''}`);
  else if (e.groupId && doc.groups[e.groupId] && !doc.groups[e.groupId]._del) parts.push(doc.groups[e.groupId].name);
  const s = e.studentId ? doc.students[e.studentId] : undefined;
  if (s && !s._del) parts.push(`${s.firstName} ${s.lastName}`);
  return parts.join(' · ');
}

function EventRow({ doc, e, onClick }: { doc: Doc; e: CalEvent; onClick: () => void }) {
  const k = kindInfo(e.kind);
  const who = eventWho(doc, e);
  return (
    <button className="ev-row" style={{ borderLeftColor: k.color }} onClick={onClick}>
      <span className="ev-time">{eventTime(e)}</span>
      <span className="ev-main"><b>{e.title}</b>
        <small><span className="dot" style={{ background: k.color }} /> {k.label}{who ? ` · ${who}` : ''}{e.place ? ` · ${e.place}` : ''}
          {e.end && e.end !== e.date ? ` · hasta el ${shortDate(e.end)}` : ''}{e.remind?.length ? ' · 🔔' : ''}</small>
        {e.notes && <span className="ev-note">📝 {e.notes.length > 140 ? e.notes.slice(0, 139) + '…' : e.notes}</span>}
      </span>
    </button>
  );
}

/** Crear o editar un evento. */
export function EventEditor({ doc, initial, onClose }: { doc: Doc; initial: EventData; onClose: () => void }) {
  const [e, setE] = useState<EventData>(initial);
  const [touchedRemind, setTouchedRemind] = useState(!!initial.id);
  const [prep, setPrep] = useState(false);
  const [draft, setDraft] = useState(false);
  const meeting = initial.id ? doc.prints?.[printId(initial.id)] : undefined;
  const [toFile, setToFile] = useState(() => (initial.id ? !!doc.annotations[eventAnnotationId(initial.id)] && !doc.annotations[eventAnnotationId(initial.id)]._del : true));
  const set = (p: Partial<EventData>) => setE((x) => ({ ...x, ...p }));
  const allDay = !e.start;
  const k = kindInfo(e.kind);
  const nbs = allNotebooks(doc);
  const groups = live(doc.groups).sort((a, b) => a.order - b.order);
  const forGroup = e.notebookId ? doc.notebooks[e.notebookId]?.groupId : e.groupId;
  const students = live(doc.students).filter((s) => !forGroup || s.groupId === forGroup)
    .sort((a, b) => (doc.groups[a.groupId]?.order ?? 0) - (doc.groups[b.groupId]?.order ?? 0) || a.lastName.localeCompare(b.lastName, 'es'));
  const options = allDay ? REMIND_ALLDAY : REMIND_TIMED;
  const remind = e.remind ?? [];
  const ok = e.title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && (!e.end || e.end >= e.date) && (allDay || !e.endTime || (e.end && e.end > e.date) || e.endTime > e.start!);

  const setKind = (kind: EventKind) => set({ kind, ...(touchedRemind ? {} : { remind: defaultRemind(kind, allDay) }) });
  const setAllDay = (v: boolean) => set(v
    ? { start: undefined, endTime: undefined, remind: touchedRemind ? remind.filter((m) => REMIND_ALLDAY.some((r) => r.min === m)) : defaultRemind(e.kind, true) }
    : { start: '16:00', endTime: '17:00', remind: touchedRemind ? remind.filter((m) => REMIND_TIMED.some((r) => r.min === m)) : defaultRemind(e.kind, false) });
  const who = e.notebookId ? `n:${e.notebookId}` : e.groupId ? `g:${e.groupId}` : '';

  return (
    <Modal title={initial.id ? 'Editar evento' : 'Nuevo evento'} onClose={onClose} actions={<>
      {initial.id && <button className="danger" onClick={() => ask(`¿Borrar «${initial.title}»? También se borra de Google Calendar. Se puede deshacer.`)
        .then((y) => { if (y) { removeEvent(initial.id!); onClose(); } })}>Borrar</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!ok} onClick={() => { saveEvent({ ...e, title: e.title.trim() }, { toFile }); onClose(); }}>Guardar</button>
    </>}>
      <label className="field"><span>Título</span>
        <input autoFocus value={e.title} onChange={(x) => set({ title: x.target.value })} placeholder="p. ej. Tutoría con la familia de…, Examen tema 3, Claustro" />
      </label>
      <div className="field"><span>Tipo</span>
        <div className="chips">
          {KINDS.map((x) => (
            <button key={x.k} type="button" className="chip" aria-pressed={e.kind === x.k}
              style={e.kind === x.k ? { background: x.color, color: '#fff', borderColor: x.color } : { background: x.bg, borderColor: x.color }}
              onClick={() => setKind(x.k)}>{x.label}</button>
          ))}
        </div>
      </div>
      <div className="row wrap">
        <label className="field"><span>Fecha</span><input type="date" value={e.date} onChange={(x) => x.target.value && set({ date: x.target.value })} /></label>
        {!allDay && <>
          <label className="field"><span>Empieza</span><input type="time" value={e.start} onChange={(x) => x.target.value && set({ start: x.target.value })} /></label>
          <label className="field"><span>Acaba</span><input type="time" value={e.endTime ?? ''} onChange={(x) => set({ endTime: x.target.value || undefined })} /></label>
        </>}
      </div>
      <label className="check"><input type="checkbox" checked={allDay} onChange={(x) => setAllDay(x.target.checked)} /> Todo el día</label>
      <label className="check"><input type="checkbox" checked={!!e.end} onChange={(x) => set({ end: x.target.checked ? addDays(e.date, 1) : undefined })} /> Dura varios días</label>
      {e.end && <label className="field"><span>Hasta el (incluido)</span><input type="date" min={e.date} value={e.end} onChange={(x) => x.target.value && set({ end: x.target.value })} /></label>}

      <label className="field"><span>Grupo o asignatura (opcional)</span>
        <select value={who} onChange={(x) => {
          const v = x.target.value;
          const st = e.studentId ? doc.students[e.studentId] : undefined;
          const gid = v.startsWith('n:') ? doc.notebooks[v.slice(2)]?.groupId : v.startsWith('g:') ? v.slice(2) : undefined;
          set({ notebookId: v.startsWith('n:') ? v.slice(2) : undefined, groupId: v.startsWith('g:') ? v.slice(2) : undefined,
            studentId: st && gid && st.groupId !== gid ? undefined : e.studentId });
        }}>
          <option value="">— Ninguno —</option>
          {groups.length > 0 && <optgroup label="Grupos">{groups.map((g) => <option key={g.id} value={`g:${g.id}`}>{g.name}</option>)}</optgroup>}
          {nbs.length > 0 && <optgroup label="Asignaturas">{nbs.map((n) => <option key={n.id} value={`n:${n.id}`}>{n.label}</option>)}</optgroup>}
        </select>
      </label>
      {(e.kind === 'tutoria' || e.studentId) && students.length > 0 && (
        <label className="field"><span>Alumno (opcional{e.kind === 'tutoria' ? '; en tutorías, sale en su ficha' : ''})</span>
          <div className="row">
            <select value={e.studentId ?? ''} onChange={(x) => set({ studentId: x.target.value || undefined })} style={{ flex: 1 }}>
              <option value="">— Ninguno —</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.lastName}, {s.firstName}{forGroup ? '' : ` (${doc.groups[s.groupId]?.name ?? ''})`}</option>)}
            </select>
            {e.studentId && <button className="small" type="button" onClick={() => openStudent(e.studentId!)}>Ficha</button>}
            {e.studentId && e.kind === 'tutoria' && <button className="small ask" type="button" onClick={() => setPrep(true)}>🗒 Preparar</button>}
          </div>
        </label>
      )}
      {meeting && !meeting._del && meeting.kind === 'reunion' && <button className="ask" type="button" onClick={() => { applyPrints(today()); setDraft(true); }}>🤝 Ver el borrador para esta reunión</button>}
      {draft && meeting && <MeetingPrint doc={doc} it={meeting} onClose={() => setDraft(false)} />}
      <label className="field"><span>Lugar (opcional)</span><input value={e.place ?? ''} onChange={(x) => set({ place: x.target.value })} placeholder="p. ej. Aula 3.º, sala de profesores, videollamada" /></label>
      <label className="field"><span>📝 Nota del evento (opcional)</span>
        <textarea rows={5} value={e.notes ?? ''} onChange={(x) => set({ notes: x.target.value })} placeholder={NOTE_HINT[e.kind]} />
      </label>
      {e.kind === 'reunion' && !e.personal && <label className="field"><span>🤝 Qué se trató y acuerdos</span>
        <textarea rows={4} value={e.acuerdos ?? ''} onChange={(x) => set({ acuerdos: x.target.value })} placeholder="Se rellena después de la reunión. Sale en 📁 Documentación › Cuaderno de reuniones." />
      </label>}
      {prep && e.studentId && <TutoriaPrepModal studentId={e.studentId} onClose={() => setPrep(false)} />}
      {e.studentId && doc.students[e.studentId] && (
        <label className="check"><input type="checkbox" checked={toFile} onChange={(x) => setToFile(x.target.checked)} />
          Guardar la nota también en la ficha de {doc.students[e.studentId].firstName}{e.kind === 'tutoria' ? ' (como 👪 Familia)' : ''}</label>
      )}

      <div className="field"><span>Avisos {remind.length ? '' : '(ninguno)'}</span>
        <div className="chips">
          {options.map((r) => {
            const on = remind.includes(r.min);
            return <button key={r.min} type="button" className="chip" aria-pressed={on}
              style={on ? { background: k.color, color: '#fff', borderColor: k.color } : undefined}
              onClick={() => { setTouchedRemind(true); set({ remind: on ? remind.filter((m) => m !== r.min) : [...remind, r.min] }); }}>🔔 {r.label}</button>;
          })}
          {remind.filter((m) => !options.some((r) => r.min === m)).map((m) => (
            <button key={m} type="button" className="chip" aria-pressed style={{ background: k.color, color: '#fff' }}
              onClick={() => { setTouchedRemind(true); set({ remind: remind.filter((x) => x !== m) }); }}>🔔 {remindLabel(m, allDay)} ✕</button>
          ))}
        </div>
        <small>Avisan en este dispositivo con la app abierta y, si está conectado, en tu móvil a través de Google Calendar.</small>
      </div>
    </Modal>
  );
}

const NOTE_HINT: Record<EventKind, string> = {
  tutoria: 'Qué se habló, acuerdos con la familia, próximos pasos…',
  examen: 'Qué entra, páginas, material que necesitan…',
  reunion: 'Orden del día, acuerdos, qué me toca hacer…',
  salida: 'Autorizaciones, dinero, horario de salida y vuelta, qué llevar…',
  formacion: 'Qué se vio, enlaces, ideas para clase…',
  otro: 'Qué preparar, de qué se habló…',
};

const QUICK_NAMES = ['Navidad', 'Semana Santa', 'Puente', 'Festivo', 'Día no lectivo'];

/** Periodos de vacaciones y festivos: se ven sombreados y el planificador se los salta. */
function HolidaysEditor({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const list = live(doc.holidays ?? {}).sort((a, b) => a.from.localeCompare(b.from));
  const blank = { id: undefined as string | undefined, name: '', from: '', to: '' };
  const [f, setF] = useState(blank);
  const ok = f.name.trim() && /^\d{4}-\d{2}-\d{2}$/.test(f.from) && (!f.to || f.to >= f.from);
  const save = () => { if (!ok) return; saveHoliday({ id: f.id, name: f.name, from: f.from, to: f.to || f.from }); setF(blank); };
  const range = (a: string, b: string) => (a === b ? longDate(a) : `${shortDate(a)} – ${shortDate(b)}`);
  const overlap = f.from && list.find((h) => h.id !== f.id && h.from <= (f.to || f.from) && f.from <= h.to);
  return (
    <Modal wide title="🏖 Vacaciones y festivos" onClose={onClose} actions={<button className="primary" onClick={onClose}>Hecho</button>}>
      <p className="hint">Los días de estos periodos salen sombreados en el calendario y el planificador, y al retrasar o adelantar
        sesiones se los salta. Las fechas oficiales las publica la Comunidad de Madrid en el calendario escolar de cada curso;
        los festivos locales, tu ayuntamiento.</p>
      {list.length ? (
        <ul className="hol-list">
          {list.map((h) => (
            <li key={h.id}>
              <span><b>{h.name}</b> <small>{range(h.from, h.to)}</small></span>
              <span className="spacer" />
              <button className="small" onClick={() => setF({ id: h.id, name: h.name, from: h.from, to: h.to === h.from ? '' : h.to })}>Editar</button>
              <button className="small" aria-label={`Borrar ${h.name}`} onClick={() => ask(`¿Borrar «${h.name}»? Esos días volverán a ser lectivos. Se puede deshacer.`).then((y) => y && removeHoliday(h.id))}>✕</button>
            </li>
          ))}
        </ul>
      ) : <p className="muted">Aún no hay periodos. Añade, por ejemplo, Navidad, Semana Santa y los festivos.</p>}
      <div className="card">
        <h4>{f.id ? 'Editar periodo' : 'Añadir periodo o festivo'}</h4>
        <div className="chips">{QUICK_NAMES.map((n) => <button key={n} type="button" className="chip" aria-pressed={f.name === n} onClick={() => setF({ ...f, name: n })}>{n}</button>)}</div>
        <div className="row wrap">
          <label className="field"><span>Nombre</span><input value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} placeholder="p. ej. Navidad, San Isidro" /></label>
          <label className="field"><span>Desde</span><input type="date" value={f.from} onChange={(x) => setF({ ...f, from: x.target.value })} /></label>
          <label className="field"><span>Hasta (incluido; vacío si es un día)</span><input type="date" min={f.from} value={f.to} onChange={(x) => setF({ ...f, to: x.target.value })} /></label>
        </div>
        {overlap && <p className="hint">Se solapa con «{overlap.name}».</p>}
        <div className="row">
          {f.id && <button onClick={() => setF(blank)}>Cancelar</button>}
          <button className="primary" disabled={!ok} onClick={save}>{f.id ? 'Guardar cambios' : 'Añadir'}</button>
        </div>
      </div>
    </Modal>
  );
}

/** «📋 Pegar convocatoria»: el texto del correo se lee aquí mismo (no sale del dispositivo) y abre el evento para revisarlo. */
function PasteConvocatoria({ onClose, onRead }: { onClose: () => void; onRead: (e: EventData) => void }) {
  const [text, setText] = useState('');
  const [warn, setWarn] = useState<{ e: EventData; msg: string } | null>(null);
  const read = () => {
    const r = parseConvocatoria(text, today());
    const miss = [!r.found.date && 'el día (he puesto hoy)', !r.found.time && 'la hora (lo he dejado de todo el día)'].filter(Boolean);
    if (!r.found.date) { setWarn({ e: r.event, msg: `No he encontrado ${miss.join(' ni ')}. Revísalo en el evento.` }); return; }
    onRead(r.event);
  };
  return (
    <Modal wide title="📋 Pegar convocatoria" onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      {warn ? <button className="primary" onClick={() => onRead(warn.e)}>Abrir el evento igualmente</button>
        : <button className="primary" disabled={!text.trim()} onClick={read}>Leer y crear el evento</button>}
    </>}>
      <p className="hint">Copia el correo de la convocatoria (claustro, CCP, reunión de ciclo, junta, formación…) y pégalo aquí. La app busca el día, la hora, el lugar y el orden del día, y te abre el evento para que lo revises antes de guardarlo. El texto se lee en este dispositivo: no se manda a ningún sitio.</p>
      <textarea rows={12} value={text} onChange={(e) => { setText(e.target.value); setWarn(null); }} placeholder={'Asunto: Convocatoria claustro ordinario\nSe convoca claustro ordinario el jueves 14 de enero a las 14:00 h en la sala de profesores.\nOrden del día: …'} style={{ width: '100%' }} />
      {warn && <p className="warn">{warn.msg}</p>}
    </Modal>
  );
}
