// Archivos (fotos de las tutorías hechas a mano). No van dentro del cuaderno, que se sube
// entero cada vez: se guardan aparte en este dispositivo y, con Drive conectado, en la
// carpeta «Cuaderno del profesor/archivos». En el cuaderno solo va su id.
import { createStore, del, get, keys, set } from 'idb-keyval';
import { uid } from './store';

let store: ReturnType<typeof createStore> | null = null;
const db = () => (store ??= createStore('cuaderno-archivos', 'blobs'));
const PENDING = '__pendientes';

/** Reduce una foto (lado mayor 1600 px, JPEG) para que se lea bien sin ocupar mucho. */
export async function shrinkImage(file: Blob, max = 1600, quality = 0.75): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo leer la foto'))), 'image/jpeg', quality));
}

/** Guarda un archivo en este dispositivo y lo deja pendiente de subir a Drive. Devuelve su id. */
export async function saveFile(blob: Blob, ext?: string): Promise<string> {
  // Las fotos (jpg) llevan id sin extensión; los demás archivos, con la suya (f_xxx.pdf).
  const e = (ext ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const id = uid('f_') + (e && e !== 'jpg' ? `.${e}` : '');
  await set(id, blob, db());
  const p = ((await get(PENDING, db())) as string[] | undefined) ?? [];
  await set(PENDING, [...p, id], db());
  return id;
}

export const fileName = (id: string) => (id.includes('.') ? id : `${id}.jpg`);

/** Quién sabe traer un archivo de Drive (lo pone la sincronización al conectar). */
let remote: ((id: string) => Promise<Blob | null>) | null = null;
export function setRemoteFiles(fn: typeof remote) { remote = fn; }

const urls = new Map<string, string>();
/** Dirección para enseñar el archivo: de este dispositivo o, si no está, de Drive. */
export async function fileUrl(id: string): Promise<string | null> {
  if (urls.has(id)) return urls.get(id)!;
  let b = (await get(id, db())) as Blob | undefined;
  if (!b && remote) {
    const r = await remote(id).catch(() => null);
    if (r) { b = r; await set(id, r, db()); }
  }
  if (!b) return null;
  const u = URL.createObjectURL(b);
  urls.set(id, u);
  return u;
}

export async function removeLocalFile(id: string) { await del(id, db()); }

/** Sube lo pendiente con `upload`; lo que falle se queda para la próxima. */
export async function uploadPending(upload: (id: string, b: Blob) => Promise<void>): Promise<number> {
  const p = ((await get(PENDING, db())) as string[] | undefined) ?? [];
  const left: string[] = [];
  let n = 0;
  for (const id of p) {
    const b = (await get(id, db())) as Blob | undefined;
    if (!b) continue;
    try { await upload(id, b); n++; } catch { left.push(id); }
  }
  await set(PENDING, left, db());
  return n;
}

export const localFileIds = async () => (await keys(db())).filter((k) => k !== PENDING) as string[];
