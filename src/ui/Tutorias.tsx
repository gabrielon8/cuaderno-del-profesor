import { useEffect, useState } from 'react';
import { fileUrl, saveFile, shrinkImage } from '../model/files';
import { getDoc, transact, uid, useStore } from '../model/store';
import type { Student, Tutoria } from '../model/types';
import { today } from './Attendance';
import { ask } from './dialogs';
import { Modal } from './Modal';
import { VIAS, familyHistory } from '../model/familyLog';
import { TutoriaPrepModal } from './TutoriaPrep';

const dmy = (d: string) => d.split('-').reverse().join('/');

/** Una foto guardada aparte (en el dispositivo o en Drive). */
export function FilePhoto({ id, onOpen }: { id: string; onOpen?: (url: string) => void }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => { let on = true; fileUrl(id).then((u) => on && setUrl(u)); return () => { on = false; }; }, [id]);
  if (url === undefined) return <span className="thumb hint">…</span>;
  if (!url) return <span className="thumb hint" title="Esta foto está en otro dispositivo y aún no se ha subido a Drive">sin foto</span>;
  return <img className="thumb" src={url} alt="Foto de la tutoría" onClick={() => onOpen?.(url)} />;
}

/** Pestaña «Tutorías y familia» de la ficha: historial con la familia (tutorías del calendario, actas, llamadas…). */
export function TutoriasTab({ s, newSignal = 0 }: { s: Student; newSignal?: number }) {
  const { doc } = useStore();
  const [edit, setEdit] = useState<Omit<Tutoria, '_ts' | '_dev'> | null>(null);
  const [big, setBig] = useState<string | null>(null);
  const [prep, setPrep] = useState(false);
  useEffect(() => { if (newSignal) setEdit({ id: uid('tu_'), studentId: s.id, date: today() }); }, [newSignal]);
  const hist = familyHistory(doc, s.id);
  const noActa = hist.filter((e) => e.status === 'sin acta').length;
  return (
    <div className="tutorias">
      <div className="row wrap">
        <button className="primary" onClick={() => setEdit({ id: uid('tu_'), studentId: s.id, date: today() })}>+ Tutoría</button>
        <button onClick={() => setEdit({ id: uid('tu_'), studentId: s.id, date: today(), via: 'Llamada' })}>+ Otro contacto (llamada, agenda…)</button>
        <button className="ask" onClick={() => setPrep(true)}>🗒 Preparar tutoría</button>
        <span className="hint">Las tutorías que pongas en el calendario con este alumno salen aquí solas.</span>
      </div>
      {noActa > 0 && <p className="warn-line">📝 {noActa === 1 ? 'Hay 1 tutoría' : `Hay ${noActa} tutorías`} sin acta. Añade el resumen o una foto, o pásale el acta a Claude en el chat.</p>}
      {hist.length === 0 && <p className="hint">Aún no hay nada con la familia.</p>}
      <ul className="plain fam-hist">
        {hist.map((e) => (
          <li key={e.id} className={`fam-entry ${e.status === 'programada' ? 'future' : e.status === 'sin acta' ? 'pending' : ''}`}>
            <div className="row wrap">
              <b>{dmy(e.date)}{e.time ? ` · ${e.time}` : ''}</b>
              <span className="tag">{VIA_ICON[e.via] ?? '•'} {e.via}</span>
              {e.status === 'programada' && <span className="tag blue">📅 Programada</span>}
              {e.noShow && <span className="tag red">🚫 No acudió</span>}
              {e.status === 'sin acta' && <span className="tag orange">Sin acta</span>}
              {e.eventId && <span className="hint">del calendario</span>}
              <span className="spacer" />
              {e.tutoria && <button className="small" onClick={() => setEdit(e.tutoria!)}>{e.status === 'sin acta' ? 'Añadir acta' : 'Editar'}</button>}
            </div>
            {e.title && e.title !== e.via && <div>{e.title}{e.with && <span className="hint"> · con {e.with}</span>}</div>}
            {!e.title && e.with && <div className="hint">con {e.with}</div>}
            {e.summary && <p className="pre">{e.summary}</p>}
            {e.photos?.length ? <div className="row wrap">{e.photos.map((p) => <FilePhoto key={p} id={p} onOpen={setBig} />)}</div> : null}
          </li>
        ))}
      </ul>
      {edit && <TutoriaEditor t={edit} onClose={() => setEdit(null)} />}
      {prep && <TutoriaPrepModal studentId={s.id} onClose={() => setPrep(false)} />}
      {big && <Modal wide title="Foto de la tutoría" onClose={() => setBig(null)}><img src={big} alt="" style={{ maxWidth: '100%' }} /></Modal>}
    </div>
  );
}

