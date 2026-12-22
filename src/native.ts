// Ayudas para la app nativa de Android (Capacitor): dentro de ella, la web no puede descargar archivos ni abrir la
// ventana de imprimir como en Chrome, así que se lo pide a Android con el plugin «Cuaderno» de la app.
import { isNativeApp } from './sync/drive';

export { isNativeApp };

const plugin = () => (window as any).Capacitor.Plugins.Cuaderno;

async function toBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

const mimeOf = (blob: Blob, name: string) => blob.type || (
  /\.pdf$/i.test(name) ? 'application/pdf' : /\.png$/i.test(name) ? 'image/png' : /\.jpe?g$/i.test(name) ? 'image/jpeg'
  : /\.docx$/i.test(name) ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  : /\.xlsx$/i.test(name) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  : /\.json$/i.test(name) ? 'application/json' : 'application/octet-stream');

/** Guarda el archivo en «Descargas» y lo abre con la app que toque (visor de PDF, Word…). */
export async function nativeSave(blob: Blob, name: string, open = true) {
  await plugin().saveFile({ name, mime: mimeOf(blob, name), data: await toBase64(blob), open });
}

/** Abre la ventana de imprimir de Android con un PDF o una foto. */
export async function nativePrint(blob: Blob, name: string) {
  await plugin().printFile({ name, mime: mimeOf(blob, name), data: await toBase64(blob) });
}

/** Para avisar al usuario si Android falla. */
export const nativeError = (e: unknown) => alert(`No se ha podido: ${String((e as any)?.message ?? e)}`);

/** Manda al widget «Hoy» del escritorio lo que tiene que enseñar (las apps nativas antiguas no lo tienen: no pasa nada). */
export async function nativeWidget(data: unknown) {
  try { await plugin().setWidget({ json: JSON.stringify(data) }); } catch { /* app sin widget */ }
}

/** Lo que se ha pulsado en el widget para abrir la app («lista:<grupo>», «nb:<cuaderno>», «tareas»…). */
export async function nativeTakeLaunch(): Promise<string | null> {
  try { return ((await plugin().takeLaunch()) as { open?: string })?.open || null; } catch { return null; }
}

export function onNativeLaunch(cb: () => void): () => void {
  try {
    const h = plugin().addListener('abrir', cb);
    return () => { Promise.resolve(h).then((x: any) => x?.remove?.()); };
  } catch { return () => {}; }
}

// ---------- Avisos propios del móvil (plugin LocalNotifications de la app nativa 2.3 o posterior) ----------

const LN = () => (window as any).Capacitor?.Plugins?.LocalNotifications;

const REST_ID = 2_100_000_001;

/** El aviso de «ya has descansado», para que suene aunque la pantalla esté apagada. «at» 0 lo quita. */
export async function restAlert(at: number, exercise = '') {
  const ln = LN();
  if (!isNativeApp() || !ln) return;
  try {
    await ln.cancel({ notifications: [{ id: REST_ID }] });
    if (!at || !(await nativeNotifyPermission(true))) return;
    await ln.createChannel?.({ id: 'descanso', name: 'Descanso entre series', importance: 5, vibration: true });
    await ln.schedule({ notifications: [{ id: REST_ID, title: '⏱ Siguiente serie', body: exercise, schedule: { at: new Date(at), allowWhileIdle: true }, extra: { open: 'midia' }, channelId: 'descanso' }] });
  } catch (e) { console.warn('Aviso de descanso', e); }
}

/** Si esta app nativa puede dar avisos propios (las anteriores a la 2.3 no). */
export const nativeCanNotify = () => isNativeApp() && !!LN();

/** Pide permiso para avisar (Android 13 o más lo pregunta una vez). Devuelve si lo hay. */
export async function nativeNotifyPermission(ask = false): Promise<boolean> {
  const ln = LN();
  if (!ln) return false;
  try {
    let p = await ln.checkPermissions();
    if (p.display !== 'granted' && ask) p = await ln.requestPermissions();
    return p.display === 'granted';
  } catch { return false; }
}

/** Deja programados justo estos avisos: quita los que sobran y pone los nuevos. */
export async function nativeSchedule(list: { id: number; at: number; title: string; body: string; open: string }[]) {
  const ln = LN();
  if (!ln || !(await nativeNotifyPermission())) return;
  try {
    const want = new Map(list.map((a) => [a.id, a]));
    const pend: { id: number }[] = (await ln.getPending())?.notifications ?? [];
    const drop = pend.filter((n) => !want.has(Number(n.id)) && Number(n.id) !== REST_ID);
    if (drop.length) await ln.cancel({ notifications: drop.map((n) => ({ id: Number(n.id) })) });
    const have = new Set(pend.map((n) => Number(n.id)));
    const add = list.filter((a) => !have.has(a.id));
    if (add.length) await ln.schedule({
      notifications: add.map((a) => ({
        id: a.id, title: a.title, body: a.body, largeBody: a.body,
        schedule: { at: new Date(a.at), allowWhileIdle: true },
        extra: { open: a.open }, channelId: 'avisos',
      })),
    });
  } catch (e) { console.warn('Avisos del móvil', e); }
}

/** Canal «Avisos del cuaderno» y qué hacer al tocar un aviso. */
export function nativeNotifySetup(onOpen: (open: string) => void): () => void {
  const ln = LN();
  if (!ln) return () => {};
  try { ln.createChannel({ id: 'avisos', name: 'Avisos del cuaderno', description: 'Tareas, tutorías, reuniones y recordatorios', importance: 4, vibration: true }); } catch { /* Android antiguo */ }
  try {
    const h = ln.addListener('localNotificationActionPerformed', (ev: any) => { const o = ev?.notification?.extra?.open; if (o) onOpen(String(o)); });
    return () => { Promise.resolve(h).then((x: any) => x?.remove?.()); };
  } catch { return () => {}; }
}

/** Tareas tachadas en el widget con la app cerrada: la app las marca como hechas al abrirse. */
export async function nativeTakeDone(): Promise<string[]> {
  try { return (((await plugin().takeDone()) as { ids?: string[] })?.ids ?? []).filter(Boolean); } catch { return []; }
}

// ---------- Voz ----------

/** Si se puede dictar: en la app nativa (2.7 o posterior) o en un navegador con reconocimiento de voz. */
export function canDictate(): boolean {
  if (isNativeApp()) return true;
  return typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

/** Escucha una frase en español y la devuelve ('' si se cancela). Lanza un error si no se puede. */
export async function dictate(): Promise<string> {
  if (isNativeApp()) return ((await plugin().dictate()) as { text?: string })?.text ?? '';
  const R = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  return new Promise((resolve, reject) => {
    const r = new R();
    r.lang = 'es-ES';
    let text = '';
    r.onresult = (e: any) => { text = e.results[0]?.[0]?.transcript ?? ''; };
    r.onerror = (e: any) => (e.error === 'no-speech' || e.error === 'aborted' ? resolve('') : reject(new Error(e.error)));
    r.onend = () => resolve(text);
    r.start();
  });
}
