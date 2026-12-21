import { ask, notify } from '../ui/dialogs';
import { PasteOrdersButton } from '../ui/PasteOrders';
import { useEffect, useState } from 'react';
import { connectedEmail, isNativeApp, loadGis, nativeTokenProvider, restDrive, webTokenProvider } from './drive';
import { claudeLog, startSync, stopSync, syncNow, useSync, setExtraStep } from './sync';
import { loadTasksSettings, resetTasksList, restTasks, type TasksApi, saveTasksSettings, saveTasksMeta, tasksOff, tasksStep, useTasksSync, LIST_NAME } from './gtasks';
import { calendarOff, calendarStep, loadCalSettings, restCalendar, saveCalSettings, useCalSync, type CalendarApi, type CalendarInfo } from './gcal';

const CID_KEY = 'cuaderno-gclient';
const ON_KEY = 'cuaderno-drive-on';
const get = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const put = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* nada */ } };

let provider: { get(interactive?: boolean): Promise<string>; signOut(): void } | null = null;
let interactiveNext = false;
let calApi: CalendarApi | null = null;
let tasksApi: TasksApi | null = null;

function connect(clientId: string, interactive: boolean) {
  provider = isNativeApp() ? nativeTokenProvider() : webTokenProvider(clientId);
  interactiveNext = interactive;
  const token = () => {
    const i = interactiveNext; interactiveNext = false;
    return provider!.get(i);
  };
  calApi = restCalendar(token);
  tasksApi = restTasks(token);
  const cal = calendarStep(calApi), tasks = tasksStep(tasksApi);
  setExtraStep(async () => { await cal(); await tasks(); });
  startSync(restDrive(token));
}

/** Al abrir la app: si ya estaba conectada, vuelve a sincronizar sola. */
export function resumeDrive() {
  const cid = get(CID_KEY) || import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
  if (cid && get(ON_KEY) === '1') connect(cid, false);
}

/** Reintento desde un toque del usuario (el navegador solo deja abrir la ventana de Google así). */
export function reconnect() {
  interactiveNext = true;
  void syncNow();
}

export function SyncBadge({ onOpen }: { onOpen: () => void }) {
  const s = useSync();
  if (s.phase === 'off') return <button className="icon sync off" title="Google Drive sin conectar" onClick={onOpen}>☁︎✕</button>;
  const label = s.phase === 'syncing' ? 'Sincronizando…'
    : s.phase === 'needs-login' ? 'Toca para volver a conectar con Drive'
    : s.phase === 'error' ? `Error de Drive: ${s.error}`
    : s.pending ? 'Cambios pendientes de subir' : `Guardado en Drive${s.lastSync ? ' a las ' + new Date(s.lastSync).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : ''}`;
  const icon = s.phase === 'syncing' ? '⟳' : s.phase === 'needs-login' || s.phase === 'error' ? '☁︎!' : s.pending ? '☁︎…' : '☁︎✓';
  return (
    <button className={`icon sync ${s.phase}${s.pending ? ' pending' : ''}`} title={label} aria-label={label}
      onClick={() => (s.phase === 'needs-login' ? reconnect() : s.phase === 'error' ? onOpen() : void syncNow())}>{icon}</button>
  );
}