const VIA_ICON: Record<string, string> = { 'Tutoría': '👪', 'Videollamada': '💻', 'Llamada': '📞', 'Nota en la agenda': '📒', 'Correo': '✉️', 'A la entrada o salida': '🚪', 'Anotación': '📝', 'Otro': '•' };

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
    const rec = { ...d, with: d.with?.trim() || undefined, summary: d.summary?.trim() || undefined, photos: d.photos?.length ? d.photos : undefined,
      reason: d.reason?.trim() || undefined, time: d.time || undefined, noShow: d.noShow || undefined, via: d.via && d.via !== 'Tutoría' ? d.via : undefined };
    transact('Tutoría', (tx) => tx.put('tutorias', rec as Tutoria));
    onClose();
  };
  const remove = async () => {
    if (!(await ask('¿Borrar esta tutoría?'))) return;
    transact('Borrar tutoría', (tx) => tx.remove('tutorias', t.id));
    onClose();
  };
  return (
    <Modal title={d.via && d.via !== 'Tutoría' ? 'Contacto con la familia' : exists ? 'Tutoría' : 'Nueva tutoría'} onClose={onClose} actions={<>
      {exists && <button className="danger" onClick={remove}>Borrar</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={busy} onClick={save}>Guardar</button>
    </>}>
      <div className="row wrap">
        <label className="field"><span>Fecha</span><input type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></label>
        <label className="field"><span>Hora</span><input type="time" value={d.time ?? ''} onChange={(e) => setD({ ...d, time: e.target.value })} /></label>
        <label className="field"><span>Cómo</span><select value={d.via ?? 'Tutoría'} onChange={(e) => setD({ ...d, via: e.target.value })}>
          {VIAS.map((v) => <option key={v}>{v}</option>)}</select></label>
        <label className="field"><span>Con quién</span><input list="tut-with" value={d.with ?? ''} onChange={(e) => setD({ ...d, with: e.target.value })} placeholder="Madre, padre, los dos…" /></label>
        <datalist id="tut-with">{['Madre', 'Padre', 'Madre y padre', 'Abuela', 'Tutor legal', 'Orientación'].map((x) => <option key={x} value={x} />)}</datalist>
      </div>
      <label className="check"><input type="checkbox" checked={!!d.noShow} onChange={(e) => setD({ ...d, noShow: e.target.checked })} /> 🚫 Estaba citada y la familia <b>no acudió</b></label>
      <label className="field"><span>Motivo</span><input value={d.reason ?? ''} onChange={(e) => setD({ ...d, reason: e.target.value })} placeholder="Seguimiento, lectura, conducta, inicio de curso…" /></label>
      {d.eventId && <p className="hint">📅 Viene de un evento del calendario: la fecha y el motivo se cambian allí.</p>}
      <label className="field"><span>Resumen y acuerdos (acta)</span><textarea rows={5} value={d.summary ?? ''} onChange={(e) => setD({ ...d, summary: e.target.value })} placeholder="Qué se habló, acuerdos, próxima cita…" /></label>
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
