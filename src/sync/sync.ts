import { useSyncExternalStore } from 'react';
import { compact } from '../model/merge';
import { exportDoc, getDoc, getLocalVersion, mergeIn, onLocalChange, transact } from '../model/store';
import { live } from '../model/grading';

/** Ajuste del cuaderno con los archivos de Claude ya aplicados (id → modifiedTime), común a todos los dispositivos. */
export const CLAUDE_SETTING = 'claude';
import { APP_FOLDER, CLAUDE_FOLDER, type DriveApi } from './drive';
import { applyAcciones, isAccionesFile, type Informe } from '../model/claudeActions';
import { fileName, setRemoteFiles, uploadPending } from '../model/files';

export const MAIN_FILE = 'cuaderno.json';
export const BACKUP_FOLDER = 'copias';
export const FILES_FOLDER = 'archivos';
const KEEP_BACKUPS = 30;


/** Lo que han hecho las órdenes de Claude en este dispositivo (las 20 últimas). */
export interface ClaudeLog extends Informe { when: number; file: string }
const LOG_KEY = 'cuaderno-claude-log';
export function claudeLog(): ClaudeLog[] {
  try { return JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]'); } catch { return []; }
}
const logSubs = new Set<(l: ClaudeLog) => void>();
/** Para avisar en pantalla cuando llegan órdenes nuevas. */
export const onClaudeLog = (fn: (l: ClaudeLog) => void) => { logSubs.add(fn); return () => { logSubs.delete(fn); }; };
function logClaude(l: ClaudeLog) {
  try { localStorage.setItem(LOG_KEY, JSON.stringify([l, ...claudeLog()].slice(0, 20))); } catch { /* sin almacenamiento */ }
  logSubs.forEach((f) => f(l));
}

export interface SyncState {
  phase: 'off' | 'idle' | 'syncing' | 'error' | 'needs-login';
  lastSync?: number;
  error?: string;
  pending: boolean; // hay cambios en este dispositivo sin subir
  claudeApplied?: number; // cambios de Claude aplicados en la última sincronización
}

interface Ctx { folderId: string; fileId?: string; backupsId?: string; claudeId?: string | null; filesId?: string }

/** Fecha local AAAA-MM-DD (no UTC). */
export const localDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

const STORE_KEY = 'cuaderno-sync';
function loadMeta(): { ctx?: Ctx; applied?: Record<string, string>; lastSync?: number } {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}'); } catch { return {}; }
}
function saveMeta(m: ReturnType<typeof loadMeta>) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(m)); } catch { /* sin almacenamiento */ }
}

/**
 * Una pasada de sincronización:
 *  1. busca (o crea) la carpeta de la app y su cuaderno.json,
 *  2. descarga y fusiona la copia de Drive,
 *  3. fusiona los archivos de cambios que haya dejado Claude en su carpeta,
 *  4. sube el resultado y, una vez al día, guarda una copia con fecha.
 * La fusión es por registro (gana el más reciente), así que repetirla no estropea nada.
 */