export function DrivePanel() {
  const s = useSync();
  const [cid, setCid] = useState(get(CID_KEY) || import.meta.env.VITE_GOOGLE_CLIENT_ID || '');
  useEffect(() => { if (s.phase === 'off' || s.phase === 'needs-login') loadGis().catch(() => {}); }, [s.phase]);
  return (
    <section className="card">
      <div className="row"><PasteOrdersButton /><span className="hint">Para lo que Claude te prepare en el chat.</span></div>
      <h3>Google Drive</h3>
      {s.phase === 'off' ? <>
        <p>Al conectar, el cuaderno se guarda en la carpeta <b>«Cuaderno del profesor»</b> de tu Drive cada vez que cambias algo
          (y cada 5 minutos), con una copia por día en <b>copias/</b> (se guardan las 30 últimas). Los demás dispositivos conectados se ponen al día solos.
          Sin conexión, todo queda guardado aquí y se sube al volver la conexión.</p>
        <label className="field"><span>ID de cliente de Google (de Google Cloud Console)</span>
          <input value={cid} onChange={(e) => setCid(e.target.value.trim())} placeholder="1234567890-xxxx.apps.googleusercontent.com" />
        </label>
        <button className="primary" disabled={!/\.apps\.googleusercontent\.com$/.test(cid)} onClick={() => {
          put(CID_KEY, cid); put(ON_KEY, '1'); connect(cid, true);
        }}>Conectar con Google Drive</button>
      </> : <>
        <p>
          {s.phase === 'syncing' && 'Sincronizando…'}
          {s.phase === 'idle' && (s.pending ? 'Hay cambios pendientes de subir.' : '✓ Todo guardado en Drive.')}
          {s.phase === 'needs-login' && 'Google pide volver a iniciar sesión.'}
          {s.phase === 'error' && <span className="err">No se pudo sincronizar: {s.error}</span>}
          {s.lastSync && <> Última vez: {new Date(s.lastSync).toLocaleString('es-ES')}.</>}
          {!!s.claudeApplied && <> Se aplicaron {s.claudeApplied} archivo(s) de cambios de Claude.</>}
        </p>
        {connectedEmail() && <p>Cuenta de Google: <b>{connectedEmail()}</b></p>}
        <div className="row wrap">
          <button className="primary" onClick={() => (s.phase === 'needs-login' ? reconnect() : void syncNow())}>
            {s.phase === 'needs-login' ? 'Volver a conectar' : 'Sincronizar ahora'}</button>
          <button onClick={() => { provider?.signOut(); put(ON_KEY, null); stopSync(); setExtraStep(undefined); calendarOff(); tasksOff(); }}>Desconectar</button>
        </div>
        <p className="hint">Lo que le pidas a Claude en el chat llega como archivos en la carpeta «Cuaderno del profesor – Claude» y se aplica solo al sincronizar.</p>
        {claudeLog().length > 0 && (
          <details className="claude-log"><summary>✦ Lo último que ha apuntado Claude</summary>
            <ul>{claudeLog().slice(0, 8).map((l, i) => (
              <li key={i}><small className="hint">{new Date(l.when).toLocaleString('es-ES')}</small>
                {l.hecho.map((h, j) => <div key={j}>✓ {h}</div>)}
                {l.problemas.map((p, j) => <div key={'p' + j} className="err">✗ {p}</div>)}</li>
            ))}</ul>
          </details>
        )}
        <CalendarPanel />
        <TasksPanel />
      </>}
    </section>
  );
}

