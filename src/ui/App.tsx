import { applyWatchRules } from '../model/watch';
import { gameConn, gamePanelUrl } from '../model/game';
import { profileOf } from '../model/profile';
import { AlertsCard, WatchRules } from './Alerts';
import { alertsOverview } from '../model/alerts';
import { useEffect, useRef, useState } from 'react';
import { applyPrints } from '../model/prints';
import { PrintsView } from './Prints';
import { syncDigest } from '../model/digest';
import { createGroup, createNotebook, DEFAULT_CATEGORIES, ensureListNumbers } from '../model/actions';
import { applyTemplate, builtinTopic, copyNotebookStructure, templatesFor } from '../model/templates';
import { TemplatesModal, WeightWarnings } from './Templates';
import { live } from '../model/grading';
import { getDoc, localBackup, redo, undo, useStore } from '../model/store';
import type { Doc, Node } from '../model/types';
import { Attendance } from './Attendance';
import { Backups } from './Backups';
import { FinalGrid, Grid, setNameStyle } from './Grid';
import { RubricLibrary } from './Rubrics';
import { GroupSettings, NotebookSettings } from './Settings';
import { exportNotebookXlsx, exportPdf } from '../model/export';
import { notify } from './dialogs';
import { onClaudeLog } from '../sync/sync';
import { SyncBadge } from '../sync/DrivePanel';
import { RequestsModal } from './Requests';
import { Modal, PromptModal } from './Modal';
import { TodoBoard, TodoChip } from './Todos';
import { pendingTodos, toggleTodo } from '../model/todos';
import { MiDia } from './MiDia';
import { garminAuto } from '../sync/garmin';
import { hasMiDia } from '../model/midia';
import { NotesView } from './Notes';
import { ResourcesView } from './Resources';
import { ChecklistsView } from './Checklists';
import { FamiliesView } from './Families';
import { SanctionChip, SanctionsView } from './Sanctions';
import { AddNodeForm, NodeEditor } from './NodeEditor';
import { WeightsEditor } from './Weights';
import { addNextTopic, nextTopicNumber } from '../model/templates';

function addTopic(termId: string, subject: string) {
  const r = addNextTopic(termId, subject);
  if (r) notify(`Añadido «${r.name}». Entra en la nota final a partes iguales: puedes cambiar los % en «Nota final ⚙». Se deshace con ↶.`);
}
import { Students } from './Students';
import { DialogHost } from './dialogs';
import { FileViewerHost } from './FileViewer';
import { PhotoHost } from './Photos';
import { PrivacyButton, PrivateShell } from './Privacy';
import { usePrivacy, whenPublic } from './privacyState';
import { StudentFileHost } from './StudentFile';
import { ClassroomPlan } from './Seating';
import { loadDemo } from '../model/demo';
import { needsWelcome, Welcome } from './Welcome';
import { CriteriaGrid, CurriculumBrowser } from './Curriculum';
import { Diary } from './Diary';
import { DocsView } from './Docs';
import { NotebookJunta } from './Junta';
import { GroupJunta } from './Informes';
import { Planner, notebookColor } from './Planner';
import { notebookAt, periodsOf, sessionAt } from '../model/planner';
import { notebookLabel } from '../model/export';
import { today } from './Attendance';
import { CalendarView } from './Calendar';
import { ReminderBar, startReminders } from './reminders';
import { eventsBetween, eventTime, kindInfo } from '../model/calendar';
import { addDays, longDate } from '../model/planner';
import { widgetData } from '../model/widget';
import { openCloseDay } from '../model/closeDay';
import { CloseDay } from './CloseDay';
import { isNativeApp, nativeTakeDone, nativeCanNotify, nativeNotifySetup, nativeSchedule, nativeNotifyPermission, nativeTakeLaunch, nativeWidget, onNativeLaunch } from '../native';
import { alertsVia, localAlerts } from '../model/phoneAlerts';

type View =
  | { k: 'home' }
  | { k: 'backups' }
  | { k: 'rubrics' }
  | { k: 'planner'; date?: string; mode?: 'day' | 'diary' }
  | { k: 'docs' }
  | { k: 'close'; date?: string }
  | { k: 'calendar'; eventId?: string }
  | { k: 'todos' }
  | { k: 'midia' }
  | { k: 'prints' }
  | { k: 'notes' }
  | { k: 'resources' }
  | { k: 'curriculum' }
  | { k: 'group'; groupId: string; tab: 'students' | 'attendance' | 'junta' | 'plano' | 'listas' | 'familias' | 'castigos' | 'vigilar'; date?: string }
  | { k: 'notebook'; notebookId: string; termId?: string };

const loadView = (): View => {
  try { return JSON.parse(localStorage.getItem('cuaderno-view') ?? '') as View; } catch { return { k: 'home' }; }
};

