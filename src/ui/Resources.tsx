import { photoIdOf } from '../model/photos';
import { showPhotos } from './Photos';
import { useRef, useState } from 'react';
import { isNativeApp, nativeError, nativeSave } from '../native';
import { fileUrl, saveFile } from '../model/files';
import { parseTags } from '../model/notes';
import { linkLabel, normalizeUrl } from '../model/planner';
import { cleanFolder, folderLabel, folderName, host, inFolder, newResourceId, parentFolder, prettySize, removeResource, resourceFolders, resourceIdOf, saveResource, searchResources, sessionsUsing, subfolders } from '../model/resources';
import { getDoc, useStore } from '../model/store';
import type { Doc, Resource, SessionLink } from '../model/types';
import { ask, notify } from './dialogs';
import { viewFile } from './FileViewer';
import { Modal, PromptModal } from './Modal';

type Draft = Omit<Resource, '_ts' | '_dev'>;
const MAX = 25 * 1024 * 1024;
const ext = (name: string) => (name.includes('.') ? name.split('.').pop()! : '');
const icon = (r: Pick<Resource, 'fileName' | 'url'>) => {
  const e = ext(r.fileName ?? '').toLowerCase();
  if (r.url) return /youtu/.test(r.url) ? '▶️' : '🔗';
  return e === 'pdf' ? '📄' : /^(png|jpe?g|gif|webp|heic)$/.test(e) ? '🖼' : /^(docx?|odt)$/.test(e) ? '📝' : /^(xlsx?|ods|csv)$/.test(e) ? '📊' : /^(pptx?|odp)$/.test(e) ? '📽' : '📎';
};

/** Abre un recurso: el enlace o el archivo (de este dispositivo o de Drive). */
export async function openResource(r: Resource) {
  if (r.url) { window.open(r.url, '_blank', 'noopener'); return; }
  if (!r.fileId) return;
  if (isNativeApp()) {
    const u = await fileUrl(r.fileId);
    if (!u) { notify('Este archivo aún no está en este dispositivo ni en Drive. Ábrelo en el dispositivo donde lo subiste y sincroniza.'); return; }
    void nativeSave(await (await fetch(u)).blob(), r.fileName ?? r.title ?? 'archivo').catch(nativeError);
    return;
  }
  // Se ve dentro de la app: en una pestaña nueva salía en blanco en algunos navegadores.
  const u = await fileUrl(r.fileId);
  if (!u) { notify('Este archivo aún no está en este dispositivo ni en Drive. Ábrelo en el dispositivo donde lo subiste y sincroniza.'); return; }
  viewFile(await (await fetch(u)).blob(), r.fileName ?? r.title ?? 'archivo');
}

/** Enlace de una sesión: normal o a un recurso de la biblioteca. */
export function SessionLinkA({ l }: { l: SessionLink }) {
  if (photoIdOf(l)) return <a href="#" onClick={(e) => { e.preventDefault(); showPhotos([l], 0); }}>🖼 {l.title ?? 'Foto'}</a>;
  const rid = resourceIdOf(l);
  if (!rid) return <a href={l.url} target="_blank" rel="noopener noreferrer">🔗 {linkLabel(l)}</a>;
  const r = getDoc().resources?.[rid];
  return <a href="#" onClick={(e) => { e.preventDefault(); if (r && !r._del) openResource(r); else notify('Este recurso se ha borrado de la biblioteca.'); }}>{r ? icon(r) : '📎'} {l.title ?? r?.title ?? 'Recurso'}</a>;
}

