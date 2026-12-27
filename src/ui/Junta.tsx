import { useState } from 'react';
import { fmt, parseGradeInput } from '../model/grading';
import {
  blockMeans, calInfo, CALS, COMP_GRADE, draftValoracion, groupPeriods, groupSheet, juntaId, juntaRow, pct, periodsOf,
  setGroupObs, setJuntaGrade, setJuntaObs, setValoracion, statsOf, studentsOfGroup, type JuntaStats,
} from '../model/junta';
import { exportGroupSheetPdf, exportJuntaPdf } from '../model/export';
import type { Doc, Notebook } from '../model/types';
import { ask, notify } from './dialogs';
import { fullName } from './Grid';

export function CalChip({ n, short }: { n: number | null; short?: boolean }) {
  const c = calInfo(n);
  if (!c) return null;
  return <span className="cal" style={{ color: c.color, background: c.bg }}>{short ? c.k : c.label}</span>;
}

/** Nota de junta: compensatoria con la real tachada y el 4 al lado. */
function JuntaGrade({ junta, rounded, comp, override }: { junta: number | null; rounded: number | null; comp: boolean; override: boolean }) {
  if (junta === null) return <span className="hint">—</span>;
  const c = calInfo(junta)!;
  const struck = (comp || override) && rounded !== null && rounded !== junta;
  return <span className="jgrade">{struck && <s className="real">{fmt(rounded)}</s>}<b style={{ color: c.color }}>{fmt(junta)}</b></span>;
}

function Summary({ st }: { st: JuntaStats }) {
  return (
    <div className="jsum">
      <div><small>Alumnos</small><b>{st.n}</b></div>
      <div><small>Media</small><b>{fmt(st.mean, 2)}</b></div>
      <div><small>Aprobados</small><b>{st.pass} <small>({pct(st.pass, st.graded)})</small></b></div>
      <div><small>Suspensos</small><b className={st.fail ? 'bad' : ''}>{st.fail} <small>({pct(st.fail, st.graded)})</small></b></div>
      {CALS.map((c) => <div key={c.k} style={{ background: c.bg }}><small style={{ color: c.color }}>{c.label}</small><b style={{ color: c.color }}>{st.byCal[c.k]}</b></div>)}
    </div>
  );
}

export function PeriodSelect({ periods, value, onChange }: { periods: { key: string; label: string }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="seg">
      {periods.map((p) => <button key={p.key} className={p.key === value ? 'on' : ''} onClick={() => onChange(p.key)}>{p.label}</button>)}
    </div>
  );
}