export function App() {
  const { doc, canUndo, canRedo, undoLabel, redoLabel } = useStore();
  const [view, setViewRaw] = useState<View>(loadView);
  const [menu, setMenu] = useState(false);
  const privacy = usePrivacy();
  const [editNode, setEditNode] = useState<Node | null>(null);
  const [addInside, setAddInside] = useState<Node | null>(null);
  const [editFinal, setEditFinal] = useState<string | null>(null);
  const finalSave = useRef<(() => boolean) | null>(null);
  const [dialog, setDialog] = useState<null | 'group' | { notebookFor: string } | { addTop: string } | { nbSettings: string } | { groupSettings: string } | { exportFor: string; termId: string } | { requests: { groupId?: string; notebookId?: string } } | { templates: string; termId: string }>(null);
  // Reglas de vigilancia: si alguna salta, crea su tarea (una vez).
  useEffect(() => { const t = setTimeout(() => applyWatchRules(today()), 300); return () => clearTimeout(t); }, [doc]);
  // Cómo se ven los nombres en las listas (ajuste «nombres»).
  setNameStyle(doc.settings?.nombres && !doc.settings.nombres._del ? doc.settings.nombres.style : undefined);
  // Número de lista para los alumnos que aún no lo tienen.
  useEffect(() => { const t = setTimeout(() => ensureListNumbers(), 500); return () => clearTimeout(t); }, [doc]);
  // 🖨 Imprimir: prepara lo de las tutorías y juntas que se acercan (y su aviso la víspera).
  useEffect(() => { const t = setTimeout(() => applyPrints(today()), 500); return () => clearTimeout(t); }, [doc]);
  // Avisos de tareas a horas fijas (eventos de Google Calendar con aviso).
  useEffect(() => {
    const run = () => { const n = new Date(); syncDigest(today(), `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`); };
    const t = setTimeout(run, 800); return () => clearTimeout(t);
  }, [doc]);
  // Widget «Hoy» del escritorio (app nativa): se le mandan las clases, las tareas y el grupo de pasar lista.
  useEffect(() => {
    if (!isNativeApp()) return;
    const t = setTimeout(() => nativeWidget(widgetData(doc, today())), 1500); return () => clearTimeout(t);
  }, [doc]);
  // Avisos propios del móvil (app nativa 2.3+): si se ha elegido, la app programa los avisos de los próximos días.
  // El widget ha pedido dictar.
  const [listen, setListen] = useState(false);
  const [planWeek, setPlanWeek] = useState(false); // el aviso del domingo
  const via = alertsVia(doc);
  useEffect(() => {
    if (!nativeCanNotify()) return;
    // Los avisos de tareas los da siempre la app (no van a Google Calendar); los de eventos, solo si se ha elegido.
    const t = setTimeout(async () => {
      const list = localAlerts(doc, Date.now(), 8, 60, via !== 'app');
      if (list.length) await nativeNotifyPermission(true);
      nativeSchedule(list);
    }, 2000);
    return () => clearTimeout(t);
  }, [doc, via]);
  // «Cerrar el día» se abre desde Inicio, el planificador y su tarea.
  useEffect(() => {
    const f = (e: Event) => setView({ k: 'close', date: (e as CustomEvent).detail });
    window.addEventListener('cuaderno:cerrar-dia', f); return () => window.removeEventListener('cuaderno:cerrar-dia', f);
  }, []);
  // Al tocar el widget, la app se abre donde toca.
  useEffect(() => {
    if (!isNativeApp()) return;
    const openTo = (o: string) => {
      if (o === 'midia') setView({ k: 'midia' });
      else if (o === 'semana') { setView({ k: 'midia' }); setPlanWeek(true); }
      else if (o === 'dictar') { setView({ k: 'midia' }); setListen(true); }
      // El icono «Cuaderno» sale de «Mi día» y vuelve al cole.
      else if (o === 'cuaderno') setViewRaw((cur) => (cur.k === 'midia' ? { k: 'home' } : cur));
      else if (o.startsWith('lista:')) setView({ k: 'group', groupId: o.slice(6), tab: 'attendance', date: today() });
      else if (o.startsWith('nb:')) setView({ k: 'notebook', notebookId: o.slice(3) });
      else if (o === 'tareas') setView({ k: 'todos' });
      else if (o === 'planificador') setView({ k: 'planner' });
      else if (o.startsWith('dia:')) setView({ k: 'planner', date: o.slice(4), mode: 'day' });
      else if (o.startsWith('cerrar:')) setView({ k: 'close', date: o.slice(7) });
      else if (o === 'imprimir') setView({ k: 'prints' });
      else if (o.startsWith('vigilar:')) setView({ k: 'group', groupId: o.slice(8), tab: 'vigilar' });
      else if (o.startsWith('evento:')) setView({ k: 'calendar', eventId: o.slice(7) });
      else if (o === 'calendario') setView({ k: 'calendar' });
    };
    const go = async () => {
      // Lo tachado en el widget «Tareas» se marca como hecho aquí.
      for (const id of await nativeTakeDone()) { const t = getDoc().todos[id]; if (t && !t._del && !t.done) toggleTodo(id, today()); }
      const o = await nativeTakeLaunch(); if (o) openTo(o);
      garminAuto(today());
    };
    const offN = nativeNotifySetup(openTo);
    go();
    const off = onNativeLaunch(go);
    const vis = () => { if (document.visibilityState === 'visible') go(); };
    document.addEventListener('visibilitychange', vis);
    return () => { off(); offN(); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const setView = (v: View) => { setViewRaw(v); try { localStorage.setItem('cuaderno-view', JSON.stringify(v)); } catch { /* sin almacenamiento */ } setMenu(false); };

  // Órdenes de Claude aplicadas al sincronizar: se enseña qué ha hecho.
  useEffect(() => onClaudeLog((l) => whenPublic(() => notify(['✦ Claude ha apuntado:', ...l.hecho.map((h) => `• ${h}`),
    ...(l.problemas.length ? ['', 'No pudo:', ...l.problemas.map((p) => `• ${p}`)] : [])].join('\n')))), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); undo(); }
      if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', k);
    const t = setInterval(() => void localBackup(), 60 * 60 * 1000);
    void localBackup();
    startReminders();
    return () => { window.removeEventListener('keydown', k); clearInterval(t); };
  }, []);

  // Modo privacidad: se pinta otra pantalla aparte, que solo tiene lo que pueden ver los alumnos.
  if (privacy && privacy !== 'blur') return <PrivateShell doc={doc} mode={privacy} />;

  const groups = live(doc.groups).sort((a, b) => a.order - b.order);
  const notebooksOf = (gid: string) => live(doc.notebooks).filter((n) => n.groupId === gid).sort((a, b) => a.order - b.order);

  // Si lo que se estaba viendo ya no existe (borrado, otro dispositivo), volver a inicio.
  const valid =
    view.k === 'notebook' ? !!doc.notebooks[view.notebookId] && !doc.notebooks[view.notebookId]._del
    : view.k === 'group' ? !!doc.groups[view.groupId] && !doc.groups[view.groupId]._del : true;
  const v: View = valid ? view : { k: 'home' };

  let title = 'Cuaderno';
  let body: JSX.Element;
  if (v.k === 'notebook') {
    const nb = doc.notebooks[v.notebookId];
    const g = doc.groups[nb.groupId];
    const terms = live(doc.terms).filter((t) => t.notebookId === nb.id).sort((a, b) => a.order - b.order);
    const special = v.termId === 'final' || v.termId === 'criterios' || v.termId === 'diario' || v.termId === 'junta';
    const termId = special ? v.termId : v.termId && doc.terms[v.termId] && !doc.terms[v.termId]._del ? v.termId : terms[0]?.id;
    const isTerm = !!termId && !special;
    const nav = {
      onOpenNotebook: (id: string) => setView({ k: 'notebook', notebookId: id }),
      onAttendance: (groupId: string, date: string) => setView({ k: 'group', groupId, tab: 'attendance', date }),
    };
    title = `${g?.name ?? ''} · ${nb.subject}`;
    body = (
      <>
        <div className="tabs">
          {terms.map((t) => (
            <button key={t.id} className={t.id === termId ? 'tab on' : 'tab'} onClick={() => setView({ ...v, termId: t.id })}>{t.name}</button>
          ))}
          <button className={termId === 'final' ? 'tab on final-tab' : 'tab final-tab'} onClick={() => setView({ ...v, termId: 'final' })}>Final</button>
          <button className={termId === 'criterios' ? 'tab on extra-tab' : 'tab extra-tab'} onClick={() => setView({ ...v, termId: 'criterios' })}>Competencias</button>
          <button className={termId === 'junta' ? 'tab on extra-tab' : 'tab extra-tab'} onClick={() => setView({ ...v, termId: 'junta' })}>Junta</button>
          <button className={termId === 'diario' ? 'tab on extra-tab' : 'tab extra-tab'} onClick={() => setView({ ...v, termId: 'diario' })}>Diario</button>
          <span className="spacer" />
          {isTerm && <button className="primary" title="Añade el siguiente tema con las mismas categorías que el último y lo mete en la nota final"
            onClick={() => addTopic(termId!, nb.subject)}>+ Tema {nextTopicNumber(doc, termId!)}</button>}
          {isTerm && <button onClick={() => setDialog({ addTop: termId })}>+ Carpeta / columna</button>}
          {isTerm && <button onClick={() => setDialog({ templates: nb.id, termId: termId! })}>Plantillas</button>}
          {(isTerm || termId === 'final') && <button onClick={() => setDialog({ exportFor: nb.id, termId: termId! })}>Exportar</button>}
          <button title="Ajustes del cuaderno" onClick={() => setDialog({ nbSettings: nb.id })}>⚙ Ajustes</button>
          <button className="ask" onClick={() => setDialog({ requests: { notebookId: nb.id } })}>✦ Pedir a Claude</button>
        </div>
        {termId === 'final' ? <FinalGrid doc={doc} notebook={nb} onEditFinal={setEditFinal} />
          : termId === 'criterios' ? <CriteriaGrid doc={doc} nb={nb} />
          : termId === 'junta' ? <div className="pv-nota"><NotebookJunta doc={doc} nb={nb} /></div>
          : termId === 'diario' ? <Diary doc={doc} nb={nb} onOpenPlanner={() => setView({ k: 'planner' })} {...nav} />
          : termId && <><WeightWarnings doc={doc} termId={termId} /><Grid doc={doc} notebook={nb} termId={termId} onEditNode={setEditNode} onAddInside={setAddInside} onEditFinal={() => setEditFinal(termId)} /></>}
        {isTerm && <p className="hint">Toca una cabecera para editarla o añadir columnas dentro. Mantén pulsada una celda (o clic derecho) para añadir un comentario.</p>}
      </>
    );
  } else if (v.k === 'group') {
    const g = doc.groups[v.groupId];
    title = g.name;
    body = (
      <>
        <div className="tabs">
          <button className={v.tab === 'students' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'students' })}>Alumnos</button>
          <button className={v.tab === 'attendance' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'attendance' })}>Asistencia</button>
          <button className={v.tab === 'plano' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'plano' })}>Plano y azar</button>
          <button className={v.tab === 'listas' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'listas' })}>☑ Listas</button>
          <button className={v.tab === 'castigos' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'castigos' })}>⛔ Castigos</button>
          <button className={v.tab === 'familias' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'familias' })}>👪 Familias</button>
          <button className={v.tab === 'vigilar' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'vigilar' })}>🔔 A vigilar{(() => { const n = alertsOverview(doc, today(), g.id).length; return n ? ` (${n})` : ''; })()}</button>
          <button className={v.tab === 'junta' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'junta' })}>📋 Junta</button>
          <span className="spacer" />
          <button onClick={() => setDialog({ groupSettings: g.id })}>⚙ Grupo</button>
          <button className="ask" onClick={() => setDialog({ requests: { groupId: g.id } })}>✦ Pedir a Claude</button>
        </div>
        {v.tab === 'students' ? <Students doc={doc} groupId={g.id} /> : v.tab === 'plano' ? <ClassroomPlan doc={doc} groupId={g.id} /> : v.tab === 'listas' ? <ChecklistsView doc={doc} groupId={g.id} /> : v.tab === 'familias' ? <FamiliesView doc={doc} groupId={g.id} /> : v.tab === 'castigos' ? <SanctionsView doc={doc} groupId={g.id} /> : v.tab === 'vigilar' ? <div className="panel"><AlertsCard doc={doc} groupId={g.id} /><WatchRules doc={doc} groupId={g.id} /></div> : v.tab === 'junta' ? <div className="pv-nota"><GroupJunta doc={doc} groupId={g.id} /></div> : <Attendance key={v.date ?? ''} doc={doc} groupId={g.id} initialDate={v.date} />}
      </>
    );
  } else if (v.k === 'planner') {
    title = 'Planificador';
    body = <Planner key={`${v.date ?? ''}${v.mode ?? ''}`} doc={doc} initialDate={v.date} initialMode={v.mode} onDocs={() => setView({ k: 'docs' })} onOpenNotebook={(id) => setView({ k: 'notebook', notebookId: id })}
      onAttendance={(groupId, date) => setView({ k: 'group', groupId, tab: 'attendance', date })} />;
  } else if (v.k === 'close') {
    title = 'Cerrar el día';
    body = <CloseDay doc={doc} date={v.date} onDate={(date) => setView({ k: 'close', date })} onDone={() => setView({ k: 'home' })}
      onList={(groupId, date) => setView({ k: 'group', groupId, tab: 'attendance', date })} />;
  } else if (v.k === 'docs') {
    title = 'Documentación';
    body = <DocsView doc={doc} onDay={(date, mode) => setView({ k: 'planner', date, mode })}
      onAttendance={(date, groupId) => { const g = groupId ?? live(doc.groups).sort((a, b) => a.order - b.order)[0]?.id; if (g) setView({ k: 'group', groupId: g, tab: 'attendance', date }); }} />;
  } else if (v.k === 'calendar') {
    title = 'Calendario';
    body = <CalendarView key={v.eventId ?? ''} doc={doc} initialEvent={v.eventId} />;
  } else if (v.k === 'resources') {
    title = 'Recursos';
    body = <ResourcesView />;
  } else if (v.k === 'notes') {
    title = 'Anotaciones';
    body = <NotesView />;
  } else if (v.k === 'midia' && hasMiDia(doc)) {
    title = '☀️ Mi día';
    body = <div className="panel panel-wide"><MiDia doc={doc} listen={listen} onListened={() => setListen(false)} plan={planWeek} onPlanned={() => setPlanWeek(false)} /></div>;
  } else if (v.k === 'prints') {
    title = '🖨 Imprimir';
    body = <div className="pv-textos"><PrintsView doc={doc} onOpenGroup={(groupId) => setView({ k: 'group', groupId, tab: 'junta' })} /></div>;
  } else if (v.k === 'todos') {
    title = 'Tareas';
    body = <div className="panel"><TodoBoard doc={doc} /></div>;
  } else if (v.k === 'curriculum') {
    title = 'Currículo LOMLOE · Primaria (Madrid)';
    body = <CurriculumBrowser />;
  } else if (v.k === 'rubrics') {
    title = 'Rúbricas';
    body = <RubricLibrary doc={doc} />;
  } else if (v.k === 'backups') {
    title = 'Copias de seguridad';
    body = <Backups />;
  } else {
    body = needsWelcome(doc, groups.length) ? (
      <Welcome onDrive={() => setView({ k: 'backups' })} onDemo={() => setView({ k: 'notebook', notebookId: loadDemo() })}
        onDone={(nb) => setView(nb ? { k: 'notebook', notebookId: nb } : { k: 'home' } as View)} />
    ) : (
      <div className="panel">
        <TodoBoard doc={doc} compact onOpenAll={() => setView({ k: 'todos' })} />
        <AlertsCard doc={doc} compact onOpenGroup={(groupId) => setView({ k: 'group', groupId, tab: 'vigilar' })} />
        <TodayCard doc={doc} onOpen={() => setView({ k: 'planner' })} onEvent={(eventId) => setView({ k: 'calendar', eventId })} />
        <h2>Mis grupos</h2>
        {!groups.length && <p>Empieza creando un grupo (p. ej. «3.º A»), añade sus alumnos y crea un cuaderno por asignatura.</p>}
        {groups.map((g) => (
          <div key={g.id} className="card">
            <h3>{g.name} <small>{live(doc.students).filter((s) => s.groupId === g.id).length} alumnos</small></h3>
            <div className="row wrap">
              <button onClick={() => setView({ k: 'group', groupId: g.id, tab: 'students' })}>Alumnos</button>
              <button onClick={() => setView({ k: 'group', groupId: g.id, tab: 'attendance' })}>Asistencia</button>
              {notebooksOf(g.id).map((n) => (
                <button key={n.id} className="nb-btn" style={{ background: notebookColor(doc, n.id) }} onClick={() => setView({ k: 'notebook', notebookId: n.id })}>{n.subject}</button>
              ))}
              <button onClick={() => setDialog({ notebookFor: g.id })}>+ Cuaderno</button>
            </div>
          </div>
        ))}
        <div className="row wrap">
          <button className="primary" onClick={() => setDialog('group')}>+ Nuevo grupo</button>
          {!groups.some((g) => g.name.includes('(ejemplo)')) && <button onClick={() => setView({ k: 'notebook', notebookId: loadDemo() })} title="Crea «3.º A (ejemplo)» con alumnos inventados para probar. Se borra en ⚙ Grupo › Borrar grupo.">Cargar ejemplo</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="top">
        <button className="icon" aria-label="Menú" onClick={() => setMenu(!menu)}>☰</button>
        <h1>{v.k === 'notebook' && doc.notebooks[v.notebookId] && <span className="dot big hdr" style={{ background: notebookColor(doc, v.notebookId) }} />}{title}</h1>
        <span className="spacer" />
        <SanctionChip doc={doc} />
        <PrivacyButton />
        {v.k !== 'midia' && <TodoChip doc={doc} onOpen={() => setView({ k: 'todos' })} />}
        <SyncBadge onOpen={() => setView({ k: 'backups' })} />
        <button className="icon" disabled={!canUndo} title={`Deshacer ${undoLabel}`} onClick={undo}>↶</button>
        <button className="icon" disabled={!canRedo} title={`Rehacer ${redoLabel}`} onClick={redo}>↷</button>
      </header>
      <div className="main">
        <nav className={menu ? 'side open' : 'side'}>
          {hasMiDia(doc) && <button className={v.k === 'midia' ? 'on' : ''} onClick={() => setView({ k: 'midia' })}>☀️ Mi día</button>}
          {hasMiDia(doc) && <a className="btn" href="https://gabrielon8.github.io/mi-dia/" target="_blank" rel="noopener noreferrer" title="La app aparte, en otra pestaña">☀️ Mi día, app nueva ↗</a>}
          <button onClick={() => setView({ k: 'home' })}>🏠 Inicio</button>
          {groups.map((g) => (
            <div key={g.id} className="side-group">
              <div className="side-title">{g.name}</div>
              {notebooksOf(g.id).map((n) => (
                <button key={n.id} className={v.k === 'notebook' && v.notebookId === n.id ? 'on' : ''}
                  onClick={() => setView({ k: 'notebook', notebookId: n.id })}><span className="dot big" style={{ background: notebookColor(doc, n.id) }} /> {n.subject}</button>
              ))}
              <button onClick={() => setView({ k: 'group', groupId: g.id, tab: 'students' })}>Alumnos</button>
              <button onClick={() => setView({ k: 'group', groupId: g.id, tab: 'attendance' })}>Asistencia</button>
              <button onClick={() => setView({ k: 'group', groupId: g.id, tab: 'plano' })}>Plano y azar</button>
            </div>
          ))}
          <hr />
          <button className={v.k === 'todos' ? 'on' : ''} onClick={() => setView({ k: 'todos' })}>✅ Tareas{(() => { const n = pendingTodos(doc).length; return n ? <span className="side-count">{n}</span> : null; })()}</button>
          <button className={v.k === 'prints' ? 'on' : ''} onClick={() => setView({ k: 'prints' })}>🖨 Imprimir{(() => { const n = live(doc.prints ?? {}).filter((x) => !x.printed && (!x.eventId || x.date >= today())).length; return n ? <span className="side-count">{n}</span> : null; })()}</button>
          <button className={v.k === 'notes' ? 'on' : ''} onClick={() => setView({ k: 'notes' })}>📒 Anotaciones</button>
          <button className={v.k === 'resources' ? 'on' : ''} onClick={() => setView({ k: 'resources' })}>📎 Recursos</button>
          <button className={v.k === 'calendar' ? 'on' : ''} onClick={() => setView({ k: 'calendar' })}>📅 Calendario</button>
          <button className={v.k === 'planner' ? 'on' : ''} onClick={() => setView({ k: 'planner' })}>🗓 Planificador</button>
          <button className={v.k === 'docs' ? 'on' : ''} onClick={() => setView({ k: 'docs' })}>📁 Documentación</button>
          <button className={v.k === 'rubrics' ? 'on' : ''} onClick={() => setView({ k: 'rubrics' })}>▦ Rúbricas</button>
          <button className={v.k === 'curriculum' ? 'on' : ''} onClick={() => setView({ k: 'curriculum' })}>📚 Currículo</button>
          {(gameConn() || !profileOf(doc).fresh) && <a className="btn" href={gamePanelUrl()} target="_blank" rel="noopener noreferrer" title="Se abre en otra pestaña">🎮 Panel del juego ↗</a>}
          <button className={v.k === 'backups' ? 'on' : ''} onClick={() => setView({ k: 'backups' })}>💾 Copias y datos</button>
        </nav>
        <main className="content"><ReminderBar onOpen={() => setView({ k: 'calendar' })} />{body}</main>
      </div>

      <StudentFileHost />
      <FileViewerHost />
      <PhotoHost />
      <DialogHost />
      {editNode && <NodeEditor key={editNode.id} doc={doc} node={editNode} onClose={() => setEditNode(null)} />}
      {addInside && <Modal title={`Añadir dentro de «${addInside.name}»`} onClose={() => setAddInside(null)} actions={<button className="primary" onClick={() => setAddInside(null)}>Hecho</button>}>
        <AddNodeForm doc={doc} termId={addInside.termId} parentId={addInside.id} defaultKind="column" />
      </Modal>}
      {editFinal && doc.terms[editFinal] && <Modal wide title={`Nota final · ${doc.terms[editFinal].name}`} onClose={() => setEditFinal(null)} actions={<><span className="spacer" /><button onClick={() => setEditFinal(null)}>Cancelar</button><button className="primary" onClick={() => { if (!finalSave.current || finalSave.current()) setEditFinal(null); }}>Guardar</button></>}>
        <p>Elige qué carpetas cuentan para la nota final de {doc.terms[editFinal].name} y cuánto vale cada una.</p>
        <WeightsEditor key={live(doc.nodes).filter((n) => n.termId === editFinal && !n.parentId).length} doc={doc} termId={editFinal} parentId={null} saveRef={finalSave} />
        <div className="row"><button className="primary" onClick={() => addTopic(editFinal, doc.notebooks[doc.terms[editFinal].notebookId]?.subject ?? '')}>+ Tema {nextTopicNumber(doc, editFinal)}</button>
          <small className="hint">Con las mismas categorías que el último tema; entra a partes iguales y luego ajustas los %.</small></div>
        <details className="field"><summary>+ Añadir otra carpeta a la nota final</summary>
          <AddNodeForm doc={doc} termId={editFinal} parentId={null} defaultKind="folder" />
        </details>
      </Modal>}
      {dialog === 'group' && (
        <PromptModal title="Nuevo grupo" label="Nombre del grupo" initial="3.º A"
          onOk={(name) => name.trim() && createGroup(name.trim())} onClose={() => setDialog(null)} />
      )}
      {dialog && typeof dialog === 'object' && 'notebookFor' in dialog && (
        <NewNotebook groupId={dialog.notebookFor} onClose={() => setDialog(null)}
          onCreated={(id) => setView({ k: 'notebook', notebookId: id })} />
      )}
      {dialog && typeof dialog === 'object' && 'nbSettings' in dialog && doc.notebooks[dialog.nbSettings] && (
        <NotebookSettings doc={doc} nb={doc.notebooks[dialog.nbSettings]} onClose={() => setDialog(null)}
          onDeleted={() => { setDialog(null); setView({ k: 'home' }); }} />
      )}
      {dialog && typeof dialog === 'object' && 'requests' in dialog && (
        <RequestsModal doc={doc} {...dialog.requests} onClose={() => setDialog(null)} />
      )}
      {dialog && typeof dialog === 'object' && 'groupSettings' in dialog && doc.groups[dialog.groupSettings] && (
        <GroupSettings g={doc.groups[dialog.groupSettings]} onClose={() => setDialog(null)}
          onDeleted={() => { setDialog(null); setView({ k: 'home' }); }} />
      )}
      {dialog && typeof dialog === 'object' && 'exportFor' in dialog && (() => {
        const nb = doc.notebooks[dialog.exportFor];
        const run = (f: () => Promise<void>) => { setDialog(null); f().catch((e) => notify('No se pudo exportar: ' + (e as Error).message)); };
        const label = dialog.termId === 'final' ? 'la nota final' : doc.terms[dialog.termId]?.name;
        return (
          <Modal title={`Exportar · ${nb.subject}`} onClose={() => setDialog(null)}>
            <div className="row wrap">
              <button className="primary" onClick={() => run(() => exportNotebookXlsx(doc, nb))}>Excel (todo el cuaderno)</button>
              <button onClick={() => run(() => exportPdf(doc, nb, dialog.termId))}>PDF de {label}</button>
            </div>
            <p className="hint">El Excel lleva una hoja por trimestre con todas las columnas y una hoja «Final».</p>
          </Modal>
        );
      })()}
      {dialog && typeof dialog === 'object' && 'templates' in dialog && doc.notebooks[dialog.templates] && (
        <TemplatesModal doc={doc} nb={doc.notebooks[dialog.templates]} termId={dialog.termId} onClose={() => setDialog(null)} />
      )}
      {dialog && typeof dialog === 'object' && 'addTop' in dialog && (
        <AddTop termId={dialog.addTop} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function NewNotebook({ groupId, onClose, onCreated }: { groupId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [subject, setSubject] = useState('Matemáticas');
  const [topics, setTopics] = useState('3');
  const { doc } = useStore();
  const [mode, setMode] = useState<'empty' | 'topics' | 'term' | 'copy'>('empty');
  const tpls = templatesFor(doc, subject.trim()).filter((t) => t.scope === 'topic');
  const termTpls = templatesFor(doc, subject.trim()).filter((t) => t.scope === 'term');
  const others = live(doc.notebooks).map((n) => ({ id: n.id, label: `${doc.groups[n.groupId]?.name ?? ''} · ${n.subject}` })).sort((a, b) => a.label.localeCompare(b.label, 'es'));
  const [tplId, setTplId] = useState('');
  const [termTplId, setTermTplId] = useState('');
  const [fromNb, setFromNb] = useState('');
  const tpl = tpls.find((t) => t.id === tplId) ?? tpls.find((t) => t.subject === subject.trim()) ?? builtinTopic(subject.trim() || 'Asignatura');
  const termTpl = termTpls.find((t) => t.id === termTplId) ?? termTpls[0];
  const src = fromNb || others[0]?.id;
  const create = () => {
    const name = subject.trim() || 'Asignatura';
    const id = createNotebook(groupId, name, mode === 'topics' ? Math.max(0, parseInt(topics) || 0) : 0, mode === 'topics' ? tpl.nodes[0] : undefined);
    if (mode === 'term' && termTpl) for (const t of live(getDoc().terms).filter((t) => t.notebookId === id)) applyTemplate(termTpl, t.id);
    if (mode === 'copy' && src) copyNotebookStructure(src, id);
    onClose(); onCreated(id);
  };
  const opt = (k: typeof mode, label: string, disabled = false) => (
    <label className="check"><input type="radio" name="nb-mode" checked={mode === k} disabled={disabled} onChange={() => setMode(k)} /> {label}</label>
  );
  return (
    <Modal title="Nuevo cuaderno" onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={create}>Crear</button>
    </>}>
      <label className="field"><span>Asignatura</span>
        <input list="subjects" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <datalist id="subjects">{Object.keys(DEFAULT_CATEGORIES).map((s) => <option key={s} value={s} />)}</datalist>
      </label>
      <fieldset className="field"><legend>Cómo empezar</legend>
        {opt('empty', 'Vacío: solo los tres trimestres, lo organizo yo')}
        {opt('copy', 'Igual que otro cuaderno (copia temas, categorías, columnas y %; sin notas)', !others.length)}
        {mode === 'copy' && <select value={src} onChange={(e) => setFromNb(e.target.value)}>
          {others.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
        </select>}
        {opt('term', 'Con una plantilla de trimestre que guardé', !termTpls.length)}
        {mode === 'term' && termTpl && <select value={termTpl.id} onChange={(e) => setTermTplId(e.target.value)}>
          {termTpls.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>}
        {opt('topics', 'Con temas («Tema 1», «Tema 2»…) de una plantilla')}
        {mode === 'topics' && <>
          <label className="field"><span>Temas por trimestre</span>
            <input inputMode="numeric" value={topics} onChange={(e) => setTopics(e.target.value)} />
          </label>
          <label className="field"><span>Plantilla de cada tema</span>
            <select value={tpl.id} onChange={(e) => setTplId(e.target.value)}>
              {tpls.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <p className="hint">En cada tema: {(() => { const ch = tpl.nodes[0]?.children ?? []; const sum = ch.reduce((a, n) => a + n.weight, 0) || 1; return ch.map((n) => `${n.name} ${Math.round((n.weight / sum) * 100)} %`).join(', ') || 'sin categorías'; })()}.</p>
        </>}
      </fieldset>
      <p className="hint">Siempre se crean las pestañas «1.º», «2.º» y «3.º trimestre». Luego puedes cambiarlo todo.</p>
    </Modal>
  );
}

function AddTop({ termId, onClose }: { termId: string; onClose: () => void }) {
  const { doc } = useStore();
  return (
    <Modal title={`Añadir a «${doc.terms[termId]?.name}»`} onClose={onClose} actions={<button onClick={onClose}>Cerrar</button>}>
      <AddNodeForm doc={doc} termId={termId} parentId={null} defaultKind="folder" />
    </Modal>
  );
}


/** Inicio: las clases de hoy según el horario y los eventos de hoy y de los próximos días. */
function TodayCard({ doc, onOpen, onEvent }: { doc: Doc; onOpen: () => void; onEvent: (id: string) => void }) {
  const t = today();
  const periods = periodsOf(doc).filter((p) => !p.label);
  const items = periods.map((p) => ({ p, nb: notebookAt(doc, t, p.id), s: sessionAt(doc, t, p.id) })).filter((x) => x.nb || x.s?.title || x.s?.plan);
  const events = eventsBetween(doc, t, addDays(t, 7));
  if (!periods.length && !events.length) return null;
  const day = (d: string) => (d <= t ? 'Hoy' : d === addDays(t, 1) ? 'Mañana' : longDate(d));
  return (
    <div className="card today-card">
      <h3>Hoy <small>{new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</small></h3>
      {periods.length > 0 && (!items.length ? <p className="hint">No tienes clases hoy en el horario.</p> : (
        <ul className="today-list">
          {items.map(({ p, nb, s }) => (
            <li key={p.id} style={{ background: notebookColor(doc, nb) }}>
              <b>{p.start}</b> {notebookLabel(doc, nb)}{s?.title || s?.plan ? <> — {s.title ? <b>{s.title}</b> : s.plan}</> : null}
            </li>
          ))}
        </ul>
      ))}
      {events.length > 0 && <>
        <h4>Eventos de esta semana</h4>
        <ul className="today-events">
          {events.map((e) => {
            const k = kindInfo(e.kind);
            return (
              <li key={e.id}><button className="ev-row" style={{ borderLeftColor: k.color }} onClick={() => onEvent(e.id)}>
                <span className="ev-time">{day(e.date)}<br /><small>{eventTime(e)}</small></span>
                <span className="ev-main"><b>{e.title}</b><small><span className="dot" style={{ background: k.color }} /> {k.label}{e.place ? ` · ${e.place}` : ''}</small></span>
              </button></li>
            );
          })}
        </ul>
      </>}
      <div className="row wrap">
        {items.some((x) => x.nb) && <button className="primary" onClick={() => openCloseDay(t)}>🏁 Cerrar el día</button>}
        {periods.length > 0 && <button onClick={onOpen}>Abrir planificador</button>}
        {events.length > 0 && <button onClick={() => onEvent('')}>Abrir calendario</button>}
      </div>
    </div>
  );
}
