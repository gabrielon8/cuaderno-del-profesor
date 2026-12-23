// Acceso a Google Drive por su API REST.
// Ámbitos: drive.file (la app solo puede modificar lo que crea ella) y
// drive.readonly (para leer los cambios que deja Claude en su carpeta).
// Y Google Calendar (eventos del calendario elegido).

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  // Google Calendar: crear y cambiar eventos, y ver la lista de calendarios para elegir uno.
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  // Google Tasks: la lista «Cuaderno», para el widget de tareas del móvil.
  'https://www.googleapis.com/auth/tasks',
].join(' ');
export const APP_FOLDER = 'Cuaderno del profesor';
export const CLAUDE_FOLDER = 'Cuaderno del profesor – Claude';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export interface DriveFile { id: string; name: string; modifiedTime?: string; appProperties?: Record<string, string> }

/** Lo que necesita la sincronización. Se puede sustituir por uno falso en las pruebas. */
export interface DriveApi {
  findFolder(name: string, mine: boolean): Promise<DriveFile | null>;
  createFolder(name: string, parentId?: string): Promise<DriveFile>;
  findFile(name: string, parentId: string): Promise<DriveFile | null>;
  listFiles(parentId: string): Promise<DriveFile[]>;
  readJson(id: string): Promise<unknown>;
  createJson(name: string, parentId: string, data: unknown): Promise<DriveFile>;
  updateJson(id: string, data: unknown): Promise<void>;
  remove(id: string): Promise<void>;
  /** Archivos (fotos de tutorías). Opcionales para que las pruebas no los necesiten. */
  uploadBlob?(name: string, parentId: string, blob: Blob): Promise<DriveFile>;
  readBlob?(id: string): Promise<Blob>;
  /** Un archivo por su nombre en todo el Drive, también compartido por otra cuenta (la lista de «Mis tickets»).
   * Por nombre y no por `appProperties`: esas solo las ve la app que las puso. */
  findByName?(name: string): Promise<DriveFile | null>;
}

export class DriveError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export function restDrive(getToken: () => Promise<string>): DriveApi {
  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await getToken();
    const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      let msg = res.statusText;
      try { msg = (await res.json()).error?.message ?? msg; } catch { /* sin cuerpo */ }
      throw new DriveError(`Drive: ${msg}`, res.status);
    }
    return res;
  }
  async function list(query: string): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let page = '';
    do {
      const url = `${API}/files?q=${encodeURIComponent(query + ' and trashed = false')}&fields=nextPageToken,files(id,name,modifiedTime,appProperties)&pageSize=200&orderBy=modifiedTime${page ? `&pageToken=${page}` : ''}`;
      const r = await (await call(url)).json();
      out.push(...r.files);
      page = r.nextPageToken ?? '';
    } while (page);
    return out;
  }
  async function multipart(method: 'POST' | 'PATCH', url: string, meta: object, data: unknown) {
    const boundary = 'cuaderno' + Math.random().toString(36).slice(2);
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data)}\r\n--${boundary}--`;
    return (await call(url, { method, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json();
  }
  return {
    async findFolder(name, mine) {
      const f = await list(`name = '${q(name)}' and mimeType = 'application/vnd.google-apps.folder'${mine ? " and appProperties has { key = 'cuaderno' and value = 'app' }" : ''}`);
      return f[0] ?? null;
    },
    async createFolder(name, parentId) {
      const r = await call(`${API}/files?fields=id,name`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: parentId ? [parentId] : undefined, appProperties: { cuaderno: 'app' } }),
      });
      return r.json();
    },
    async findFile(name, parentId) {
      return (await list(`name = '${q(name)}' and '${q(parentId)}' in parents`))[0] ?? null;
    },
    async findByName(name) { return (await list(`name = '${q(name)}'`)).at(-1) ?? null; },
    listFiles(parentId) { return list(`'${q(parentId)}' in parents`); },
    async readJson(id) { return (await call(`${API}/files/${id}?alt=media`)).json(); },
    createJson(name, parentId, data) {
      return multipart('POST', `${UPLOAD}/files?uploadType=multipart&fields=id,name,modifiedTime`, { name, parents: [parentId], mimeType: 'application/json' }, data);
    },
    async updateJson(id, data) { await multipart('PATCH', `${UPLOAD}/files/${id}?uploadType=multipart`, {}, data); },
    async remove(id) { await call(`${API}/files/${id}`, { method: 'DELETE' }); },
    async uploadBlob(name, parentId, blob) {
      if (blob.size > 4 * 1024 * 1024) {
        // Archivos grandes: subida «reanudable» (la normal solo admite hasta 5 MB).
        const start = await call(`${UPLOAD}/files?uploadType=resumable&fields=id,name,modifiedTime`, {
          method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': blob.type || 'application/octet-stream' },
          body: JSON.stringify({ name, parents: [parentId] }),
        });
        const loc = start.headers.get('Location');
        if (!loc) throw new DriveError('Drive no ha dado dirección de subida', 500);
        const put = await fetch(loc, { method: 'PUT', body: blob });
        if (!put.ok) throw new DriveError(`Subida a Drive: ${put.status}`, put.status);
        return put.json();
      }
      const boundary = 'cuaderno' + Math.random().toString(36).slice(2);
      const body = new Blob([
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parentId] })}\r\n--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`,
        blob, `\r\n--${boundary}--`,
      ]);
      return (await call(`${UPLOAD}/files?uploadType=multipart&fields=id,name,modifiedTime`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json();
    },
    async readBlob(id) { return (await call(`${API}/files/${id}?alt=media`)).blob(); },
  };
}

