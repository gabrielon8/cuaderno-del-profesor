import { useMemo, useState } from 'react';
import {
  achievement, areaById, competenciaGrades, competenciaOf, criteriaFor, criteriaGrades, curriculumOf, linkedColumns,
  useCurriculum, type Area, type Curriculum,
} from '../model/curriculum';
import { fmt, live } from '../model/grading';
import type { Doc, Notebook } from '../model/types';
import { exportCriteriaPdf } from '../model/export';
import { notify } from './dialogs';
import { Modal } from './Modal';
import { fullName } from './Grid';

const LEVELS = [1, 2, 3, 4, 5, 6];

function SourceNote({ cur }: { cur: Curriculum }) {
  return <p className="hint">Fuente: {cur.source} Revisa siempre el texto oficial del BOCM.</p>;
}

/** Biblioteca: competencias específicas y criterios de evaluación de toda Primaria. */
export function CurriculumBrowser() {
  const cur = useCurriculum();
  const [area, setArea] = useState('matematicas');
  const [level, setLevel] = useState(3);
  const [q, setQ] = useState('');
  if (!cur) return <p className="hint">Cargando el currículo…</p>;
  const a = areaById(cur, area) ?? cur.areas[0];
  const crit = criteriaFor(cur, a.id, level);
  const levels = LEVELS.filter((l) => a.courses[String(l)]);
  const needle = q.trim().toLowerCase();
  return (
    <div className="panel">
      <div className="toolbar">
        <select value={a.id} onChange={(e) => setArea(e.target.value)} aria-label="Área">
          {cur.areas.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <div className="seg">
          {levels.map((l) => <button key={l} className={l === level ? 'on' : ''} onClick={() => setLevel(l)}>{l}.º</button>)}
        </div>
        <input type="search" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!crit.length && <p className="msg">{a.name} no tiene criterios en {level}.º (en Madrid se da en {levels.map((l) => `${l}.º`).join(', ')}).</p>}
      {a.competencias.map((ce) => {
        const list = crit.filter((c) => competenciaOf(c.code) === ce.n && (!needle || c.text.toLowerCase().includes(needle) || c.code.startsWith(needle)));
        if (needle && !list.length && !ce.text.toLowerCase().includes(needle)) return null;
        return (
          <div key={ce.n} className="card ce">
            <h3>Competencia específica {ce.n}</h3>
            <p>{ce.text}</p>
            {ce.note && <p className="msg">⚠ {ce.note}</p>}
            {list.length > 0 && <ul className="crit-list">
              {list.map((c) => <li key={c.code}><b>{c.code}</b> {c.text}</li>)}
            </ul>}
          </div>
        );
      })}
      <SourceNote cur={cur} />
    </div>
  );
}

/** Elegir los criterios que evalúa una columna. */
export function CriteriaPicker({ doc, nb, value, onChange, onClose }: {
  doc: Doc; nb: Notebook; value: string[]; onChange: (v: string[]) => void; onClose: () => void;
}) {
  const cur = useCurriculum();
  const { area, level } = curriculumOf(doc, nb);
  const [sel, setSel] = useState(new Set(value));
  const [q, setQ] = useState('');
  const toggle = (code: string) => { const n = new Set(sel); if (n.has(code)) n.delete(code); else n.add(code); setSel(n); };
  const sorted = (s: Set<string>) => [...s].sort((x, y) => x.localeCompare(y, 'es', { numeric: true }));
  const a = cur && areaById(cur, area);
  const crit = cur ? criteriaFor(cur, area, level) : [];
  const needle = q.trim().toLowerCase();
  return (
    <Modal wide title="Criterios de evaluación" onClose={onClose} actions={<>
      <span className="hint">{sel.size} elegido(s)</span>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => { onChange(sorted(sel)); onClose(); }}>Aceptar</button>
    </>}>
      {!cur ? <p className="hint">Cargando…</p> : !a || !level ? (
        <p className="msg">Este cuaderno no tiene área o curso del currículo. Elígelos en ⚙ Ajustes del cuaderno.</p>
      ) : <>
        <div className="toolbar">
          <b>{a.name} · {level}.º</b>
          <input type="search" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {a.competencias.map((ce) => {
          const list = crit.filter((c) => competenciaOf(c.code) === ce.n && (!needle || c.text.toLowerCase().includes(needle)));
          if (!list.length) return null;
          return (
            <fieldset key={ce.n} className="ce-pick">
              <legend title={ce.text}>CE {ce.n}. {ce.text.length > 140 ? ce.text.slice(0, 140) + '…' : ce.text}</legend>
              {list.map((c) => (
                <label key={c.code} className="check crit">
                  <input type="checkbox" checked={sel.has(c.code)} onChange={() => toggle(c.code)} />
                  <span><b>{c.code}</b> {c.text}</span>
                </label>
              ))}
            </fieldset>
          );
        })}
      </>}
    </Modal>
  );
}

