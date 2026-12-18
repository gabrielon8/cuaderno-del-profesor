import { useMemo, useState } from 'react';
import { live } from '../model/grading';
import { addFolder, allHits, newNote, noteFolders, parseTags, removeFolder, removeNote, saveNote, searchHits, STUDENTS_FOLDER, tagCounts, type Hit } from '../model/notes';
import { useStore } from '../model/store';
import type { Doc, Note } from '../model/types';
import { today } from './Attendance';
import { ask } from './dialogs';
import { Modal, PromptModal } from './Modal';
import { openStudent } from './StudentFile';

const dmy = (d: string) => (d ? d.split('-').reverse().join('/') : '');
type Draft = Omit<Note, '_ts' | '_dev'>;

/** Apartado «📒 Anotaciones»: carpetas, etiquetas y buscador de todo lo apuntado. */
export function NotesView() {
  const { doc } = useStore();
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState<string | undefined>();
  const [tag, setTag] = useState<string | undefined>();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [newFolder, setNewFolder] = useState(false);
  const hits = useMemo(() => allHits(doc), [doc]);
  // Al buscar, se busca en todo (si no, una carpeta elegida esconde lo que se busca).
  // «Todo» son las anotaciones propias; lo de las fichas está en su carpeta y sale al buscar.
  const shown = searchHits(doc, hits, q, q.trim() ? undefined : folder, q.trim() ? undefined : tag)
    .filter((h) => q.trim() || folder === STUDENTS_FOLDER || h.folder !== STUDENTS_FOLDER);
  const folders = noteFolders(doc);
  const count = (f: string) => hits.filter((h) => h.folder === f).length;
  const own = new Set(live(doc.noteFolders ?? {}).map((f) => f.name));
  const open = (h: Hit) => {
    if (h.kind === 'note') { const n = doc.notes[h.id]; if (n) setEdit(n); }
    else openStudent(h.studentIds[0]);
  };
  const create = () => setEdit(newNote({ folder: folder && folder !== STUDENTS_FOLDER ? folder : 'Otros', date: today(), tags: tag ? [tag] : undefined }));
  return (
    <div className="notes-view">
      <aside className="notes-side">
        <button className={!folder ? 'on' : ''} onClick={() => setFolder(undefined)}>📚 Todo <small>{hits.filter((h) => h.folder !== STUDENTS_FOLDER).length}</small></button>
        {folders.map((f) => (
          <div key={f} className="folder-row">
            <button className={folder === f ? 'on' : ''} onClick={() => setFolder(f)}>📁 {f} <small>{count(f) || ''}</small></button>
            {own.has(f) && !count(f) && <button className="small" title="Borrar carpeta vacía" onClick={() => { removeFolder(doc, f); if (folder === f) setFolder(undefined); }}>✕</button>}
          </div>
        ))}
        <button className={folder === STUDENTS_FOLDER ? 'on' : ''} onClick={() => setFolder(STUDENTS_FOLDER)}>👧 {STUDENTS_FOLDER} <small>{count(STUDENTS_FOLDER) || ''}</small></button>
        <button onClick={() => setNewFolder(true)}>+ Carpeta</button>
        {tagCounts(hits).length > 0 && <>
          <h4>Etiquetas</h4>
          <div className="tag-cloud">
            {tagCounts(hits).map(([t, n]) => <button key={t} className={`chip ${tag === t ? 'on' : ''}`} onClick={() => setTag(tag === t ? undefined : t)}>#{t} <small>{n}</small></button>)}
          </div>
        </>}
      </aside>
      <section className="notes-main">
        <div className="row">
          <input className="grow" type="search" placeholder="🔍 Buscar en todo: palabras, alumnos, etiquetas…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="primary" onClick={create}>+ Nueva anotación</button>
        </div>
        {q.trim() && <p className="hint">Buscando en todas las carpetas.</p>}
        {!q.trim() && (folder || tag) && <p className="hint">Mostrando {folder ? `«${folder}»` : 'todo'}{tag ? ` con #${tag}` : ''} · <button className="link" onClick={() => { setFolder(undefined); setTag(undefined); }}>ver todo</button></p>}
        {shown.length === 0 && <p className="hint">{q ? 'No hay nada con esas palabras.' : folder === STUDENTS_FOLDER ? 'Aquí salen las anotaciones, tutorías y observaciones de las fichas del alumnado.' : 'Aún no hay anotaciones aquí. Pulsa «+ Nueva anotación».'}</p>}
        <div className="note-list">
          {shown.map((h) => (
            <div key={h.id} className={`note-card k-${h.kind} ${h.pinned ? 'pinned' : ''}`} onClick={() => open(h)}>
              <div className="row"><small className="hint">{h.pinned && '📌 '}{dmy(h.date)}{!folder && ` · ${h.folder}`}</small><span className="spacer" />
                {h.studentIds.slice(0, 3).map((id) => doc.students[id] && <span key={id} className="tag">{doc.students[id].firstName}</span>)}
                {h.studentIds.length > 3 && <span className="tag">+{h.studentIds.length - 3}</span>}</div>
              {h.title && <b>{h.title}</b>}
              <div className="note-text">{h.text}</div>
              {h.tags.length > 0 && <div>{h.tags.map((t) => <span key={t} className="chip small">#{t}</span>)}</div>}
            </div>
          ))}
        </div>
      </section>
      {edit && <NoteEditor doc={doc} n={edit} onClose={() => setEdit(null)} />}
      {newFolder && <PromptModal title="Carpeta nueva" label="Nombre" onOk={(v) => { addFolder(v); if (v.trim()) setFolder(v.trim()); }} onClose={() => setNewFolder(false)} />}
    </div>
  );
}

export function NoteEditor({ doc, n, onClose }: { doc: Doc; n: Draft; onClose: () => void }) {
  const [d, setD] = useState<Draft>(n);
  const [tags, setTags] = useState((n.tags ?? []).join(', '));
  const exists = !!doc.notes?.[n.id] && !doc.notes[n.id]._del;
  const groups = live(doc.groups).sort((a, b) => a.order - b.order);
  const students = live(doc.students).filter((s) => s.groupId === d.groupId).sort((a, b) => a.order - b.order);
  const folders = noteFolders(doc);
  const toggle = (id: string) => setD({ ...d, studentIds: d.studentIds?.includes(id) ? d.studentIds.filter((x) => x !== id) : [...(d.studentIds ?? []), id] });
  const save = () => {
    if (!d.text.trim() && !d.title?.trim()) return onClose();
    const t = parseTags(tags);
    saveNote({ ...d, title: d.title?.trim() || undefined, tags: t.length ? t : undefined, studentIds: d.studentIds?.length ? d.studentIds : undefined, groupId: d.groupId || undefined });
    onClose();
  };
  return (
    <Modal wide title={exists ? 'Anotación' : 'Nueva anotación'} onClose={onClose} actions={<>
      {exists && <button className="danger" onClick={async () => { if (await ask('¿Borrar esta anotación?')) { removeNote(n.id); onClose(); } }}>Borrar</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save}>Guardar</button>
    </>}>
      <div className="row wrap">
        <label className="field"><span>Carpeta</span>
          <input list="note-folders" value={d.folder} onChange={(e) => setD({ ...d, folder: e.target.value })} />
          <datalist id="note-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
        </label>
        <label className="field"><span>Fecha</span><input type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={!!d.pinned} onChange={(e) => setD({ ...d, pinned: e.target.checked || undefined })} /> 📌 Fijar arriba</label>
      </div>
      <label className="field"><span>Título (opcional)</span><input value={d.title ?? ''} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="Reunión de ciclo 14/10, Claustro de inicio…" /></label>
      <label className="field"><span>Texto</span><textarea rows={8} value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} autoFocus /></label>
      <label className="field"><span>Etiquetas (separadas por comas)</span><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="lectura, excursión, plan de mejora" /></label>
      <div className="row wrap">
        <label className="field"><span>Grupo (opcional)</span>
          <select value={d.groupId ?? ''} onChange={(e) => setD({ ...d, groupId: e.target.value || undefined, studentIds: undefined })}>
            <option value="">—</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
      </div>
      {students.length > 0 && <>
        <p className="hint">Alumnos a los que se refiere (salen también en su ficha):</p>
        <div className="row wrap">{students.map((s) => (
          <button key={s.id} className={`chip ${d.studentIds?.includes(s.id) ? 'on' : ''}`} onClick={() => toggle(s.id)}>{s.firstName} {s.lastName.split(' ')[0]}</button>
        ))}</div>
      </>}
    </Modal>
  );
}