// ---------- Inicio de sesión con Google (web) ----------

declare global { interface Window { google?: any } }
let gisLoaded: Promise<void> | null = null;
/** Se carga antes de que el usuario pulse «Conectar», para que la ventana de Google no la bloquee el navegador. */
export function loadGis(): Promise<void> {
  gisLoaded ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => resolve();
    s.onerror = () => { gisLoaded = null; reject(new Error('No se pudo cargar el inicio de sesión de Google (¿sin conexión?).')); };
    document.head.appendChild(s);
  });
  return gisLoaded;
}

const TOKEN_KEY = 'cuaderno-gtoken';   // sessionStorage: sobrevive a recargar la página, no a cerrar el navegador
const EMAIL_KEY = 'cuaderno-gemail';   // localStorage: la cuenta elegida, para no volver a preguntar cuál
const ss = (fn: () => void) => { try { fn(); } catch { /* sin almacenamiento */ } };

/** La cuenta de Google con la que está conectada la app (si se sabe). */
export const connectedEmail = (): string => { try { return localStorage.getItem(EMAIL_KEY) ?? ''; } catch { return ''; } };

/**
 * Pide tokens de acceso con Google Identity Services. La primera vez muestra la
 * ventana de Google; después los renueva sin preguntar mientras la sesión siga abierta.
 *
 * Para que Google no saque cada hora la lista de cuentas («Selecciona una cuenta»):
 *  - el token se guarda en la sesión del navegador, así que recargar la app o actualizarla
 *    no pide otro;
 *  - se recuerda la cuenta elegida y se le pasa a Google (login_hint), que entonces
 *    renueva el permiso de esa cuenta sin preguntar.
 */
