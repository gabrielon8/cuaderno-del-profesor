import { SanctionsLine } from './Sanctions';
import { isDone, sanctionsOn } from '../model/sanctions';
import { useState } from 'react';
import { allPresent, setAttendance } from '../model/actions';
import { live } from '../model/grading';
import { addDays, DAY_NAMES, dayOffNote, isDayOff, longDate, schoolYear, shortDate, termRanges, weekday, weekStart } from '../model/planner';
import type { AttendanceStatus, Doc } from '../model/types';
import { listName } from './Grid';

const STATUSES: { s: AttendanceStatus; label: string }[] = [
  { s: 'P', label: 'Presente' }, { s: 'F', label: 'Falta' }, { s: 'FJ', label: 'Justificada' }, { s: 'R', label: 'Retraso' },
];
export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
};

type Range = { key: string; label: string; title: string; from: string; to: string };

/** Siguiente (o anterior) día lectivo: salta fines de semana, festivos y vacaciones. */
function stepDay(doc: Doc, d: string, dir: 1 | -1): string {
  let x = d;
  for (let i = 0; i < 40; i++) { x = addDays(x, dir); if (weekday(x) <= 5 && !isDayOff(doc, x)) return x; }
  return addDays(d, dir);
}

function ranges(date: string): Record<'week' | 'month' | 'term' | 'year', Range> {
  const ws = weekStart(date);
  const m = date.slice(0, 7);
  const terms = termRanges(date);
  const term = terms.find((t) => date >= t.from && date <= t.to) ?? [...terms].reverse().find((t) => date >= t.from) ?? terms[0];
  const y = schoolYear(date);
  const monthName = new Date(date + 'T12:00:00Z').toLocaleDateString('es-ES', { month: 'long', timeZone: 'UTC' });
  return {
    week: { key: 'week', label: 'Semana', title: `Semana del ${shortDate(ws)}`, from: ws, to: addDays(ws, 6) },
    month: { key: 'month', label: 'Mes', title: monthName, from: `${m}-01`, to: `${m}-31` },
    term: { key: 'term', label: 'Trimestre', title: term.name, from: term.from, to: term.to },
    year: { key: 'year', label: 'Curso', title: `Curso ${y.start.slice(0, 4)}-${y.end.slice(2, 4)}`, from: y.start, to: y.end },
  };
}

/** «2 F · 1 FJ · 1 R» (vacío si no hay nada). */
function Counts({ c }: { c: { F: number; FJ: number; R: number } }) {
  return <span className="att-counts">
    {c.F > 0 && <span className="c-F" title="Faltas sin justificar">{c.F} F</span>}
    {c.FJ > 0 && <span className="c-FJ" title="Faltas justificadas">{c.FJ} FJ</span>}
    {c.R > 0 && <span className="c-R" title="Retrasos">{c.R} R</span>}
  </span>;
}

