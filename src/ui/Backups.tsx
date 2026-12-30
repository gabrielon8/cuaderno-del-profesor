import { useEffect, useRef, useState } from 'react';
import { exportDoc, listLocalBackups, mergeIn, replaceAll } from '../model/store';
import type { Doc } from '../model/types';
import { ask } from './dialogs';
import { personalCount, removePersonal } from '../model/separar';
import { DrivePanel } from '../sync/DrivePanel';
import { ClaudeGuideButton, PasteOrdersButton } from './PasteOrders';
import { ProfileModal } from './Welcome';
import { isNativeApp, nativeError, nativeSave } from '../native';

export function downloadJson(doc: Doc, name: string) {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  if (isNativeApp()) { void nativeSave(blob, name, false).then(() => alert(`Guardado en Descargas: ${name}`), nativeError); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

export function Backups() {
  const [list, setList] = useState<{ day: string; doc: Doc }[]>([]);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const modeRef = useRef<'merge' | 'replace'>('merge');
  useEffect(() => { listLocalBackups().then((l) => setList([...l].reverse())); }, []);

  const [profile, setProfile] = useState(false);
  const pick = (mode: 'merge' | 'replace') => { modeRef.current = mode; fileRef.current?.click(); };

  return (
    <div className="panel">
      <h2>Datos y copias de seguridad</h2>
      <p className="hint">Todo se guarda en este dispositivo al momento. Además se hace una copia local cada día (se guardan 30).</p>
      <p className="hint">Versión de la app en este dispositivo: <b>{typeof __BUILD__ === 'string' ? __BUILD__ : 'de prueba'}</b>. Si no coincide en el ordenador y en el móvil, cierra la app del todo y vuelve a abrirla.</p>
      <DrivePanel />
      <h3>🏫 Mis datos y curso</h3>
      <p className="hint">Tu nombre y tu centro (salen en las firmas de los documentos) y las fechas de los trimestres.</p>
      <div className="toolbar"><button onClick={() => setProfile(true)}>🏫 Mis datos y curso…</button></div>
      {profile && <ProfileModal onClose={() => setProfile(false)} />}
      <h3>✦ Claude</h3>
      <p className="hint">Para apuntar cosas hablando con Claude en el chat (también con Claude gratis): copia las instrucciones, pégalas al empezar el chat y luego pega aquí el bloque que te dé.</p>
      <div className="toolbar"><ClaudeGuideButton doc={exportDoc()} /><PasteOrdersButton /></div>
      {personalCount(exportDoc()) > 0 && <>
        <h3>☀️ Quitar lo personal de este Cuaderno</h3>
        <p className="hint">«Mi día» es ya una app aparte. Aquí quedan {personalCount(exportDoc())} cosas tuyas (entrenos, salud, citas, recados, compra o gastos). <b>Antes, abre «Mi día» y comprueba que las tienes</b> (si has apuntado algo aquí hace poco, pulsa allí «Traer desde Drive»). Se guardará una copia en Descargas y tus citas seguirán en Google Calendar.</p>
        <div className="toolbar"><button className="danger" onClick={async () => {
          if (!(await ask('¿Ya tienes tus cosas en «Mi día»? Se van a quitar de este Cuaderno.'))) return;
          downloadJson(exportDoc(), `cuaderno-antes-de-separar-${new Date().toISOString().slice(0, 10)}.json`);
          setMsg(`Quitadas ${removePersonal()} cosas personales. Ahora sincroniza con Drive.`);
          try { localStorage.removeItem('cuaderno.garmin'); } catch { /* sin almacenamiento */ }
        }}>Quitar lo personal</button></div>
      </>}
      <h3>Archivo del cuaderno</h3>
      <div className="toolbar">
        <button className="primary" onClick={() => downloadJson(exportDoc(), `cuaderno-${new Date().toISOString().slice(0, 10)}.json`)}>
          Descargar cuaderno (JSON)
        </button>
        <button onClick={() => pick('merge')}>Fusionar un archivo…</button>
        <button className="danger" onClick={() => pick('replace')}>Restaurar desde archivo…</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const data = JSON.parse(await f.text());
            if (modeRef.current === 'replace') {
              if (!(await ask('Esto sustituye TODO lo que hay en este dispositivo por el archivo.'))) return;
              replaceAll(data);
              setMsg('Restaurado.');
            } else {
              mergeIn(data);
              setMsg('Fusionado: se ha quedado la versión más reciente de cada dato.');
            }
          } catch (err) {
            setMsg('No se pudo leer el archivo: ' + (err as Error).message);
          }
        }} />
      </div>
      {msg && <p className="msg">{msg}</p>}
      <h3>Copias locales</h3>
      <ul className="backups">
        {list.map((b) => (
          <li key={b.day}>
            {new Date(b.day).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}
            <button onClick={() => downloadJson(b.doc, `cuaderno-${b.day}.json`)}>Descargar</button>
            <button className="danger" onClick={() => {
              ask(`¿Volver a la copia del ${b.day}? Se perderá lo hecho después.`).then((ok) => { if (ok) { replaceAll(b.doc); setMsg('Restaurado.'); } });
            }}>Restaurar</button>
          </li>
        ))}
        {!list.length && <li>Aún no hay copias.</li>}
      </ul>
    </div>
  );
}
