import { useState } from 'react';
import { FICHA_SUGGESTIONS, norm } from '../model/notes';
import { transact } from '../model/store';
import type { Doc, Student } from '../model/types';
import { Modal } from './Modal';

/**
 * Ficha inicial de la clase: el maestro elige los apartados (Información inicial, Nivel de lectura…)
 * y los rellena para todos los alumnos en una tabla. Cada apartado sale después en la ficha de cada uno.
 */
export function FichaInicial({ doc, groupId, students, onClose }: { doc: Doc; groupId: string; students: Student[]; onClose: () => void }) {
  const g = doc.groups[groupId];
  const [fields, setFields] = useState<string[]>(g?.fichaFields?.length ? g.fichaFields : ['Información inicial (septiembre)', 'Nivel de lectura', 'Apoyos y refuerzos']);
  const [vals, setVals] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(students.map((s) => [s.id, Object.fromEntries((s.extra ?? []).map((e) => [norm(e.label), e.value]))])));
  const [newField, setNewField] = useState('');
  const val = (sid: string, f: string) => vals[sid]?.[norm(f)] ?? '';
  const setVal = (sid: string, f: string, v: string) => setVals({ ...vals, [sid]: { ...vals[sid], [norm(f)]: v } });
  const add = () => { const f = newField.trim(); if (f && !fields.some((x) => norm(x) === norm(f))) setFields([...fields, f]); setNewField(''); };
  const save = () => {
    transact('Ficha inicial de la clase', (tx) => {
      tx.patch('groups', groupId, { fichaFields: fields.length ? fields : undefined });
      for (const s of students) {
        const keep = (s.extra ?? []).filter((e) => !fields.some((f) => norm(f) === norm(e.label)));
        const mine = fields.map((f) => ({ label: f, value: val(s.id, f).trim() })).filter((e) => e.value);
        const extra = [...mine, ...keep];
        const before = JSON.stringify(s.extra ?? []);
        if (JSON.stringify(extra) !== before) tx.patch('students', s.id, { extra: extra.length ? extra : undefined });
      }
    });
    onClose();
  };
  return (
    <Modal wide title={`📋 Ficha inicial de ${g?.name ?? 'la clase'}`} onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save}>Guardar</button>
    </>}>
      <p className="hint">Elige los apartados que quieres en la ficha de todos y rellénalos aquí de una vez. Luego salen en «Datos y familia» de cada alumno, y se pueden cambiar allí.</p>
      <div className="row wrap">
        {fields.map((f) => <span key={f} className="chip static">{f} <button className="small" title="Quitar este apartado de la ficha de la clase (lo escrito no se borra)" onClick={() => setFields(fields.filter((x) => x !== f))}>✕</button></span>)}
        <input list="ficha-sug" placeholder="Nuevo apartado…" value={newField} onChange={(e) => setNewField(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <datalist id="ficha-sug">{FICHA_SUGGESTIONS.filter((x) => !fields.includes(x)).map((x) => <option key={x} value={x} />)}</datalist>
        <button onClick={add} disabled={!newField.trim()}>Añadir apartado</button>
      </div>
      {fields.length > 0 && (
        <div className="ficha-grid-wrap">
          <table className="ficha-grid">
            <thead><tr><th>Alumno</th>{fields.map((f) => <th key={f}>{f}</th>)}</tr></thead>
            <tbody>{students.map((s) => (
              <tr key={s.id}><td>{s.firstName} {s.lastName}</td>
                {fields.map((f) => <td key={f}><textarea rows={2} value={val(s.id, f)} onChange={(e) => setVal(s.id, f, e.target.value)} /></td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
