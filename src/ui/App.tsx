import { useEffect, useState } from 'react';
import { addNode, createGroup, createNotebook, DEFAULT_CATEGORIES } from '../model/actions';
import { live } from '../model/grading';
import { localBackup, redo, undo, useStore } from '../model/store';
import type { Node } from '../model/types';
import { Attendance } from './Attendance';
import { Backups } from './Backups';
import { Grid } from './Grid';
import { Modal, PromptModal } from './Modal';
import { NodeEditor } from './NodeEditor';
import { Students } from './Students';
import { DialogHost } from './dialogs';
import { loadDemo } from '../model/demo';

type View =
  | { k: 'home' }
  | { k: 'backups' }
  | { k: 'group'; groupId: string; tab: 'students' | 'attendance' }
  | { k: 'notebook'; notebookId: string; termId?: string };

const loadView = (): View => {
  try { return JSON.parse(localStorage.getItem('cuaderno-view') ?? '') as View; } catch { return { k: 'home' }; }
};

export function App() {
  const { doc, canUndo, canRedo, undoLabel, redoLabel } = useStore();
  const [view, setViewRaw] = useState<View>(loadView);
  const [menu, setMenu] = useState(false);
  const [editNode, setEditNode] = useState<Node | null>(null);
  const [dialog, setDialog] = useState<null | 'group' | { notebookFor: string } | { addTop: string }>(null);
  const setView = (v: View) => { setViewRaw(v); try { localStorage.setItem('cuaderno-view', JSON.stringify(v)); } catch { /* sin almacenamiento */ } setMenu(false); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); undo(); }
      if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', k);
    const t = setInterval(() => void localBackup(), 60 * 60 * 1000);
    void localBackup();
    return () => { window.removeEventListener('keydown', k); clearInterval(t); };
  }, []);

  const groups = live(doc.groups).sort((a, b) => a.order - b.order);
  const notebooksOf = (gid: string) => live(doc.notebooks).filter((n) => n.groupId === gid).sort((a, b) => a.order - b.order);

  // Si lo que se estaba viendo ya no existe (borrado, otro dispositivo), volver a inicio.
  const valid =
    view.k === 'notebook' ? !!doc.notebooks[view.notebookId] && !doc.notebooks[view.notebookId]._del
    : view.k === 'group' ? !!doc.groups[view.groupId] && !doc.groups[view.groupId]._del : true;
  const v: View = valid ? view : { k: 'home' };

  let title = 'Cuaderno';
  let body: JSX.Element;
  if (v.k === 'notebook') {
    const nb = doc.notebooks[v.notebookId];
    const g = doc.groups[nb.groupId];
    const terms = live(doc.terms).filter((t) => t.notebookId === nb.id).sort((a, b) => a.order - b.order);
    const termId = v.termId && doc.terms[v.termId] && !doc.terms[v.termId]._del ? v.termId : terms[0]?.id;
    title = `${g?.name ?? ''} · ${nb.subject}`;
    body = (
      <>
        <div className="tabs">
          {terms.map((t) => (
            <button key={t.id} className={t.id === termId ? 'tab on' : 'tab'} onClick={() => setView({ ...v, termId: t.id })}>{t.name}</button>
          ))}
          <span className="spacer" />
          {termId && <button onClick={() => setDialog({ addTop: termId })}>+ Carpeta / columna</button>}
        </div>
        {termId && <Grid doc={doc} notebook={nb} termId={termId} onEditNode={setEditNode} />}
        <p className="hint">Toca una cabecera para editarla o añadir columnas dentro. Mantén pulsada una celda (o clic derecho) para añadir un comentario.</p>
      </>
    );
  } else if (v.k === 'group') {
    const g = doc.groups[v.groupId];
    title = g.name;
    body = (
      <>
        <div className="tabs">
          <button className={v.tab === 'students' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'students' })}>Alumnos</button>
          <button className={v.tab === 'attendance' ? 'tab on' : 'tab'} onClick={() => setView({ ...v, tab: 'attendance' })}>Asistencia</button>
        </div>
        {v.tab === 'students' ? <Students doc={doc} groupId={g.id} /> : <Attendance doc={doc} groupId={g.id} />}
      </>
    );
  } else if (v.k === 'backups') {
    title = 'Copias de seguridad';
    body = <Backups />;
  } else {
    body = (
      <div className="panel">
        <h2>Mis grupos</h2>
        {!groups.length && <p>Empieza creando un grupo (p. ej. «3.º A»), añade sus alumnos y crea un cuaderno por asignatura.</p>}
        {groups.map((g) => (
          <div key={g.id} className="card">
            <h3>{g.name} <small>{live(doc.students).filter((s) => s.groupId === g.id).length} alumnos</small></h3>
            <div className="row wrap">
              <button onClick={() => setView({ k: 'group', groupId: g.id, tab: 'students' })}>Alumnos</button>
              <button onClick={() => setView({ k: 'group', groupId: g.id, tab: 'attendance' })}>Asistencia</button>
              {notebooksOf(g.id).map((n) => (
                <button key={n.id} className="primary" onClick={() => setView({ k: 'notebook', notebookId: n.id })}>{n.subject}</button>
              ))}
              <button onClick={() => setDialog({ notebookFor: g.id })}>+ Cuaderno</button>
            </div>
          </div>
        ))}
        <div className="row wrap">
          <button className="primary" onClick={() => setDialog('group')}>+ Nuevo grupo</button>
          {!groups.length && <button onClick={() => setView({ k: 'notebook', notebookId: loadDemo() })}>Cargar ejemplo</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="top">
        <button className="icon" aria-label="Menú" onClick={() => setMenu(!menu)}>☰</button>
        <h1>{title}</h1>
        <span className="spacer" />
        <button className="icon" disabled={!canUndo} title={`Deshacer ${undoLabel}`} onClick={undo}>↶</button>
        <button className="icon" disabled={!canRedo} title={`Rehacer ${redoLabel}`} onClick={redo}>↷</button>
      </header>
      <div className="main">
        <nav className={menu ? 'side open' : 'side'}>
          <button onClick={() => setView({ k: 'home' })}>🏠 Inicio</button>
          {groups.map((g) => (
            <div key={g.id} className="side-group">
              <div className="side-title">{g.name}</div>
              {notebooksOf(g.id).map((n) => (
                <button key={n.id} className={v.k === 'notebook' && v.notebookId === n.id ? 'on' : ''}
                  onClick={() => setView({ k: 'notebook', notebookId: n.id })}>{n.subject}</button>
              ))}
              <button onClick={() => setView({ k: 'group', groupId: g.id, tab: 'students' })}>Alumnos</button>
              <button onClick={() => setView({ k: 'group', groupId: g.id, tab: 'attendance' })}>Asistencia</button>
            </div>
          ))}
          <hr />
          <button onClick={() => setView({ k: 'backups' })}>💾 Copias y datos</button>
        </nav>
        <main className="content">{body}</main>
      </div>

      <DialogHost />
      {editNode && <NodeEditor key={editNode.id} doc={doc} node={editNode} onClose={() => setEditNode(null)} />}
      {dialog === 'group' && (
        <PromptModal title="Nuevo grupo" label="Nombre del grupo" initial="3.º A"
          onOk={(name) => name.trim() && createGroup(name.trim())} onClose={() => setDialog(null)} />
      )}
      {dialog && typeof dialog === 'object' && 'notebookFor' in dialog && (
        <NewNotebook groupId={dialog.notebookFor} onClose={() => setDialog(null)}
          onCreated={(id) => setView({ k: 'notebook', notebookId: id })} />
      )}
      {dialog && typeof dialog === 'object' && 'addTop' in dialog && (
        <AddTop termId={dialog.addTop} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function NewNotebook({ groupId, onClose, onCreated }: { groupId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [subject, setSubject] = useState('Matemáticas');
  const [topics, setTopics] = useState('3');
  return (
    <Modal title="Nuevo cuaderno" onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => {
        const id = createNotebook(groupId, subject.trim() || 'Asignatura', Math.max(0, parseInt(topics) || 0));
        onClose(); onCreated(id);
      }}>Crear</button>
    </>}>
      <label className="field"><span>Asignatura</span>
        <input list="subjects" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <datalist id="subjects">{Object.keys(DEFAULT_CATEGORIES).map((s) => <option key={s} value={s} />)}</datalist>
      </label>
      <label className="field"><span>Temas por trimestre (carpetas «Tema 1», «Tema 2»…)</span>
        <input inputMode="numeric" value={topics} onChange={(e) => setTopics(e.target.value)} />
      </label>
      <p className="hint">Se crean las pestañas «1.º», «2.º» y «3.º trimestre» y, en cada tema, las categorías
        {' '}{(DEFAULT_CATEGORIES[subject] ?? ['Trabajo', 'Exámenes', 'Participación']).join(', ')}, todas con el mismo peso. Luego puedes cambiarlo todo.</p>
    </Modal>
  );
}

function AddTop({ termId, onClose }: { termId: string; onClose: () => void }) {
  const [name, setName] = useState('');
  const add = (kind: Node['kind']) => {
    addNode(termId, null, kind, name.trim() || (kind === 'folder' ? 'Nuevo tema' : kind === 'category' ? 'Nueva categoría' : 'Nueva columna'));
    onClose();
  };
  return (
    <Modal title="Añadir a la pestaña" onClose={onClose} actions={<button onClick={onClose}>Cancelar</button>}>
      <label className="field"><span>Nombre</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Tema 4" /></label>
      <div className="row">
        <button className="primary" onClick={() => add('folder')}>+ Carpeta</button>
        <button onClick={() => add('category')}>+ Categoría</button>
        <button onClick={() => add('column')}>+ Columna</button>
      </div>
    </Modal>
  );
}

