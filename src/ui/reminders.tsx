import { isPrivate } from './privacyState';
// Avisos de los eventos mientras la app está abierta: notificación del sistema
// (si se ha dado permiso) y aviso dentro de la app. Con la app cerrada avisa
// Google Calendar, que lleva los mismos avisos.
import { useSyncExternalStore } from 'react';
import { dueReminders, eventTime, kindInfo, type DueReminder } from '../model/calendar';
import { getDoc } from '../model/store';
import { longDate } from '../model/planner';

const DONE_KEY = 'cuaderno-avisos-hechos';
const loadDone = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}'); } catch { return {}; } };
const saveDone = (d: Record<string, number>) => { try { localStorage.setItem(DONE_KEY, JSON.stringify(d)); } catch { /* nada */ } };

let shown: DueReminder[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());
export const useReminders = () => useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => shown);
export function dismissReminder(key: string) { shown = shown.filter((r) => r.key !== key); emit(); }

export const notificationsSupported = () => typeof Notification !== 'undefined';
export const notificationsOn = () => notificationsSupported() && Notification.permission === 'granted';
export async function askNotifications(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  return (await Notification.requestPermission()) === 'granted';
}

const describe = (r: DueReminder) => {
  const e = r.event;
  return `${kindInfo(e.kind).label} · ${longDate(e.date)} · ${eventTime(e)}${e.place ? ` · ${e.place}` : ''}`;
};

async function systemNotify(r: DueReminder) {
  if (!notificationsOn()) return;
  // Delante de los alumnos, el aviso no dice de qué es (puede nombrar a uno).
  const priv = isPrivate();
  const title = priv ? 'Tienes un aviso en el cuaderno' : r.event.title;
  const opts = { body: priv ? '' : describe(r), tag: r.key } as NotificationOptions;
  try {
    // En Android, Chrome solo deja notificar a través del service worker.
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) { await reg.showNotification(title, opts); return; }
    new Notification(title, opts);
  } catch { /* sin notificaciones en este navegador */ }
}

function check() {
  const done = loadDone();
  const due = dueReminders(getDoc(), Date.now(), new Set(Object.keys(done)));
  if (!due.length) return;
  const now = Date.now();
  for (const r of due) { done[r.key] = now; void systemNotify(r); }
  // Se recuerdan 30 días para no repetir avisos.
  for (const [k, t] of Object.entries(done)) if (now - t > 30 * 864e5) delete done[k];
  saveDone(done);
  shown = [...shown, ...due];
  emit();
}

let started = false;
export function startReminders() {
  if (started) return;
  started = true;
  check();
  setInterval(check, 30_000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
}

/** Avisos pendientes de leer, arriba de la pantalla. */
export function ReminderBar({ onOpen }: { onOpen: () => void }) {
  const list = useReminders();
  if (!list.length) return null;
  return (
    <div className="reminder-bar" role="status">
      {list.map((r) => {
        const k = kindInfo(r.event.kind);
        return (
          <div key={r.key} className="reminder" style={{ borderLeftColor: k.color }}>
            <span>🔔 <b>{r.event.title}</b> <small>{describe(r)}</small></span>
            <span className="spacer" />
            <button className="small" onClick={() => { dismissReminder(r.key); onOpen(); }}>Ver</button>
            <button className="small" aria-label="Cerrar aviso" onClick={() => dismissReminder(r.key)}>✕</button>
          </div>
        );
      })}
    </div>
  );
}
