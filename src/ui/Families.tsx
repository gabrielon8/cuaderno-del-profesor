import { useState } from 'react';
import { familyOverview, schoolTermOf, todayISO } from '../model/familyLog';
import type { Doc } from '../model/types';
import { fullName } from './Grid';
import { openStudent } from './StudentFile';
import { TutoriaPrepModal } from './TutoriaPrep';

const dmy = (d?: string) => (d ? d.split('-').reverse().join('/') : '');

/** Pestaña «Familias» del grupo: con quién has hablado, cuándo, qué falta por hacer. */
export function FamiliesView({ doc, groupId }: { doc: Doc; groupId: string }) {
  const [filter, setFilter] = useState<'all' | 'none' | 'acta' | 'next'>('all');
  const [prep, setPrep] = useState<string | null>(null);
  const rows = familyOverview(doc, groupId);
  const term = schoolTermOf(todayISO());
  const counts = { none: rows.filter((r) => !r.inTerm).length, acta: rows.filter((r) => r.noActa.length).length, next: rows.filter((r) => r.next).length };
  const shown = rows.filter((r) => filter === 'all' || (filter === 'none' ? !r.inTerm : filter === 'acta' ? r.noActa.length : r.next));
  return (
    <div className="panel families">
      <div className="toolbar wrap">
        <button className={filter === 'all' ? 'chip on' : 'chip'} onClick={() => setFilter('all')}>Todos ({rows.length})</button>
        <button className={filter === 'none' ? 'chip on' : 'chip'} onClick={() => setFilter('none')}>Sin contacto este trimestre ({counts.none})</button>
        <button className={filter === 'acta' ? 'chip on' : 'chip'} onClick={() => setFilter('acta')}>Tutoría sin acta ({counts.acta})</button>
        <button className={filter === 'next' ? 'chip on' : 'chip'} onClick={() => setFilter('next')}>Con tutoría programada ({counts.next})</button>
      </div>
      <p className="hint">Las tutorías del calendario con alumno se apuntan solas. Toca un alumno para ver su historial y añadir el acta, o pásale el acta a Claude en el chat. «Este trimestre» = {term.label} (aprox.).</p>
      <table className="list fam-table">
        <thead><tr><th>Alumno</th><th>Último contacto</th><th>Este trimestre</th><th>Próxima tutoría</th><th>Sin acta</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.s.id} className="clickable" onClick={() => openStudent(r.s.id, undefined, 'tut')}>
              <td>{fullName(r.s)}</td>
              <td>{r.last ? <>{dmy(r.last.date)} <small className="hint">· {r.last.via}</small></> : <span className="hint">nunca</span>}</td>
              <td className={r.inTerm ? '' : 'warn'}>{r.inTerm || '—'}</td>
              <td>{r.next ? <>{dmy(r.next.date)}{r.next.time ? ` · ${r.next.time}` : ''} <button className="small ask" onClick={(e) => { e.stopPropagation(); setPrep(r.s.id); }}>🗒 Preparar</button></> : ''}</td>
              <td>{r.noActa.length ? <span className="tag orange">{r.noActa.map((e) => dmy(e.date)).join(', ')}</span> : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {prep && <TutoriaPrepModal studentId={prep} onClose={() => setPrep(null)} />}
    </div>
  );
}
