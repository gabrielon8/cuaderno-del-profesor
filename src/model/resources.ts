// Biblioteca de recursos: enlaces y archivos por carpetas, para enlazarlos a sesiones del planificador.
import { live } from './grading';
import { norm } from './notes';
import { transact, uid } from './store';
import type { Doc, Resource, SessionLink } from './types';

export const RESOURCE_FOLDERS = ['Imprimir', 'Compensatoria', 'Profesor', 'Matemáticas', 'Lengua', 'Inglés', 'Sociales', 'Naturales', 'Otros'];

/** Carpetas dentro de carpetas: «Sociales/Tema 3 (Anaya)». Quita espacios y barras de más. */
export const cleanFolder = (f: string) => f.split('/').map((x) => x.trim()).filter(Boolean).join('/') || 'Otros';
export const parentFolder = (f: string) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : undefined);
export const folderName = (f: string) => f.slice(f.lastIndexOf('/') + 1);
export const folderLabel = (f: string) => f.split('/').join(' › ');
export const inFolder = (r: Pick<Resource, 'folder'>, folder: string) => r.folder === folder || r.folder.startsWith(`${folder}/`);

/** Todas las carpetas, cada una seguida de las que tiene dentro (y con las de arriba, aunque estén vacías). */
export function resourceFolders(doc: Doc, extra: string[] = []): string[] {
  const all = new Set<string>();
  const add = (f: string) => { const up = parentFolder(f); if (up) add(up); all.add(f); };
  [...RESOURCE_FOLDERS, ...live(doc.resources ?? {}).map((r) => r.folder), ...extra].forEach(add);
  const list = [...all];
  const walk = (f: string): string[] => [f, ...subfolders(list, f).flatMap(walk)];
  return list.filter((f) => !parentFolder(f)).flatMap(walk);
}
/** Las carpetas que hay justo dentro de otra. */
export const subfolders = (folders: string[], folder: string) =>
  folders.filter((f) => parentFolder(f) === folder).sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));

export function saveResource(r: Omit<Resource, '_ts' | '_dev'>) { transact('Recurso', (tx) => tx.put('resources', r as Resource)); }
export function removeResource(id: string) { transact('Borrar recurso', (tx) => tx.remove('resources', id)); }
export const newResourceId = () => uid('res_');

/** Arregla lo que se escribe como enlace: «wordwall.net/...» → «https://wordwall.net/...». */
export function fixUrl(u: string): string {
  const t = u.trim();
  if (!t) return t;
  return /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
}

/** Nombre del sitio, para mostrarlo pequeño junto al enlace. */
export function host(u?: string): string {
  if (!u) return '';
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export function searchResources(doc: Doc, q: string, folder?: string): Resource[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  return live(doc.resources ?? {})
    .filter((r) => !folder || r.folder === folder)
    .filter((r) => { const hay = norm(`${r.title} ${r.notes ?? ''} ${(r.tags ?? []).join(' ')} ${r.folder} ${r.subject ?? ''} ${r.fileName ?? ''} ${host(r.url)}`); return words.every((w) => hay.includes(w)); })
    .sort((a, b) => a.title.localeCompare(b.title, 'es', { numeric: true }));
}

/** Enlace de sesión que apunta a un recurso de la biblioteca. */
export const RESOURCE_SCHEME = 'recurso:';
export function sessionLinkFor(r: Resource): SessionLink {
  return { url: r.fileId ? `${RESOURCE_SCHEME}${r.id}` : r.url!, title: r.title };
}
export const resourceIdOf = (l: SessionLink) => (l.url.startsWith(RESOURCE_SCHEME) ? l.url.slice(RESOURCE_SCHEME.length) : null);

/** Sesiones del planificador en las que se usa un recurso. */
export function sessionsUsing(doc: Doc, r: Resource): { date: string; periodId: string }[] {
  const link = sessionLinkFor(r).url;
  return live(doc.sessions).filter((s) => s.links?.some((l) => l.url === link)).map((s) => ({ date: s.date, periodId: s.periodId }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export const prettySize = (n?: number) => (n === undefined ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);
