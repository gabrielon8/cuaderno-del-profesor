import { useEffect, useState } from 'react';
import { live } from '../model/grading';
import { fileUrl, saveFile, shrinkImage } from '../model/files';
import { getDoc, transact, uid, useStore } from '../model/store';
import type { Student, Tutoria } from '../model/types';
import { today } from './Attendance';
import { ask } from './dialogs';
import { Modal } from './Modal';

const dmy = (d: string) => d.split('-').reverse().join('/');

/** Una foto guardada aparte (en el dispositivo o en Drive). */
export function FilePhoto({ id, onOpen }: { id: string; onOpen?: (url: string) => void }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => { let on = true; fileUrl(id).then((u) => on && setUrl(u)); return () => { on = false; }; }, [id]);
  if (url === undefined) return <span className="thumb hint">…</span>;
  if (!url) return <span className="thumb hint" title="Esta foto está en otro dispositivo y aún no se ha subido a Drive">sin foto</span>;
  return <img className="thumb" src={url} alt="Foto de la tutoría" onClick={() => onOpen?.(url)} />;
}

/** Pestaña «Tutorías» de la ficha: lo hablado con la familia y fotos de las notas a mano. */
export function TutoriasTab({ s, newSignal = 0 }: { s: Student; newSignal?: number }) {
  const { doc } = useStore();
  const [edit, setEdit] = useState<Omit<Tutoria, '_ts' | '_dev'> | null>(null);
  const [big, setBig] = useState<string | null>(null);
  useEffect(() => { if (newSignal) setEdit({ id: uid('tu_'), studentId: s.id, date: today() }); }, [newSignal]);
  const list = live(doc.tutorias ?? {}).filter((t) => t.studentId === s.id).sort((a, b) => b.date.localeCompare(a.date));
  const events = live(doc.events).filter((e) => e.studentId === s.id && e.kind === 'tutoria').sort((a, b) => b.date.localeCompare(a.date));
  const notes = live(doc.annotations).filter((a) => a.studentId === s.id && a.kind === 'familia' && !a.id.startsWith('a_ev_'));
  return (
    <div className="tutorias">
      <div className="row"><button className="primary" onClick={() => setEdit({ id: uid('tu_'), studentId: s.id, date: today() })}>+ Nueva tutoría</button>
        <span className="hint">Escribe un resumen o añade fotos de tus notas a mano.</span></div>
      {list.length === 0 && <p className="hint">Aún no hay tutorías guardadas.</p>}
      {list.map((t) => (
        <div key={t.id} className="tut-card">
          <div className="row"><b>{dmy(t.date)}</b>{t.with && <span className="tag">con {t.with}</span>}<span className="spacer" />
            <button className="small" onClick={() => setEdit(t)}>Editar</button></div>
          {t.summary && <p className="pre">{t.summary}</p>}
          {t.photos?.length ? <div className="row wrap">{t.photos.map((p) => <FilePhoto key={p} id={p} onOpen={setBig} />)}</div> : null}
        </div>
      ))}
      {(events.length > 0 || notes.length > 0) && <>
        <h4>También en el calendario y en anotaciones</h4>
        <ul className="plain">
          {events.map((e) => <li key={e.id}>📅 {dmy(e.date)} · {e.title}{e.notes && <div className="hint pre">{e.notes}</div>}</li>)}
          {notes.map((a) => <li key={a.id}>👪 {dmy(a.date)} · {a.text}</li>)}
        </ul>
      </>}
      {edit && <TutoriaEditor t={edit} onClose={() => setEdit(null)} />}
      {big && <Modal wide title="Foto de la tutoría" onClose={() => setBig(null)}><img src={big} alt="" style={{ maxWidth: '100%' }} /></Modal>}
    </div>
  );
}

type TutoriaDraft = Omit<Tutoria, '_ts' | '_dev'>;
function TutoriaEditor({ t, onClose }: { t: TutoriaDraft; onClose: () => void }) {
  const [d, setD] = useState<TutoriaDraft>(t);
  const [busy, setBusy] = useState(false);
  const exists = !!getDoc().tutorias?.[t.id] && !getDoc().tutorias[t.id]._del;
  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const f of Array.from(files)) ids.push(await saveFile(await shrinkImage(f)));
      setD((x) => ({ ...x, photos: [...(x.photos ?? []), ...ids] }));
    } finally { setBusy(false); }
  };
  const save = () => {
    const rec = { ...d, with: d.with?.trim() || undefined, summary: d.summary?.trim() || undefined, photos: d.photos?.length ? d.photos : undefined };
    transact('Tutoría', (tx) => tx.put('tutorias', rec as Tutoria));
    onClose();
  };
  const remove = async () => {
    if (!(await ask('¿Borrar esta tutoría?'))) return;
    transact('Borrar tutoría', (tx) => tx.remove('tutorias', t.id));
    onClose();
  };
  return (
    <Modal title={exists ? 'Tutoría' : 'Nueva tutoría'} onClose={onClose} actions={<>
      {exists && <button className="danger" onClick={remove}>Borrar</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={busy} onClick={save}>Guardar</button>
    </>}>
      <div className="row wrap">
        <label className="field"><span>Fecha</span><input type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></label>
        <label className="field"><span>Con quién</span><input list="tut-with" value={d.with ?? ''} onChange={(e) => setD({ ...d, with: e.target.value })} placeholder="Madre, padre, los dos…" /></label>
        <datalist id="tut-with">{['Madre', 'Padre', 'Madre y padre', 'Abuela', 'Tutor legal', 'Orientación'].map((x) => <option key={x} value={x} />)}</datalist>
      </div>
      <label className="field"><span>Resumen y acuerdos</span><textarea rows={5} value={d.summary ?? ''} onChange={(e) => setD({ ...d, summary: e.target.value })} placeholder="Qué se habló, acuerdos, próxima cita…" /></label>
      <div className="row wrap">{(d.photos ?? []).map((p) => (
        <span key={p} className="thumb-wrap"><FilePhoto id={p} /><button className="small" onClick={() => setD({ ...d, photos: d.photos!.filter((x) => x !== p) })}>✕</button></span>
      ))}</div>
      <label className="btn">📷 Añadir foto de la hoja
        <input type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => addPhotos(e.target.files)} />
      </label>
      {busy && <span className="hint"> Guardando foto…</span>}
      <p className="hint">Las fotos se guardan en este dispositivo y, con Drive conectado, en la carpeta «Cuaderno del profesor/archivos».</p>
    </Modal>
  );
}