export async function syncOnce(api: DriveApi, meta = loadMeta(), today = localDay(), extra?: () => Promise<void>) {
  let ctx = meta.ctx;
  if (!ctx) {
    const folder = (await api.findFolder(APP_FOLDER, true)) ?? (await api.createFolder(APP_FOLDER));
    ctx = { folderId: folder.id };
  }
  if (!ctx.fileId) ctx.fileId = (await api.findFile(MAIN_FILE, ctx.folderId))?.id;

  let changed = false;
  if (ctx.fileId) {
    try {
      changed = mergeIn((await api.readJson(ctx.fileId)) as any) || changed;
    } catch (e: any) {
      if (e?.status === 404) { ctx.fileId = undefined; } else throw e;
    }
  }

  // Cambios de Claude: archivos .json en su carpeta. Se aplican una vez cada versión, en el conjunto de dispositivos:
  // lo aplicado se guarda también en el propio cuaderno (ajuste «claude»), para que un dispositivo nuevo no repita
  // órdenes antiguas (borrar alumnos, rehacer listas…) que ya aplicó otro.
  const shared = { ...(((getDoc().settings?.[CLAUDE_SETTING] as any)?.applied ?? {}) as Record<string, string>) };
  const applied: Record<string, string> = { ...shared, ...(meta.applied ?? {}) };
  // Dispositivo que nunca ha sincronizado, con un cuaderno que ya tiene datos pero sin esa lista (versiones antiguas):
  // las órdenes que ya hay en la carpeta se dan por aplicadas.
  const legacySkip = !meta.ctx && !Object.keys(shared).length && live(getDoc().groups).length > 0;
  let claudeApplied = 0;
  if (ctx.claudeId === undefined || ctx.claudeId === null) ctx.claudeId = (await api.findFolder(CLAUDE_FOLDER, false))?.id ?? null;
  if (ctx.claudeId) {
    for (const f of await api.listFiles(ctx.claudeId)) {
      if (!f.name.endsWith('.json') || applied[f.id] === f.modifiedTime) continue;
      if (legacySkip) { applied[f.id] = f.modifiedTime ?? '1'; continue; }
      try {
        const json = (await api.readJson(f.id)) as any;
        if (isAccionesFile(json)) {
          const r = applyAcciones(json.acciones, f.id);
          logClaude({ when: Date.now(), file: f.name, ...r });
          claudeApplied++;
        } else if (mergeIn(json)) claudeApplied++;
        applied[f.id] = f.modifiedTime ?? '1';
      } catch (e) {
        console.warn('Archivo de Claude no válido', f.name, e);
        applied[f.id] = f.modifiedTime ?? '1'; // no reintentar uno roto en cada pasada
      }
    }
  }

  if (Object.keys(applied).some((k) => shared[k] !== applied[k]))
    transact('Órdenes de Claude aplicadas', (tx) => tx.put('settings', { id: CLAUDE_SETTING, applied } as any), { auto: true });

  // Otros pasos (Google Calendar) entre lo que llega y lo que se sube. Sus errores no paran Drive.
  if (extra) { try { await extra(); } catch (e) { console.warn('Paso extra de sincronización', e); } }

  const data = compact(exportDoc());
  if (ctx.fileId) await api.updateJson(ctx.fileId, data);
  else ctx.fileId = (await api.createJson(MAIN_FILE, ctx.folderId, data)).id;

  // Copia diaria con fecha.
  if (!ctx.backupsId) ctx.backupsId = (await api.findFile(BACKUP_FOLDER, ctx.folderId))?.id ?? (await api.createFolder(BACKUP_FOLDER, ctx.folderId)).id;
  const backups = (await api.listFiles(ctx.backupsId)).filter((f) => /^cuaderno-\d{4}-\d{2}-\d{2}\.json$/.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
  const todayName = `cuaderno-${today}.json`;
  const todays = backups.find((f) => f.name === todayName);
  if (todays) await api.updateJson(todays.id, data);
  else await api.createJson(todayName, ctx.backupsId, data);
  const all = todays ? backups : [...backups, { id: '', name: todayName }];
  for (const old of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) if (old.id) await api.remove(old.id);

  // Fotos (tutorías): se suben las nuevas de este dispositivo a «archivos».
  if (api.uploadBlob) {
    try {
      await uploadPending(async (id, b) => {
        ctx.filesId ??= (await api.findFile(FILES_FOLDER, ctx.folderId))?.id ?? (await api.createFolder(FILES_FOLDER, ctx.folderId)).id;
        if (!(await api.findFile(fileName(id), ctx.filesId))) await api.uploadBlob!(fileName(id), ctx.filesId, b);
      });
    } catch (e) { console.warn('Subida de fotos', e); }
  }

  const next = { ctx, applied, lastSync: Date.now() };
  saveMeta(next);
  return { changed, claudeApplied, meta: next };
}

// ---------- Planificador de sincronización ----------

let state: SyncState = { phase: 'off', pending: false, lastSync: loadMeta().lastSync };
const subs = new Set<() => void>();
const set = (p: Partial<SyncState>) => { state = { ...state, ...p }; subs.forEach((s) => s()); };
export const useSync = () => useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => state);

let api: DriveApi | null = null;
/** El Drive conectado, o null. */
export const driveNow = () => api;
let extraStep: (() => Promise<void>) | undefined;
/** Paso que se ejecuta en cada sincronización, después de bajar y antes de subir (Google Calendar). */
export function setExtraStep(fn: (() => Promise<void>) | undefined) { extraStep = fn; }
let running: Promise<void> | null = null;
let syncedVersion = -1;
let timer: ReturnType<typeof setTimeout> | undefined;

export function startSync(driveApi: DriveApi) {
  api = driveApi;
  // Fotos que no están en este dispositivo: se traen de Drive al abrirlas.
  setRemoteFiles(async (id) => {
    const ctx = loadMeta().ctx;
    if (!ctx?.folderId || !driveApi.readBlob) return null;
    const folder = ctx.filesId ?? (await driveApi.findFile(FILES_FOLDER, ctx.folderId))?.id;
    const f = folder ? await driveApi.findFile(fileName(id), folder) : null;
    return f ? driveApi.readBlob(f.id) : null;
  });
  set({ phase: 'idle', pending: true });
  onLocalChange(() => {
    set({ pending: true });
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), 20_000); // 20 s después del último cambio
  });
  window.addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncNow(); });
  setInterval(() => void syncNow(), 5 * 60_000);
  void syncNow();
}

export function stopSync() {
  api = null;
  try { localStorage.removeItem(STORE_KEY); } catch { /* nada */ }
  set({ phase: 'off', error: undefined });
}

export function syncNow(): Promise<void> {
  if (!api) return Promise.resolve();
  if (running) return running;
  if (!navigator.onLine) { set({ pending: getLocalVersion() !== syncedVersion }); return Promise.resolve(); }
  const version = getLocalVersion();
  set({ phase: 'syncing', error: undefined });
  // Si algo se queda colgado (Google no contesta, red rota a medias), no dejar «Sincronizando…» para siempre.
  const stuck = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('La sincronización se ha quedado parada más de 3 minutos. Pulsa «Sincronizar ahora» para reintentar; si vuelve a pasar, «Volver a conectar».')), 180_000));
  running = Promise.race([syncOnce(api, undefined, undefined, extraStep), stuck])
    .then(({ claudeApplied }) => {
      syncedVersion = version;
      set({ phase: 'idle', lastSync: Date.now(), pending: getLocalVersion() !== version, claudeApplied });
    })
    .catch((e: any) => {
      const login = e?.status === 401 || /popup|sesión|login|consent|interaction/i.test(String(e?.message));
      set({ phase: login ? 'needs-login' : 'error', error: String(e?.message ?? e), pending: true });
    })
    .finally(() => { running = null; });
  return running;
}
