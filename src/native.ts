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
