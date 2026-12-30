// Conexión con la API personal de Garmin desde la app nativa del móvil (el navegador no puede: solo ve lo que el móvil trae).
import { fetchHealth, GarminError, garminToken, healthDays, saveHealth, type Http } from '../model/health';
import { addDays } from '../model/planner';
import { getDoc } from '../model/store';
import { isNativeApp } from './drive';

const KEY = 'cuaderno.garmin';
interface Conn { key: string; token?: string; until?: number; last?: number; full?: number }
/** Al traer datos nuevos de cada día se sube: así vuelve a pedir las 8 semanas (y un año de entrenos) una vez. */
const FULL = 3;
const read = (): Conn | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
const write = (c: Conn | null) => { if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY); };

export const garminReady = () => isNativeApp() && !!(window as any).Capacitor?.nativePromise;
export const garminOn = () => !!read()?.key;
export const garminLast = () => read()?.last;
export const garminOff = () => write(null);

const http: Http = async ({ url, method, headers }) => {
  const cap = (window as any).Capacitor;
  try {
    const r = await cap.nativePromise('CapacitorHttp', 'request', { url, method, headers, responseType: 'text', connectTimeout: 20000, readTimeout: 30000 });
    return { status: Number(r?.status), data: r?.data };
  } catch { throw new GarminError('No se ha podido llegar a Garmin. ¿Hay internet?'); }
};

let running: Promise<string> | null = null;
/** Trae lo nuevo de Garmin. La primera vez, 8 semanas; después, desde los últimos días que tiene. Devuelve qué contar. */
export function garminUpdate(today: string, newKey?: string): Promise<string> {
  return (running ??= run(today, newKey).finally(() => { running = null; }));
}
async function run(today: string, newKey?: string): Promise<string> {
  let c: Conn | null = newKey ? { key: newKey.trim() } : read();
  if (!c?.key) throw new GarminError('Falta la clave de Garmin.', true);
  if (!c.token || (c.until ?? 0) < Date.now() + 3600e3) { c = { ...c, ...(await garminToken(http, c.key)) }; write(c); }
  const last = healthDays(getDoc()).at(-1)?.date;
  const all = c.full !== FULL || !last;
  const from = !all ? addDays(last! < today ? last! : today, -3) : addDays(today, -55);
  let r;
  try { r = await fetchHealth(http, c.token!, from < addDays(today, -55) ? addDays(today, -55) : from, today, all ? addDays(today, -364) : undefined); } catch (e) {
    if (e instanceof GarminError && e.badKey) write({ key: c.key, last: c.last, full: c.full }); // la próxima vez pide otro permiso
    throw e;
  }
  if (r.failed.length === 4) throw new GarminError('Garmin no ha devuelto nada. Prueba más tarde.');
  const s = saveHealth(r.parts, today);
  write({ ...c, last: Date.now(), full: r.failed.length ? c.full : FULL });
  return [s.trained ? `Marcado${s.trained > 1 ? 's' : ''} ${s.trained} entreno${s.trained > 1 ? 's' : ''} como hecho${s.trained > 1 ? 's' : ''}.` : '',
    r.failed.length ? `Garmin no ha dado ${r.failed.join(' ni ')}.` : ''].filter(Boolean).join(' ') || 'Al día.';
}

let tried = 0;
/** Al abrir la app en el móvil: si está conectado y ha pasado media hora, lo trae sin decir nada. */
export function garminAuto(today: string) {
  if (!garminReady() || !garminOn() || Date.now() - Math.max(tried, garminLast() ?? 0) < 30 * 60e3) return;
  tried = Date.now();
  garminUpdate(today).catch((e) => console.warn('Garmin', (e as Error).message));
}