export function webTokenProvider(clientId: string) {
  let token = '';
  let expires = 0;
  ss(() => {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null');
    if (t?.cid === clientId && t.expires > Date.now()) { token = t.token; expires = t.expires; }
  });
  let client: any;
  let clientHint = '';
  let pending: Promise<string> | null = null;
  const makeClient = () => {
    clientHint = connectedEmail();
    client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPES, callback: () => {}, ...(clientHint ? { login_hint: clientHint } : {}),
    });
  };
  const request = (prompt: '' | 'consent') => new Promise<string>((resolve, reject) => {
    client.callback = (r: any) => {
      if (r.error) return reject(new Error(r.error_description || r.error));
      token = r.access_token;
      expires = Date.now() + (Number(r.expires_in) - 60) * 1000;
      ss(() => sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ cid: clientId, token, expires })));
      resolve(token);
    };
    client.error_callback = (e: any) => reject(new Error(e?.message || e?.type || 'Inicio de sesión cancelado'));
    // A veces Google no contesta nunca (ventana bloqueada, cookies…): no dejar la app esperando.
    setTimeout(() => reject(new Error('Google no ha contestado al pedir permiso (login). Pulsa «Volver a conectar».')), prompt ? 180_000 : 30_000);
    client.requestAccessToken({ prompt });
  });
  /** Apunta qué cuenta se eligió (con el propio permiso de Drive). */
  const learnEmail = async (t: string) => {
    try {
      const r = await fetch(`${API}/about?fields=user(emailAddress)`, { headers: { Authorization: `Bearer ${t}` } });
      const email = (await r.json())?.user?.emailAddress;
      if (email) ss(() => localStorage.setItem(EMAIL_KEY, email));
    } catch { /* sin conexión: ya se apuntará */ }
  };
  return {
    /** interactive = true solo cuando el usuario pulsa «Conectar». */
    async get(interactive = false): Promise<string> {
      if (!interactive && token && Date.now() < expires) return token;
      if (pending) return pending;
      pending = (async () => {
        await loadGis();
        if (!client || clientHint !== connectedEmail()) makeClient();
        try {
          const t = await request(interactive ? 'consent' : '');
          if (interactive || !connectedEmail()) await learnEmail(t);
          return t;
        } finally { pending = null; }
      })();
      return pending;
    },
    signOut() {
      if (token) window.google?.accounts.oauth2.revoke(token, () => {});
      token = ''; expires = 0;
      ss(() => { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(EMAIL_KEY); });
    },
  };
}

// ---------- App nativa de Android (Capacitor) ----------

/** ¿Está la página dentro de la app nativa? (la app inyecta window.Capacitor con su plugin «Cuaderno») */
export const isNativeApp = (): boolean => {
  const c = (window as any).Capacitor;
  return !!c?.isNativePlatform?.() && !!c?.Plugins?.Cuaderno;
};

/**
 * Tokens de Google en la app nativa: Google no deja iniciar sesión con la ventana de la web dentro de una app,
 * así que se piden a Android (Google Play Services, AuthorizationClient). La primera vez Android pregunta la
 * cuenta y los permisos; después los da sin preguntar.
 */
export function nativeTokenProvider() {
  const plugin = () => (window as any).Capacitor.Plugins.Cuaderno;
  let token = '';
  let expires = 0;
  let pending: Promise<string> | null = null;
  const learnEmail = async (t: string) => {
    try {
      const r = await fetch(`${API}/about?fields=user(emailAddress)`, { headers: { Authorization: `Bearer ${t}` } });
      const email = (await r.json())?.user?.emailAddress;
      if (email) ss(() => localStorage.setItem(EMAIL_KEY, email));
    } catch { /* sin conexión */ }
  };
  return {
    async get(interactive = false): Promise<string> {
      if (!interactive && token && Date.now() < expires) return token;
      if (pending) return pending;
      pending = (async () => {
        try {
          const r = await plugin().getToken({ scopes: SCOPES.split(' '), interactive });
          if (!r?.token) throw new Error('Hay que volver a conectar con Google (login).');
          token = r.token;
          expires = Date.now() + 50 * 60 * 1000;
          if (interactive || !connectedEmail()) await learnEmail(token);
          return token;
        } catch (e: any) {
          const m = String(e?.message ?? e);
          throw new Error(/login|interaction|cancel/i.test(m) ? m : `Google: ${m} (login)`);
        } finally { pending = null; }
      })();
      return pending;
    },
    signOut() {
      if (token) void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => {});
      token = ''; expires = 0;
      void plugin().signOut?.().catch?.(() => {});
      ss(() => localStorage.removeItem(EMAIL_KEY));
    },
  };
}
