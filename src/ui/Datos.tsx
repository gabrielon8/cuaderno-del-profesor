import { useState } from 'react';
import { catInfo, DATO_CATS, datos, IDEAS, removeDato, saveDato, type Dato, type DatoCat } from '../model/datos';
import type { Doc } from '../model/types';
import { today } from './Attendance';
import { ask } from './dialogs';
import { Fold } from './Fold';
import { Modal } from './Modal';

const dmy = (d: string) => d.split('-').reverse().join('/');
const daysTo = (d: string, t: string) => Math.round((Date.parse(d) - Date.parse(t)) / 86400000);
const num = (n: number) => n.toLocaleString('es-ES');

/** 🔖 Para no olvidar: revisiones, caducidades y cualquier cosa que quieras tener apuntada. */
export function Datos({ doc }: { doc: Doc }) {
  const t = today();
  const [edit, setEdit] = useState<Partial<Dato> | null>(null);
  const list = datos(doc);
  return (
    <Fold id="datos" className="c-bday" title="🔖 Para no olvidar">
      {!list.length && <p className="hint">La revisión del coche, el dentista, cuándo caduca el pasaporte, a quién dejaste algo…</p>}
      {list.map((x) => {
        const left = x.next ? daysTo(x.next, t) : null;
        return (
          <button key={x.id} className="midia-row as-btn" onClick={() => setEdit(x)}>
            <span className="grow">{catInfo(x.cat).icon} <b>{x.title}</b><br />
              <small>{dmy(x.date)}{x.km !== undefined ? ` · ${num(x.km)} km` : ''}{x.next ? ` · toca ${dmy(x.next)}` : ''}{x.nextKm ? ` o a los ${num(x.nextKm)} km` : ''}</small>
            </span>
            {left !== null && left <= 30 && <b className="when">{left < 0 ? 'Pasado' : left === 0 ? 'Hoy' : `en ${left} d`}</b>}
          </button>
        );
      })}
      <button className="link" onClick={() => setEdit({})}>+ Apuntar algo</button>
      {edit && <DatoEditor d={edit} onClose={() => setEdit(null)} />}
    </Fold>
  );
}

function DatoEditor({ d, onClose }: { d: Partial<Dato>; onClose: () => void }) {
  const [title, setTitle] = useState(d.title ?? '');
  const [cat, setCat] = useState<DatoCat>(d.cat ?? 'coche');
  const [date, setDate] = useState(d.date ?? today());
  const [km, setKm] = useState(d.km?.toString() ?? '');
  const [next, setNext] = useState(d.next ?? '');
  const [nextKm, setNextKm] = useState(d.nextKm?.toString() ?? '');
  const [note, setNote] = useState(d.note ?? '');
  const idea = IDEAS.find((i) => i.title === title);
  const n = (s: string) => (s.trim() ? Number(s.replace(/[.\s]/g, '')) : undefined);
  const save = (again: boolean) => {
    // «Lo he vuelto a hacer»: fecha de hoy, lo anterior al historial y la próxima se calcula de nuevo.
    saveDato(again ? { cat, title: title.trim(), date: today(), km: n(km), note: note.trim() }
      : { id: d.id, cat, title: title.trim(), date, km: n(km), note: note.trim(), next: next || undefined, nextKm: n(nextKm) });
    onClose();
  };
  return (
    <Modal title="🔖 Para no olvidar" onClose={onClose} actions={<>
      {d.id && <button onClick={async () => { if (await ask(`¿Borrar «${d.title}»?`)) { removeDato(d.id!); onClose(); } }}>Borrar</button>}
      {d.id && date !== today() && <button onClick={() => save(true)}>Hecho hoy otra vez</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!title.trim()} onClick={() => save(false)}>Guardar</button>
    </>}>
      {!d.id && DATO_CATS.map((c) => (
        <div key={c.k} className="midia-chips">
          {IDEAS.filter((i) => i.cat === c.k).map((i) => <button key={i.title} type="button" className="chip" onClick={() => { setTitle(i.title); setCat(i.cat); }}>{c.icon} {i.title}</button>)}
        </div>
      ))}
      <label className="field"><span>Qué (puedes escribir lo que quieras)</span><input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      {idea?.hint && <p className="hint">{idea.hint}.</p>}
      <label className="field"><span>Apartado</span><select value={cat} onChange={(e) => setCat(e.target.value as DatoCat)}>{DATO_CATS.map((c) => <option key={c.k} value={c.k}>{c.icon} {c.label}</option>)}</select></label>
      <label className="field"><span>Cuándo lo hice</span><input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      <label className="field"><span>Kilómetros (si hace falta)</span><input inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} /></label>
      <label className="field"><span>Toca otra vez o caduca el</span><input type="date" value={next} onChange={(e) => setNext(e.target.value)} /></label>
      <label className="field"><span>…o a los kilómetros</span><input inputMode="numeric" value={nextKm} onChange={(e) => setNextKm(e.target.value)} /></label>
      <p className="hint">Si lo dejas vacío y es algo que se repite (revisión, seguro, dentista…), la app propone la próxima fecha.</p>
      <label className="field"><span>Nota</span><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {d.log && d.log.length > 0 && <p className="hint">Antes: {d.log.map((l) => `${dmy(l.date)}${l.km !== undefined ? ` (${num(l.km)} km)` : ''}`).join(' · ')}</p>}
    </Modal>
  );
}
