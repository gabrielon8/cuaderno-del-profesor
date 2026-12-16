import { useEffect, useState } from 'react';
import { loadGis, restDrive, webTokenProvider } from './drive';
import { startSync, stopSync, syncNow, useSync } from './sync';

const CID_KEY = 'cuaderno-gclient';
const ON_KEY = 'cuaderno-drive-on';
const get = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const put = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* nada */ } };

let provider: ReturnType<typeof webTokenProvider> | null = null;
let interactiveNext = false;

function connect(clientId: string, interactive: boolean) {
  provider = webTokenProvider(clientId);
  interactiveNext = interactive;
  startSync(restDrive(() => {
    const i = interactiveNext; interactiveNext = false;
    return provider!.get(i);
  }));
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
        <div className="row wrap">
          <button className="primary" onClick={() => (s.phase === 'needs-login' ? reconnect() : void syncNow())}>
            {s.phase === 'needs-login' ? 'Volver a conectar' : 'Sincronizar ahora'}</button>
          <button onClick={() => { provider?.signOut(); put(ON_KEY, null); stopSync(); }}>Desconectar</button>
        </div>
        <p className="hint">Los cambios que haga Claude llegan como archivos en la carpeta «Cuaderno del profesor – Claude» y se aplican solos al sincronizar.</p>
      </>}
    </section>
  );
}