/** Pestaña «Competencias»: nota de cada alumno por competencia específica y por criterio. */
export function CriteriaGrid({ doc, nb }: { doc: Doc; nb: Notebook }) {
  const cur = useCurriculum();
  const terms = live(doc.terms).filter((t) => t.notebookId === nb.id).sort((a, b) => a.order - b.order);
  const [period, setPeriod] = useState<string>('all');
  const [detail, setDetail] = useState(false);
  const { area, level } = curriculumOf(doc, nb);
  const students = live(doc.students).filter((s) => s.groupId === nb.groupId).sort((a, b) => a.order - b.order);
  const cols = useMemo(() => linkedColumns(doc, nb.id, period), [doc, nb.id, period]);
  if (!cur) return <p className="hint">Cargando el currículo…</p>;
  const a: Area | undefined = areaById(cur, area);
  if (!a || !level) return <p className="msg">Elige el área y el curso del currículo en ⚙ Ajustes del cuaderno.</p>;
  const crit = criteriaFor(cur, a.id, level);
  const used = new Set(cols.flatMap((c) => c.criteria ?? []));
  const evaluated = crit.filter((c) => used.has(c.code));
  const ces = a.competencias.filter((ce) => evaluated.some((c) => competenciaOf(c.code) === ce.n));
  const rows = students.map((s) => {
    const byCrit = criteriaGrades(doc, cols, s.id);
    return { s, byCrit, byCe: competenciaGrades(byCrit) };
  });

  return (
    <>
      <div className="toolbar small">
        <span>{a.name} · {level}.º</span>
        <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Periodo">
          <option value="all">Todo el curso</option>
          {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} /> Ver cada criterio</label>
        <span className="spacer" />
        <button disabled={!ces.length} onClick={() => exportCriteriaPdf(doc, nb, cur, period).catch((e) => notify('No se pudo exportar: ' + (e as Error).message))}>PDF</button>
      </div>
      {!ces.length ? (
        <div className="msg">
          <p>Todavía no hay columnas con criterios de evaluación{period !== 'all' ? ' en esta pestaña' : ''}.</p>
          <p>Para vincularlos, toca la cabecera de una columna y pulsa «Elegir criterios». Cada nota de esa columna cuenta como evidencia de sus criterios.</p>
        </div>
      ) : (
        <div className="grid-wrap">
          <table className="grid crit-grid">
            <thead>
              <tr>
                <th className="sticky-col name-head" rowSpan={detail ? 2 : 1}>Alumno</th>
                {ces.map((ce) => {
                  const cs = evaluated.filter((c) => competenciaOf(c.code) === ce.n);
                  return detail
                    ? <th key={ce.n} colSpan={cs.length + 1} className="h-folder" title={ce.text}>CE {ce.n}</th>
                    : <th key={ce.n} className="h-column" title={ce.text}>CE {ce.n}</th>;
                })}
              </tr>
              {detail && <tr>
                {ces.map((ce) => [
                  ...evaluated.filter((c) => competenciaOf(c.code) === ce.n).map((c) => (
                    <th key={c.code} className="h-column" title={`${c.code} ${c.text}\n\nColumnas: ${cols.filter((x) => x.criteria?.includes(c.code)).map((x) => x.name).join(', ')}`}>{c.code}</th>
                  )),
                  <th key={ce.n + 'avg'} className="h-avg">Nota CE {ce.n}</th>,
                ])}
              </tr>}
            </thead>
            <tbody>
              {rows.map(({ s, byCrit, byCe }) => (
                <tr key={s.id}>
                  <th className="sticky-col name-cell"><span>{fullName(s)}</span></th>
                  {ces.map((ce) => detail
                    ? [...evaluated.filter((c) => competenciaOf(c.code) === ce.n).map((c) => <td key={c.code} className="num">{fmt(byCrit.get(c.code) ?? null)}</td>),
                       <td key={ce.n} className={`avg${(byCe.get(ce.n) ?? 10) < 5 ? ' fail' : ''}`} title={achievement(byCe.get(ce.n))}>{fmt(byCe.get(ce.n) ?? null)}</td>]
                    : <td key={ce.n} className={`avg${(byCe.get(ce.n) ?? 10) < 5 ? ' fail' : ''}`} title={achievement(byCe.get(ce.n))}>{fmt(byCe.get(ce.n) ?? null)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className="card">
        <summary>Criterios evaluados: {evaluated.length} de {crit.length}</summary>
        <ul className="crit-list">
          {crit.map((c) => {
            const by = cols.filter((x) => x.criteria?.includes(c.code));
            return <li key={c.code} className={by.length ? '' : 'muted'}><b>{c.code}</b> {c.text}
              <br /><small>{by.length ? `Evaluado en: ${by.map((x) => x.name).join(', ')}` : 'Sin evaluar todavía'}</small></li>;
          })}
        </ul>
      </details>
      <p className="hint">La nota de un criterio es la media de las columnas que lo evalúan; la de una competencia, la media de sus criterios con nota. Lo que no tiene notas no cuenta (no es un 0). Pasa el ratón por una nota para ver el nivel de logro.</p>
      <SourceNote cur={cur} />
    </>
  );
}

export function CurriculumFields({ doc, nb, onChange }: { doc: Doc; nb: Notebook; onChange: (p: { area?: string; level?: number }) => void }) {
  const cur = useCurriculum();
  const { area, level } = curriculumOf(doc, nb);
  return (
    <fieldset className="field">
      <legend>Currículo LOMLOE (Comunidad de Madrid)</legend>
      <div className="row wrap">
        <select value={area ?? ''} onChange={(e) => onChange({ area: e.target.value || undefined, level })} aria-label="Área del currículo">
          <option value="">— Sin área —</option>
          {cur?.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select value={level ?? ''} onChange={(e) => onChange({ area, level: Number(e.target.value) || undefined })} aria-label="Curso">
          <option value="">— Curso —</option>
          {LEVELS.map((l) => <option key={l} value={l}>{l}.º Primaria</option>)}
        </select>
      </div>
      <small>Define qué competencias específicas y criterios de evaluación puedes vincular a las columnas.</small>
    </fieldset>
  );
}