/** Apartado «📎 Recursos»: biblioteca de enlaces y archivos por carpetas. */
export function ResourcesView() {
  const { doc } = useStore();
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState<string | undefined>();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [newFolder, setNewFolder] = useState<string | null>(null); // dentro de qué carpeta («» = suelta)
  const [extraFolders, setExtraFolders] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const folders = resourceFolders(doc, extraFolders);
  const inside = folder ? subfolders(folders, folder) : [];
  // A la izquierda, las carpetas sueltas y lo que hay dentro de la que está abierta.
  const side = folders.filter((f) => { const up = parentFolder(f); return !up || (!!folder && (folder === up || folder.startsWith(`${up}/`))); });
  const all = searchResources(doc, '');
  const shown = searchResources(doc, q, q.trim() ? undefined : folder);
  const here = folder ?? 'Otros';
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    for (const f of Array.from(files)) {
      if (f.size > MAX) { notify(`«${f.name}» ocupa ${prettySize(f.size)}: el máximo es 25 MB. Para archivos grandes, súbelo a Drive y guarda aquí el enlace.`); continue; }
      setBusy(`Guardando ${f.name}…`);
      const fileId = await saveFile(f, ext(f.name) || 'bin');
      saveResource({ id: newResourceId(), folder: here, title: f.name.replace(/\.[^.]+$/, ''), fileId, fileName: f.name, size: f.size });
    }
    setBusy('');
  };
  return (
    <div className="notes-view">
      <aside className="notes-side">
        <button className={!folder ? 'on' : ''} onClick={() => setFolder(undefined)}>📚 Todo <small>{all.length}</small></button>
        {side.map((f) => <button key={f} className={folder === f ? 'on' : ''} style={{ paddingLeft: 10 + 16 * (f.split('/').length - 1) }} onClick={() => setFolder(f)}>📁 {folderName(f)} <small>{all.filter((r) => inFolder(r, f)).length || ''}</small></button>)}
        <button onClick={() => setNewFolder('')}>+ Carpeta</button>
      </aside>
      <section className="notes-main">
        <div className="row wrap">
          <input className="grow" type="search" placeholder="🔍 Buscar recursos…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="primary" onClick={() => setEdit({ id: newResourceId(), folder: here, title: '', url: '' })}>+ Enlace</button>
          <button className="primary" onClick={() => fileRef.current?.click()}>+ Archivo</button>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
        </div>
        <p className="hint">{busy || (q.trim() ? 'Buscando en todas las carpetas.' : `Lo que añadas va a «${folderLabel(here)}». Los archivos se guardan en este dispositivo y en tu Drive (carpeta «archivos»); máximo 25 MB.`)}</p>
        {folder && !q.trim() && <div className="row wrap">
          <b>📁 {folderLabel(folder)}</b>
          {parentFolder(folder) && <button className="small" onClick={() => setFolder(parentFolder(folder))}>← {folderName(parentFolder(folder)!)}</button>}
          <button className="small" onClick={() => setNewFolder(folder)}>+ Carpeta dentro</button>
        </div>}
        {!q.trim() && inside.length > 0 && <div className="res-list">
          {inside.map((f) => <div key={f} className="res-card"><button className="res-open" onClick={() => setFolder(f)}>
            <span className="res-ico">📁</span><span><b>{folderName(f)}</b><small className="hint">{all.filter((r) => inFolder(r, f)).length} recurso(s)</small></span>
          </button></div>)}
        </div>}
        {shown.length === 0 && !inside.length && <p className="hint">{q ? 'No hay nada con esas palabras.' : 'Aún no hay recursos aquí.'}</p>}
        <div className="res-list">
          {shown.map((r) => (
            <div key={r.id} className="res-card">
              <button className="res-open" onClick={() => openResource(r)} title="Abrir">
                <span className="res-ico">{icon(r)}</span>
                <span><b>{r.title}</b><small className="hint">{r.url ? host(r.url) : `${r.fileName ?? ''} · ${prettySize(r.size)}`}{(!folder || !!q.trim()) && ` · ${folderLabel(r.folder)}`}</small></span>
              </button>
              {r.notes && <small className="pre">{r.notes}</small>}
              <div className="row wrap">{(r.tags ?? []).map((t) => <span key={t} className="chip small">#{t}</span>)}<span className="spacer" />
                {sessionsUsing(doc, r).length > 0 && <small className="hint">en {sessionsUsing(doc, r).length} sesión(es)</small>}
                <button className="small" onClick={() => setEdit(r)}>Editar</button></div>
            </div>
          ))}
        </div>
      </section>
      {edit && <ResourceEditor doc={doc} r={edit} folders={folders} onClose={() => setEdit(null)} />}
      {newFolder !== null && <PromptModal title={newFolder ? `Carpeta dentro de «${folderLabel(newFolder)}»` : 'Carpeta nueva'} label="Nombre" onOk={(v) => { const n = v.trim() && cleanFolder(`${newFolder}/${v}`); if (n) { setExtraFolders([...extraFolders, n]); setFolder(n); } }} onClose={() => setNewFolder(null)} />}
    </div>
  );
}

function ResourceEditor({ doc, r, folders, onClose }: { doc: Doc; r: Draft; folders: string[]; onClose: () => void }) {
  const [d, setD] = useState<Draft>(r);
  const [tags, setTags] = useState((r.tags ?? []).join(', '));
  const exists = !!doc.resources?.[r.id] && !doc.resources[r.id]._del;
  const save = () => {
    let url = d.url;
    if (!d.fileId) {
      url = normalizeUrl(d.url ?? '') ?? undefined;
      if (!url) return notify('Eso no parece un enlace. Copia la dirección completa, por ejemplo https://wordwall.net/…');
    }
    const t = parseTags(tags);
    saveResource({ ...d, folder: cleanFolder(d.folder), url, title: d.title.trim() || host(url) || d.fileName || 'Recurso', tags: t.length ? t : undefined, notes: d.notes?.trim() || undefined });
    onClose();
  };
  const uses = exists ? sessionsUsing(doc, doc.resources[r.id]).length : 0;
  return (
    <Modal title={exists ? 'Recurso' : 'Nuevo enlace'} onClose={onClose} actions={<>
      {exists && <button className="danger" onClick={async () => {
        if (await ask(`¿Borrar «${r.title}» de la biblioteca?${uses ? ` Está en ${uses} sesión(es) del planificador: allí quedará el enlace, pero ya no abrirá.` : ''}`)) { removeResource(r.id); onClose(); }
      }}>Borrar</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save}>Guardar</button>
    </>}>
      {!d.fileId && <label className="field"><span>Enlace</span><input value={d.url ?? ''} onChange={(e) => setD({ ...d, url: e.target.value })} placeholder="https://…" autoFocus={!exists} /></label>}
      {d.fileId && <p className="hint">Archivo: {d.fileName} · {prettySize(d.size)}</p>}
      <label className="field"><span>Título</span><input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="Wordwall de las tablas, Ficha de comprensión…" /></label>
      <div className="row wrap">
        <label className="field"><span>Carpeta (con «/», una dentro de otra)</span><input list="res-folders" value={d.folder} onChange={(e) => setD({ ...d, folder: e.target.value })} /></label>
        <datalist id="res-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
        <label className="field"><span>Asignatura (opcional)</span><input value={d.subject ?? ''} onChange={(e) => setD({ ...d, subject: e.target.value || undefined })} /></label>
      </div>
      <label className="field"><span>Etiquetas (separadas por comas)</span><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="tema 3, repaso, juego" /></label>
      <label className="field"><span>Notas</span><textarea rows={2} value={d.notes ?? ''} onChange={(e) => setD({ ...d, notes: e.target.value })} placeholder="Para qué lo uso, cuántas copias…" /></label>
    </Modal>
  );
}

/** Elegir un recurso de la biblioteca (para una sesión del planificador). */
export function ResourcePicker({ onPick, onClose }: { onPick: (r: Resource) => void; onClose: () => void }) {
  const { doc } = useStore();
  const [q, setQ] = useState('');
  const list = searchResources(doc, q);
  return (
    <Modal title="📎 Elegir de Recursos" onClose={onClose}>
      <input type="search" autoFocus placeholder="🔍 Buscar…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%' }} />
      {!list.length && <p className="hint">{q ? 'No hay nada con esas palabras.' : 'La biblioteca está vacía. Añade recursos en «📎 Recursos» del menú.'}</p>}
      <ul className="plain pick-list">
        {list.map((r) => <li key={r.id}><button onClick={() => { onPick(r); onClose(); }}>{icon(r)} <b>{r.title}</b> <small className="hint">· {folderLabel(r.folder)}</small></button></li>)}
      </ul>
    </Modal>
  );
}