/** Pestaña «Junta» de una asignatura: informe para la junta de evaluación. */
export function NotebookJunta({ doc, nb }: { doc: Doc; nb: Notebook }) {
  const periods = periodsOf(doc, nb.id);
  const [key, setKey] = useState(periods[0]?.key ?? 'F');
  const p = periods.find((x) => x.key === key) ?? periods[0];
  const rows = studentsOfGroup(doc, nb.groupId).map((s) => juntaRow(doc, nb, p, s));
  const st = statsOf(rows.map((r) => r.junta));
  const blocks = blockMeans(doc, nb, p);
  const val = doc.juntas[juntaId(nb.id, p.key)];
  const valText = val && !val._del ? val.text ?? '' : '';
  const fails = rows.filter((r) => r.junta !== null && r.junta < 5);

  const editGrade = (sid: string, raw: string, cur: number | null, overridden: boolean) => {
    const t = raw.trim();
    if (!t) { if (overridden) setJuntaGrade(nb.id, p.key, sid, null); return; }
    const res = parseGradeInput(t, 10);
    if ('error' in res || typeof res.value !== 'number') return notify('Escribe una nota de 0 a 10, o déjalo vacío para usar la calculada.');
    const v = Math.round(res.value);
    if (v !== cur || overridden) setJuntaGrade(nb.id, p.key, sid, v);
  };

  return (
    <div className="junta">
      <div className="toolbar small">
        <PeriodSelect periods={periods} value={p.key} onChange={setKey} />
        <span className="spacer" />
        <button onClick={() => exportJuntaPdf(doc, nb, p).catch((e) => notify('No se pudo exportar: ' + (e as Error).message))}>PDF para la junta</button>
      </div>
      <Summary st={st} />
      {fails.length > 0 && <p className="jfails"><b>Suspensos ({fails.length}):</b> {fails.map((r) => `${fullName(r.s)} (${fmt(r.junta)})`).join(' · ')}</p>}

      <div className="grid-wrap jtable">
        <table className="list">
          <thead><tr><th>Nº</th><th>Alumno</th><th>Decimal</th><th>Redondeada</th><th title="Puedes cambiarla a mano">Nota junta</th><th>Calificación</th><th>Observaciones</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.s.id}>
                <td>{i + 1}</td>
                <td>{fullName(r.s)}{r.comp && <span className="tag comp" title="Compensatoria">C</span>}{r.s.dea && <span className="tag dea">DEA</span>}</td>
                <td className="num">{fmt(r.decimal, 2)}</td>
                <td className="num">{fmt(r.rounded)}</td>
                <td className="num jcell">
                  <JuntaGrade {...r} />
                  <input key={`${r.junta}-${r.override}`} className="jin" inputMode="numeric" defaultValue={r.override ? String(r.junta) : ''}
                    placeholder="✎" aria-label={`Nota de junta de ${fullName(r.s)}`} title={r.comp ? `Compensatoria: ${COMP_GRADE} en la junta. Escribe otra nota para cambiarla.` : 'Escribe para cambiar la nota de junta; vacío = la calculada'}
                    onBlur={(e) => editGrade(r.s.id, e.target.value, r.junta, r.override)} />
                </td>
                <td><CalChip n={r.junta} /></td>
                <td className="jobs">
                  <input key={r.obs ?? ''} defaultValue={r.obs ?? ''} placeholder={r.comments.join(' · ') || (r.comp ? 'Compensatoria.' : '')}
                    aria-label={`Observaciones de ${fullName(r.s)}`}
                    onBlur={(e) => e.target.value.trim() !== (r.obs ?? '') && setJuntaObs(nb.id, p.key, r.s.id, e.target.value)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">La nota de junta es la redondeada; los alumnos de compensatoria de {nb.subject} llevan un {COMP_GRADE} (su nota real se ve tachada y sigue guardada en el cuaderno). Puedes escribir otra nota a mano. En gris, los comentarios de las celdas: úsalos como observación o escribe la tuya.</p>

      {blocks.length > 0 && <div className="card">
        <h3>Media del grupo por bloque</h3>
        <table className="list blocks">
          <tbody>
            {blocks.map((b) => (
              <tr key={b.node.id + b.label} className={b.depth ? 'sub' : ''}>
                <td>{b.label}</td>
                <td className="num" style={{ color: calInfo(b.mean !== null ? Math.round(b.mean) : null)?.color }}><b>{fmt(b.mean, 2)}</b></td>
                <td className="hint">{b.graded} con nota</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}

      <div className="card">
        <div className="row"><h3>Valoración para la junta</h3><span className="spacer" />
          <button onClick={async () => {
            if (valText.trim() && !(await ask('¿Sustituir la valoración escrita por un borrador nuevo hecho con los datos?'))) return;
            const d = draftValoracion(doc, nb, p);
            if (!d) return notify('Todavía no hay notas en este periodo.');
            setValoracion(nb.id, p.key, d);
          }}>Generar borrador con los datos</button>
        </div>
        <textarea key={valText} rows={Math.max(5, valText.split('\n').length + 1)} defaultValue={valText}
          placeholder="Puntos fuertes y débiles del grupo, alumnos a seguir, propuestas de mejora…"
          onBlur={(e) => e.target.value !== valText && setValoracion(nb.id, p.key, e.target.value)} />
        <small className="hint">El borrador sale de las notas, las medias por bloque, los comentarios de las celdas y tus observaciones. Revísalo y complétalo.</small>
      </div>
    </div>
  );
}

/** Hoja de notas del grupo: todas las asignaturas, para la junta. */
export function GroupSheet({ doc, groupId }: { doc: Doc; groupId: string }) {
  const periods = groupPeriods(doc, groupId);
  const [key, setKey] = useState(periods[0]?.key ?? 'F');
  const sh = groupSheet(doc, groupId, key);
  if (!sh.nbs.length) return <p className="msg">Este grupo todavía no tiene cuadernos.</p>;
  return (
    <div className="junta">
      <div className="toolbar small">
        <PeriodSelect periods={periods} value={key} onChange={setKey} />
        <span className="spacer" />
        <button onClick={() => exportGroupSheetPdf(doc, groupId, key, periods.find((p) => p.key === key)?.label ?? key)
          .catch((e) => notify('No se pudo exportar: ' + (e as Error).message))}>PDF</button>
      </div>
      <div className="grid-wrap jtable">
        <table className="list sheet">
          <thead><tr><th>Nº</th><th>Alumno</th>{sh.nbs.map((nb) => <th key={nb.id} className="num">{nb.subject}</th>)}<th className="num">Media</th><th className="num">Susp.</th><th>Observaciones</th></tr></thead>
          <tbody>
            {sh.rows.map((r, i) => (
              <tr key={r.s.id}>
                <td>{i + 1}</td>
                <td>{fullName(r.s)}</td>
                {r.grades.map((g, k) => {
                  const c = calInfo(g?.junta);
                  return <td key={k} className="num" style={c ? { background: c.bg } : undefined}>{g ? <JuntaGrade {...g} /> : ''}</td>;
                })}
                <td className="num"><b>{fmt(r.mean, 2)}</b></td>
                <td className={`num${r.fails ? ' bad' : ''}`}>{r.grades.some((g) => g?.junta != null) ? r.fails : ''}</td>
                <td className="jobs"><input key={r.obs ?? ''} defaultValue={r.obs ?? ''} aria-label={`Observaciones de ${fullName(r.s)}`}
                  onBlur={(e) => e.target.value.trim() !== (r.obs ?? '') && setGroupObs(groupId, key, r.s.id, e.target.value)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row wrap top">
        <div className="card">
          <h3>Por asignatura</h3>
          <table className="list">
            <thead><tr><th>Calificación</th>{sh.nbs.map((nb) => <th key={nb.id} className="num">{nb.subject}</th>)}</tr></thead>
            <tbody>
              {CALS.map((c) => <tr key={c.k}><td><span className="cal" style={{ color: c.color, background: c.bg }}>{c.label}</span></td>{sh.bySubject.map((st, i) => <td key={i} className="num">{st.byCal[c.k]}</td>)}</tr>)}
              <tr><td><b>Aprobados</b></td>{sh.bySubject.map((st, i) => <td key={i} className="num"><b>{st.pass}</b> <small>({pct(st.pass, st.graded)})</small></td>)}</tr>
              <tr><td><b>Suspensos</b></td>{sh.bySubject.map((st, i) => <td key={i} className="num">{st.fail}</td>)}</tr>
              <tr><td><b>Media</b></td>{sh.bySubject.map((st, i) => <td key={i} className="num">{fmt(st.mean, 2)}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>Por alumno</h3>
          <table className="list">
            <tbody>
              {['Aprueban todo', 'Suspenden 1', 'Suspenden 2', 'Suspenden 3 o más'].map((l, i) => <tr key={l}><td>{l}</td><td className="num"><b>{sh.byFails[i]}</b></td></tr>)}
            </tbody>
          </table>
        </div>
      </div>
      <p className="hint">Notas de junta de cada asignatura (compensatoria con un {COMP_GRADE}, nota real tachada). Las observaciones de esta hoja son del grupo, distintas de las de cada asignatura.</p>
    </div>
  );
}
