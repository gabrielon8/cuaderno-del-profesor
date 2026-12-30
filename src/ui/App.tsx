import { get } from 'idb-keyval';
import { useEffect, useRef, useState } from 'react';
import { bringFrom } from '../model/importar';
import { exportDoc, getDoc, listLocalBackups, localBackup, redo, replaceAll, undo, useStore } from '../model/store';
import { toggleTodo } from '../model/todos';
import { alertsVia, localAlerts } from '../model/phoneAlerts';
import { widgetData } from '../model/widget';
import type { Doc } from '../model/types';
import { isNativeApp, nativeCanNotify, nativeError, nativeNotifyPermission, nativeNotifySetup, nativeSave, nativeSchedule, nativeTakeDone, nativeTakeLaunch, nativeWidget, onNativeLaunch } from '../native';
import { DrivePanel, SyncBadge } from '../sync/DrivePanel';
import { driveNow, onClaudeLog } from '../sync/sync';
import { garminAuto } from '../sync/garmin';
import { ask, DialogHost, notify } from './dialogs';
import { MiDia } from './MiDia';
import { ClaudeGuideButton, PasteOrdersButton } from './PasteOrders';
import { today } from './today';

export const CUADERNO_URL = 'https://gabrielon8.github.io/cuaderno-del-profesor/';
/** Dónde guarda el Cuaderno sus cosas (la misma dirección web, así que se pueden leer desde aquí). */
const CUADERNO_KEY = 'cuaderno-doc';
const CUADERNO_FOLDER = 'Cuaderno del profesor';

export function App() {
  const { doc, canUndo, canRedo, undoLabel, redoLabel } = useStore();
  const [view, setView] = useState<'dia' | 'datos'>('dia');
  const [listen, setListen] = useState(false);
  const [planWeek, setPlanWeek] = useState(false); // el aviso del domingo
  const via = alertsVia(doc);

  useEffect(() => {
    if (!nativeCanNotify()) return;
    const t = setTimeout(async () => {
      const list = localAlerts(doc, Date.now(), 8, 60, via !== 'app');
      if (list.length) await nativeNotifyPermission(true);
      nativeSchedule(list);
    }, 2000);
    return () => clearTimeout(t);
  }, [doc, via]);
  useEffect(() => {
    if (!isNativeApp()) return;
    const t = setTimeout(() => nativeWidget(widgetData(doc, today())), 1500); return () => clearTimeout(t);
  }, [doc]);
  useEffect(() => {
    if (!isNativeApp()) return;
    const openTo = (o: string) => {
      setView('dia');
      if (o === 'semana') setPlanWeek(true);
      if (o === 'dictar') setListen(true);
    };
    const go = async () => {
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
  useEffect(() => onClaudeLog((l) => notify(['✦ Claude ha apuntado:', ...l.hecho.map((h) => `• ${h}`),
    ...(l.problemas.length ? ['', 'No pudo:', ...l.problemas.map((p) => `• ${p}`)] : [])].join('\n'))), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); undo(); }
      if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', k);
    const t = setInterval(() => void localBackup(), 60 * 60 * 1000);
    void localBackup();
    return () => { window.removeEventListener('keydown', k); clearInterval(t); };
  }, []);

  const empty = !Object.values(doc.workouts).length && !Object.values(doc.todos).length && !Object.values(doc.events).length && !Object.values(doc.settings).some((r) => r.id !== 'claude');

  return (
    <div className="app">
      <header className="top">
        <h1>☀️ Mi día</h1>
        <span className="spacer" />
        <a className="btn" href={CUADERNO_URL} target="_blank" rel="noopener noreferrer" title="Abrir el Cuaderno" aria-label="Abrir el Cuaderno">📒<span className="lbl"> Cuaderno</span></a>
        <SyncBadge onOpen={() => setView('datos')} />
        <button className="icon" disabled={!canUndo} title={`Deshacer ${undoLabel}`} aria-label="Deshacer" onClick={undo}>↶</button>
        <button className="icon" disabled={!canRedo} title={`Rehacer ${redoLabel}`} aria-label="Rehacer" onClick={redo}>↷</button>
        <button className="icon" aria-label="Copias y datos" title="Copias y datos" aria-pressed={view === 'datos'} onClick={() => setView(view === 'datos' ? 'dia' : 'datos')}>⚙</button>
      </header>
      <div className="main">
        <main className="content">
          {view === 'dia' && empty && <div className="card start">
            <p><b>Esta app está vacía.</b> Trae tus cosas de «Mi día» desde el Cuaderno: el Cuaderno no se toca.</p>
            <button className="primary" onClick={() => setView('datos')}>Traer mis datos</button>
          </div>}
          {view === 'dia'
            ? <MiDia doc={doc} listen={listen} onListened={() => setListen(false)} plan={planWeek} onPlanned={() => setPlanWeek(false)} />
            : <DataView onBack={() => setView('dia')} />}
        </main>
      </div>
      <DialogHost />
    </div>
  );
}