export function Attendance({ doc, groupId, initialDate }: { doc: Doc; groupId: string; initialDate?: string }) {
  const [date, setDate] = useState(initialDate ?? today());
  const [view, setView] = useState<'day' | 'week'>(() => (localStorage.getItem('asistencia-vista') === 'week' ? 'week' : 'day'));
  const [extra, setExtra] = useState<{ term: boolean; year: boolean }>({ term: false, year: false });
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const all = live(doc.attendance).filter((a) => a.groupId === groupId);
  const R = ranges(date);
  const cols: Range[] = [R.week, R.month, ...(extra.term ? [R.term] : []), ...(extra.year ? [R.year] : [])];
  const count = (sid: string, r: Range) => {
    const c = { F: 0, FJ: 0, R: 0 };
    for (const a of all) if (a.studentId === sid && a.date >= r.from && a.date <= r.to && a.status !== 'P') c[a.status as 'F' | 'FJ' | 'R']++;
    return c;
  };
  const setV = (v: 'day' | 'week') => { setView(v); localStorage.setItem('asistencia-vista', v); };
  const step = (dir: 1 | -1) => setDate(view === 'week' ? addDays(weekStart(date), 7 * dir) : stepDay(doc, date, dir));
  const isToday = date === today();
  const off = isDayOff(doc, date) || weekday(date) > 5;

  return (
    <div className="panel">
      <div className="toolbar wrap">
        <div className="seg">
          <button className={view === 'day' ? 'on' : ''} onClick={() => setV('day')}>Día</button>
          <button className={view === 'week' ? 'on' : ''} onClick={() => setV('week')}>Semana</button>
        </div>
        <button title={view === 'week' ? 'Semana anterior' : 'Día anterior'} onClick={() => step(-1)}>◀</button>
        <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button title={view === 'week' ? 'Semana siguiente' : 'Día siguiente'} onClick={() => step(1)}>▶</button>
        {!isToday && <button onClick={() => setDate(today())}>Hoy</button>}
        {view === 'day' && <button onClick={() => allPresent(groupId, date)}>Todos presentes</button>}
        <span className="spacer" />
        {view === 'day' && <>
          <span className="hint">Ver también:</span>
          <div className="seg">
            <button className={extra.term ? 'on' : ''} onClick={() => setExtra({ ...extra, term: !extra.term })}>Trimestre</button>
            <button className={extra.year ? 'on' : ''} onClick={() => setExtra({ ...extra, year: !extra.year })}>Curso</button>
          </div>
        </>}
      </div>
      {view === 'week' ? <WeekView doc={doc} groupId={groupId} date={date} onDay={(d) => { setDate(d); setV('day'); }} /> : <>
        <p className="hint" style={{ margin: '4px 0' }}>{longDate(date)}{off ? ` · ${weekday(date) > 5 ? 'fin de semana' : dayOffNote(doc, date) || 'no lectivo'}` : ''}</p>
        <SanctionsLine doc={doc} date={date} groupId={groupId} />
        <table className="list attendance">
          <thead><tr><th>Alumno</th><th>{isToday ? 'Hoy' : shortDate(date)}</th>{cols.map((c) => <th key={c.key} title={c.title}>{c.label}</th>)}</tr></thead>
          <tbody>
            {students.map((s) => {
              const cur = doc.attendance[`${groupId}|${date}|${s.id}`];
              const st = cur && !cur._del ? cur.status : null;
              return (
                <tr key={s.id}>
                  <td>{listName(s)}{sanctionsOn(doc, date, groupId).some((x) => x.studentId === s.id && !isDone(doc, x)) && <span className="tag red" title="Castigado hoy"> ⛔</span>}</td>
                  <td className="att-btns">
                    {STATUSES.map(({ s: code, label }) => (
                      <button key={code} title={label} className={`att att-${code}${st === code ? ' on' : ''}`}
                        onClick={() => setAttendance(groupId, date, s.id, st === code ? null : code)}>{code}</button>
                    ))}
                  </td>
                  {cols.map((c) => <td key={c.key}><Counts c={count(s.id, c)} /></td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="hint">Semana: {R.week.title.toLowerCase()} · Mes: {R.month.title}{extra.term ? ` · ${R.term.title}` : ''}{extra.year ? ` · ${R.year.title}` : ''}. F = sin justificar, FJ = justificada, R = retraso.</p>
      </>}
    </div>
  );
}

const NEXT: Record<string, AttendanceStatus | null> = { '': 'P', P: 'F', F: 'FJ', FJ: 'R', R: null };

/** Vista semanal: lunes a viernes; tocar una casilla cambia P → F → FJ → R → vacía. */
function WeekView({ doc, groupId, date, onDay }: { doc: Doc; groupId: string; date: string; onDay: (d: string) => void }) {
  const ws = weekStart(date);
  const days = [0, 1, 2, 3, 4].map((i) => addDays(ws, i));
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const t = today();
  return (
    <>
      <p className="hint" style={{ margin: '4px 0' }}>Semana del {shortDate(days[0])} al {shortDate(days[4])}. Toca una casilla para cambiarla (P → F → FJ → R → vacía); toca el día para pasar lista de ese día.</p>
      <table className="list attendance week">
        <thead><tr><th>Alumno</th>
          {days.map((d, i) => <th key={d} className={d === t ? 'today' : ''}><button className="link" onClick={() => onDay(d)}>{DAY_NAMES[i].slice(0, 3)} {d.slice(8)}</button></th>)}
          <th>Semana</th></tr></thead>
        <tbody>
          {students.map((s) => {
            const c = { F: 0, FJ: 0, R: 0 };
            return (
              <tr key={s.id}>
                <td>{listName(s)}</td>
                {days.map((d) => {
                  if (isDayOff(doc, d)) return <td key={d} className="hint" title={dayOffNote(doc, d) || 'No lectivo'}>—</td>;
                  const cur = doc.attendance[`${groupId}|${d}|${s.id}`];
                  const st = cur && !cur._del ? cur.status : '';
                  if (st && st !== 'P') c[st as 'F' | 'FJ' | 'R']++;
                  return <td key={d}><button className={`att att-${st || 'none'}${st ? ' on' : ''}`} onClick={() => setAttendance(groupId, d, s.id, NEXT[st])}>{st || '·'}</button></td>;
                })}
                <td><Counts c={c} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
