import { useState } from 'react';
import { live } from '../model/grading';
import { exportDiaryPdf } from '../model/export';
import { addDays, addManualSession, diaryEntries, linkLabel, longDate, saveSession } from '../model/planner';
import type { Doc, Notebook } from '../model/types';
import { today } from './Attendance';
import { notify } from './dialogs';
import { SessionEditor } from './Planner';

/** Cuaderno de clase de una asignatura: una ficha por sesión, de la más reciente a la más antigua. */
export function Diary({ doc, nb, onOpenPlanner, onAttendance, onOpenNotebook }: {
  doc: Doc; nb: Notebook; onOpenPlanner: () => void;
  onAttendance: (groupId: string, date: string) => void; onOpenNotebook: (id: string) => void;
}) {
  const t = today();
  const [onlyFilled, setOnlyFilled] = useState(false);
  const [limit, setLimit] = useState(20);
  const [newDate, setNewDate] = useState(t);
  const [open, setOpen] = useState<{ date: string; periodId: string } | null>(null);
  const entries = diaryEntries(doc, nb.id, addDays(t, 7));
  const inTimetable = live(doc.slots).some((s) => s.notebookId === nb.id);
  const shown = entries.filter((e) => !onlyFilled || e.session?.diary || e.session?.title || e.session?.plan);
  const att = (date: string) => {
    const a = live(doc.attendance).filter((x) => x.groupId === nb.groupId && x.date === date);
    const n = (st: string) => a.filter((x) => x.status === st).length;
    return a.length ? [n('F') && `${n('F')} falta(s)`, n('FJ') && `${n('FJ')} justif.`, n('R') && `${n('R')} retraso(s)`].filter(Boolean).join(' · ') || 'Todos presentes' : '';
  };

  return (
    <>
      <div className="toolbar small">
        <label className="check"><input type="checkbox" checked={onlyFilled} onChange={(e) => setOnlyFilled(e.target.checked)} /> Solo sesiones con algo escrito</label>
        <span className="spacer" />
        <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} aria-label="Fecha de la sesión" />
        <button onClick={() => newDate && addManualSession(nb.id, newDate)}>+ Sesión fuera del horario</button>
        <button onClick={() => exportDiaryPdf(doc, nb, entries).catch((e) => notify('No se pudo exportar: ' + (e as Error).message))}>PDF</button>
      </div>
      {!inTimetable && (
        <div className="msg">
          {nb.subject} no está en tu horario, así que aquí solo aparecen las sesiones que añadas a mano.{' '}
          <button onClick={onOpenPlanner}>Configurar el horario</button>
        </div>
      )}
      {!shown.length && inTimetable && <p className="hint">No hay sesiones todavía.</p>}
      <div className="diary">
        {shown.slice(0, limit).map((e) => {
          const s = e.session;
          const future = e.date > t;
          const a = att(e.date);
          return (
            <div key={`${e.date}|${e.periodId}`} className={`card diary-entry${e.date === t ? ' today' : ''}${future ? ' future' : ''}`}>
              <div className="row">
                <b>{longDate(e.date)}</b>{e.time && <small> · {e.time}</small>}
                {s?.done && <span className="tag ok">dada</span>}
                <span className="spacer" />
                {a && <small className="hint">{a}</small>}
                <button onClick={() => setOpen({ date: e.date, periodId: e.periodId })}>Editar</button>
              </div>
              {(s?.title || s?.plan) && <p className="d-plan"><small>Planificado:</small> {s.title && <b>{s.title}</b>}{s.title && s.plan ? ' · ' : ''}{s.plan}</p>}
              {s?.homework && <p className="d-hw"><small>Deberes:</small> {s.homework}</p>}
              {!!s?.links?.length && <p className="p-links">{s.links.map((l, i) => <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">🔗 {linkLabel(l)}</a>)}</p>}
              {future && !s?.title && !s?.plan && !s?.homework && <p className="hint">Sin planificar</p>}
              {(!future || s?.diary) && <textarea key={`${s?._ts ?? 0}`} rows={2} defaultValue={s?.diary ?? ''} aria-label="Qué se hizo"
                placeholder="Qué se hizo, cómo fue, qué quedó pendiente…"
                onBlur={(ev) => ev.target.value !== (s?.diary ?? '') && saveSession(e.date, e.periodId, { diary: ev.target.value }, 'Escribir en el diario')} />}
            </div>
          );
        })}
      </div>
      {shown.length > limit && <button onClick={() => setLimit(limit + 40)}>Ver sesiones anteriores</button>}
      {open && <SessionEditor doc={doc} {...open} onClose={() => setOpen(null)} onAttendance={onAttendance} onOpenNotebook={onOpenNotebook} />}
    </>
  );
}