function download(doc: Doc, name: string) {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  if (isNativeApp()) { void nativeSave(blob, name, false).then(() => notify(`Guardado en Descargas: ${name}`), nativeError); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

/** El cuaderno.json del Drive (puede haber más de una carpeta con ese nombre: la que lo tenga). */
async function cuadernoFromDrive(): Promise<unknown> {
  const api = driveNow();
  if (!api) throw new Error('Primero conecta Google Drive (aquí arriba), con la misma cuenta que en el Cuaderno.');
  const folder = await api.findFolder(CUADERNO_FOLDER, false);
  const file = folder ? await api.findFile('cuaderno.json', folder.id) : await api.findByName?.('cuaderno.json');
  if (!file) throw new Error('No encuentro el Cuaderno en ese Drive. ¿Es la misma cuenta? Abre el Cuaderno y sincroniza.');
  return api.readJson(file.id);
}

function DataView({ onBack }: { onBack: () => void }) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [here, setHere] = useState<unknown>(null);
  const [list, setList] = useState<{ day: string; doc: Doc }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { get(CUADERNO_KEY).then((d) => setHere(d ?? null)).catch(() => {}); listLocalBackups().then((l) => setList([...l].reverse())); }, []);

  const bring = async (read: () => Promise<unknown>) => {
    setBusy(true); setMsg('');
    try {
      const r = bringFrom(await read());
      setMsg(r.total ? `✓ Traído del Cuaderno: ${r.lines.join(', ')}.` : 'No había nada nuevo que traer.');
    } catch (e: any) { setMsg(`No se pudo: ${e?.message ?? e}`); }
    setBusy(false);
  };

  return (
    <div className="panel">
      <p><button onClick={onBack}>‹ Volver</button></p>
      <h2>Copias y datos</h2>
      <p className="hint">Versión de la app: <b>{typeof __BUILD__ === 'string' ? __BUILD__ : 'de prueba'}</b>.</p>
      <DrivePanel />
      <section className="card">
        <h3>📒 Traer mis datos del Cuaderno</h3>
        <p className="hint">Trae solo lo personal: entrenos, rutinas, Garmin, objetivos, citas, recados, compra y gastos. El Cuaderno no cambia. Puedes repetirlo: no duplica.</p>
        <div className="row wrap">
          <button className="primary" disabled={busy} onClick={() => bring(cuadernoFromDrive)}>Traer desde Drive</button>
          {!!here && <button disabled={busy} onClick={() => bring(async () => here)}>Traer el de este dispositivo</button>}
          <button disabled={busy} onClick={() => fileRef.current?.click()}>Desde un archivo…</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void bring(async () => JSON.parse(await f.text()));
          }} />
        </div>
        {msg && <p className="msg" role="status">{msg}</p>}
      </section>
      <h3>✦ Claude</h3>
      <p className="hint">Para apuntar cosas hablando con Claude (también gratis): copia las instrucciones, pégalas en el chat y luego pega aquí el bloque que te dé.</p>
      <div className="toolbar"><ClaudeGuideButton /><PasteOrdersButton /></div>
      <h3>Archivo</h3>
      <div className="toolbar"><button onClick={() => download(exportDoc(), `mi-dia-${today()}.json`)}>Descargar copia (JSON)</button></div>
      <h3>Copias de este dispositivo</h3>
      <ul className="backups">
        {list.map((b) => (
          <li key={b.day}>
            {new Date(b.day).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}
            <button className="danger" onClick={() => { void ask(`¿Volver a la copia del ${b.day}? Se perderá lo hecho después.`).then((ok) => { if (ok) { replaceAll(b.doc); setMsg('Restaurado.'); } }); }}>Restaurar</button>
          </li>
        ))}
        {!list.length && <li>Aún no hay copias.</li>}
      </ul>
    </div>
  );
}
