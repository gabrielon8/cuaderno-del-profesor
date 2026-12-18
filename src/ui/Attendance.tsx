import { SanctionsLine } from './Sanctions';
import { isDone, sanctionsOn } from '../model/sanctions';
import { useState } from 'react';
import { allPresent, setAttendance } from '../model/actions';
import { live } from '../model/grading';
import type { AttendanceStatus, Doc } from '../model/types';
import { fullName } from './Grid';

const STATUSES: { s: AttendanceStatus; label: string }[] = [
  { s: 'P', label: 'Presente' }, { s: 'F', label: 'Falta' }, { s: 'FJ', label: 'Justificada' }, { s: 'R', label: 'Retraso' },
];
export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
};

export function Attendance({ doc, groupId, initialDate }: { doc: Doc; groupId: string; initialDate?: string }) {
  const [date, setDate] = useState(initialDate ?? today());
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const all = live(doc.attendance).filter((a) => a.groupId === groupId);
  const count = (sid: string, st: AttendanceStatus) => all.filter((a) => a.studentId === sid && a.status === st).length;

  return (
    <div className="panel">
      <div className="toolbar">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button onClick={() => allPresent(groupId, date)}>Todos presentes</button>
      </div>
      <SanctionsLine doc={doc} date={date} groupId={groupId} />
      <table className="list attendance">
        <thead><tr><th>Alumno</th><th>Hoy</th><th title="Faltas en el curso">F</th><th title="Justificadas">FJ</th><th title="Retrasos">R</th></tr></thead>
        <tbody>
          {students.map((s) => {
            const cur = doc.attendance[`${groupId}|${date}|${s.id}`];
            const st = cur && !cur._del ? cur.status : null;
            return (
              <tr key={s.id}>
                <td>{fullName(s)}{sanctionsOn(doc, date, groupId).some((x) => x.studentId === s.id && !isDone(doc, x)) && <span className="tag red" title="Castigado hoy"> ⛔</span>}</td>
                <td className="att-btns">
                  {STATUSES.map(({ s: code, label }) => (
                    <button key={code} title={label} className={`att att-${code}${st === code ? ' on' : ''}`}
                      onClick={() => setAttendance(groupId, date, s.id, st === code ? null : code)}>{code}</button>
                  ))}
                </td>
                <td>{count(s.id, 'F') || ''}</td>
                <td>{count(s.id, 'FJ') || ''}</td>
                <td>{count(s.id, 'R') || ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