/** Google Calendar: activar, elegir calendario y ver cómo va. */
function CalendarPanel() {
  const c = useCalSync();
  const [st, setSt] = useState(loadCalSettings);
  const [cals, setCals] = useState<CalendarInfo[] | null>(null);
  const [err, setErr] = useState('');
  const update = (p: Partial<typeof st>) => { const n = { ...st, ...p }; setSt(n); saveCalSettings(n); if (!n.on) calendarOff(); void syncNow(); };
  const loadCals = () => { setErr(''); calApi?.calendars().then(setCals).catch((e) => setErr(String(e?.message ?? e))); };
  return (
    <div className="card cal-sync">
      <h4>📅 Google Calendar</h4>
      <label className="check"><input type="checkbox" checked={st.on} onChange={(e) => update({ on: e.target.checked })} />
        Sincronizar el calendario de la app con Google Calendar (en los dos sentidos)</label>
      {st.on && <>
        <div className="row wrap">
          <span>Calendario: <b>{st.calendarId === 'primary' ? 'el principal de tu cuenta' : st.calendarName ?? st.calendarId}</b></span>
          {cals ? (
            <select value={st.calendarId} onChange={(e) => {
              const ci = cals.find((x) => x.id === e.target.value);
              update({ calendarId: ci?.primary ? 'primary' : e.target.value, calendarName: ci?.summary });
            }}>
              {!cals.some((x) => x.primary) && <option value="primary">Principal</option>}
              {cals.map((x) => <option key={x.id} value={x.primary ? 'primary' : x.id}>{x.summary}{x.primary ? ' (principal)' : ''}</option>)}
            </select>
          ) : <button onClick={loadCals}>Elegir otro calendario…</button>}
        </div>
        {err && <p className="err">{err}</p>}
        <p>
          {c.phase === 'syncing' && 'Sincronizando el calendario…'}
          {c.phase === 'idle' && (c.lastSync ? <>✓ Calendario al día ({new Date(c.lastSync).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
            {c.last && (c.last.pulled || c.last.pushed || c.last.removed) ? <>: {c.last.pulled} recibidos de Google, {c.last.pushed} subidos, {c.last.removed} borrados</> : null}).</> : 'Se sincroniza junto con Drive.')}
          {c.phase === 'needs-consent' && <>Falta tu permiso para usar Google Calendar. <button onClick={() => reconnect()}>Dar permiso</button></>}
          {c.phase === 'error' && <span className="err">No se pudo sincronizar el calendario: {c.error}</span>}
        </p>
        <p className="hint">Los eventos que crees aquí salen en Google Calendar con su color y sus avisos (y te avisa el móvil).
          Lo que añadas o cambies en Google Calendar llega aquí en la siguiente sincronización (cada 5 minutos con la app abierta).</p>
      </>}
    </div>
  );
}

/** Google Tasks: las tareas de la app en la lista «Cuaderno» (widget del móvil). */
function TasksPanel() {
  const t = useTasksSync();
  const [on, setOn] = useState(() => loadTasksSettings().on);
  const [busy, setBusy] = useState(false);
  const toggle = (v: boolean) => {
    setOn(v);
    saveTasksSettings({ ...loadTasksSettings(), on: v });
    if (v) { saveTasksMeta({ synced: {} }); void syncNow(); } else tasksOff();
  };
  return (
    <div className="card cal-sync">
      <h4>✅ Google Tasks (widget de tareas en el móvil)</h4>
      <label className="check"><input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} />
        Llevar mis tareas a la lista «{LIST_NAME}» de Google Tasks (en los dos sentidos)</label>
      {on && <>
        <p>
          {t.phase === 'syncing' && 'Sincronizando tareas…'}
          {t.phase === 'idle' && (t.lastSync ? <>✓ Tareas al día ({new Date(t.lastSync).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
            {t.last && (t.last.pulled || t.last.pushed || t.last.removed) ? <>: {t.last.pulled} recibidas, {t.last.pushed} subidas, {t.last.removed} borradas</> : null}).</> : 'Se sincroniza junto con Drive.')}
          {t.phase === 'needs-consent' && <>Falta tu permiso para usar Google Tasks. <button onClick={() => reconnect()}>Dar permiso</button></>}
          {t.phase === 'error' && <span className="err">No se pudieron sincronizar las tareas: {t.error}</span>}
        </p>
        <p><button disabled={busy || !tasksApi} onClick={async () => {
          if (!tasksApi || !(await ask(`Se vaciará la lista «${LIST_NAME}» de Google Tasks y se volverá a llenar con las tareas de la app. Sirve si en el widget salen tareas repetidas o que no están en la app. Las tareas de la app no cambian. ¿Seguimos?`))) return;
          setBusy(true);
          try { await resetTasksList(tasksApi); await syncNow(); notify('Hecho: la lista del widget se ha vuelto a hacer con las tareas de la app. Si el widget se queda en blanco, ábrelo y elige otra vez la lista «Cuaderno».'); }
          catch (e: any) { notify(`No se pudo: ${e?.message ?? e}`); }
          finally { setBusy(false); }
        }}>🧹 Rehacer la lista del widget</button></p>
        <p className="hint">En el móvil, instala <b>Google Tasks</b>, mantén pulsada la pantalla de inicio › Widgets › Tasks y elige la lista «{LIST_NAME}».
          Lo que taches o apuntes ahí llega a la app en la siguiente sincronización (cada 5 minutos con la app abierta, o al volver a ella).
          Las importantes salen con ⭐ delante, y las que tienen fecha aparecen también en Google Calendar.</p>
      </>}
    </div>
  );
}
