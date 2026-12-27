import { isBlurred, usePrivacy } from './privacyState';
import { bandFor, bandsOf } from '../model/colors';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { setComment, setGrade, updateNotebook, updateTerm } from '../model/actions';
import { childrenOf, courseValue, fmt, gradeId, live, numericValue, roundGrade, termValue, weightPercent, parseGradeInput, colMax, NP, roundLabel, roundTo, shownValue } from '../model/grading';
import type { CalcMode, ColorBand, Doc, Node, Notebook, Student } from '../model/types';
import { PromptModal } from './Modal';
import { notify } from './dialogs';
import { RubricEval } from './Rubrics';
import { openStudent } from './StudentFile';
import { openQuickEntry, QuickEntryHost } from './QuickEntry';
import { BandLegend, ColorBandsModal } from './ColorBands';

type Leaf = { col: Node } | { empty: Node } | { avg: Node };
interface HeadCell { node: Node; span: number; leaf: boolean; avg?: boolean; rowSpan?: number }

function leafCount(doc: Doc, n: Node, avg: boolean): number {
  if (n.kind === 'column') return 1;
  const ch = childrenOf(doc, n.termId, n.id);
  if (!ch.length) return 1;
  return ch.reduce((s, c) => s + leafCount(doc, c, avg), 0) + (avg ? 1 : 0);
}
function depthOf(doc: Doc, n: Node): number {
  if (n.kind === 'column') return 1;
  const ch = childrenOf(doc, n.termId, n.id);
  return 1 + (ch.length ? Math.max(...ch.map((c) => depthOf(doc, c))) : 0);
}

/** Calcula filas de cabecera (carpetas › categorías › columnas) y la lista de hojas. */
function layout(doc: Doc, termId: string, avg: boolean) {
  const top = childrenOf(doc, termId, null);
  const maxDepth = Math.max(1, ...top.map((n) => depthOf(doc, n)));
  const rows: HeadCell[][] = Array.from({ length: maxDepth }, () => []);
  const leaves: Leaf[] = [];
  const walk = (n: Node, d: number) => {
    const ch = n.kind === 'column' ? [] : childrenOf(doc, termId, n.id);
    const leaf = n.kind === 'column' || ch.length === 0;
    rows[d].push({ node: n, span: leafCount(doc, n, avg), leaf, rowSpan: leaf ? maxDepth - d : 1 });
    if (n.kind === 'column') leaves.push({ col: n });
    else if (!ch.length) leaves.push({ empty: n });
    else {
      ch.forEach((c) => walk(c, d + 1));
      if (avg) {
        rows[d + 1].push({ node: n, span: 1, leaf: true, avg: true, rowSpan: maxDepth - d - 1 });
        leaves.push({ avg: n });
      }
    }
  };
  top.forEach((n) => walk(n, 0));
  return { rows, leaves, maxDepth };
}

/** Fondo según la calificación (si están activados los colores por nota). */
const tint = (bands: ColorBand[] | null | undefined, v: number | null) => { const b = bandFor(bands, v); return b?.bg ? { background: b.bg } : undefined; };

const MODE_SHORT: Record<CalcMode, string> = { weighted: 'ponderada', mean: 'media', sum: 'suma', max: 'máxima', min: 'mínima' };

/** Texto pequeño bajo el nombre: peso en %, o cómo cuenta según el modo del padre. */
function subLabel(doc: Doc, n: Node): string {
  const parent = n.parentId ? doc.nodes[n.parentId] : undefined;
  const pm = parent?.calc ?? 'weighted';
  const parts: string[] = [];
  if (!(n.weight > 0)) parts.push('no cuenta');
  else if (pm === 'weighted') parts.push(`${Math.round(weightPercent(doc, n))} %`);
  else if (pm === 'sum' && n.kind === 'column' && (n.type ?? 'number') === 'number') parts.push(`${fmt(n.max ?? 10)} pt`);
  if (n.kind !== 'column' && n.calc && n.calc !== 'weighted') parts.push(n.calc === 'sum' && n.max ? `suma (máx. ${fmt(n.max)})` : MODE_SHORT[n.calc]);
  if (n.round) parts.push(`red. ${roundLabel(n.round)}`);
  if (n.kind === 'column') {
    if (n.type === 'rubric') parts.push(`rúbrica${n.rubricId && doc.rubrics[n.rubricId] ? '' : ' ⚠'}`);
    if ((n.type ?? 'number') === 'number' && colMax(n) !== 10 && pm !== 'sum') parts.push(`sobre ${fmt(colMax(n))}`);
    if (n.criteria?.length) parts.push(`CE ${n.criteria.join(', ')}`);
    else if (n.type && n.type !== 'number') parts.push(typeLabel(n));
    else if (pm !== 'sum' && n.max && n.max !== 10) parts.push(`/${fmt(n.max)}`);
  }
  return parts.join(' · ');
}

export const fullName = (s: Student) => `${s.lastName}, ${s.firstName}`;
export type NameStyle = 'completo' | 'corto' | 'nombre' | 'inicial';
export const NAME_STYLES: [NameStyle, string][] = [
  ['completo', 'García López, Pepe'], ['corto', 'Pepe G.'], ['nombre', 'Pepe'], ['inicial', 'P.'],
];
/** Lo pone App al cambiar el ajuste «nombres» (Alumnos › Nombres en las listas). */
let nameStyle: NameStyle = 'completo';
export const setNameStyle = (s: string | undefined) => { nameStyle = (NAME_STYLES.some(([k]) => k === s) ? s : 'completo') as NameStyle; };
const shownName = (s: Student) => {
  const first = s.firstName.trim().split(/\s+/)[0] ?? '';
  // «de la Rosa» → «R.», no «d.».
  const sur = (s.lastName.trim().replace(/^((de|del|la|las|los|el|y)\s+)+/i, '')[0] ?? '').toUpperCase();
  if (nameStyle === 'corto') return `${first}${sur ? ` ${sur}.` : ''}`;
  if (nameStyle === 'nombre') return first;
  if (nameStyle === 'inicial') return `${first[0] ?? ''}.`;
  return fullName(s);
};
/** Con número de lista delante: «5. García, Pepe» (o en corto, según el ajuste). */
export const listName = (s: Student) => `${s.num ? `${s.num}. ` : ''}${shownName(s)}`;
type SortMode = 'list' | 'name' | 'grade';
const SORT_LABEL: Record<SortMode, string> = { list: 'Orden de lista', name: 'Apellidos A-Z', grade: 'Nota (de mayor a menor)' };

function useStudents(doc: Doc, groupId: string, sort: SortMode, gradeOf: (s: Student) => number | null) {
  // Con las notas borrosas, el orden por nota las delataría.
  if (usePrivacy() === 'blur' && sort === 'grade') sort = 'list';
  const base = live(doc.students).filter((s) => s.groupId === groupId);
  if (sort === 'name') return base.sort((a, b) => a.lastName.localeCompare(b.lastName, 'es') || a.firstName.localeCompare(b.firstName, 'es'));
  if (sort === 'grade') return base.sort((a, b) => (gradeOf(b) ?? -1) - (gradeOf(a) ?? -1));
  return base.sort((a, b) => a.order - b.order);
}

function NameCell({ s, notebook }: { s: Student; notebook: Notebook }) {
  return (
    <th className="sticky-col name-cell clickable" title="Ver ficha del alumno" onClick={() => openStudent(s.id, notebook.id)}>
      {s.photo && <img src={s.photo} alt="" className="avatar" />}
      <span>{listName(s)}</span>
      {s.dea && <span className="tag dea" title="DEA">DEA</span>}
      {s.compensatoria?.includes(notebook.id) && <span className="tag comp" title="Compensatoria">C</span>}
    </th>
  );
}

function GridOptions({ sort, setSort, avg, setAvg, quick, setQuick, notebook }: {
  sort: SortMode; setSort: (s: SortMode) => void; avg?: boolean; setAvg?: (v: boolean) => void; quick?: boolean; setQuick?: (v: boolean) => void; notebook?: Notebook;
}) {
  const [editColors, setEditColors] = useState(false);
  return (
    <div className="toolbar small">
      <label className="check">Ordenar:
        <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)}>
          {(Object.keys(SORT_LABEL) as SortMode[]).map((k) => <option key={k} value={k}>{SORT_LABEL[k]}</option>)}
        </select>
      </label>
      {setAvg && <label className="check"><input type="checkbox" checked={!!avg} onChange={(e) => setAvg(e.target.checked)} /> Ver medias de temas y categorías</label>}
      {setQuick && <label className="check" title="Al tocar una celda se abre una tarjeta grande con el alumno; Intro guarda y pasa al siguiente">
        <input type="checkbox" checked={!!quick} onChange={(e) => setQuick(e.target.checked)} /> ⚡ Modo rápido (tocar una celda abre la tarjeta)</label>}
      {notebook && <label className="check" title="Fondo de cada nota según los colores que elijas">
        <input type="checkbox" checked={notebook.gradeColors !== false} onChange={(e) => updateNotebook(notebook.id, { gradeColors: e.target.checked })} /> 🎨 Colores por nota</label>}
      {notebook && <BandLegend nb={notebook} />}
      {notebook && <button className="small" onClick={() => setEditColors(true)}>Elegir colores…</button>}
      {notebook && editColors && <ColorBandsModal nb={notebook} onClose={() => setEditColors(false)} />}
    </div>
  );
}

const pref = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const savePref = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

export function Grid({ doc, notebook, termId, onEditNode, onAddInside, onEditFinal }: {
  doc: Doc; notebook: Notebook; termId: string; onEditNode: (n: Node) => void;
  onAddInside?: (n: Node) => void; onEditFinal?: () => void;
}) {
  const [sort, setSortRaw] = useState<SortMode>(() => pref('cuaderno-sort', 'list'));
  const [avg, setAvgRaw] = useState<boolean>(() => pref('cuaderno-avg', false));
  const setSort = (v: SortMode) => { setSortRaw(v); savePref('cuaderno-sort', v); };
  const setAvg = (v: boolean) => { setAvgRaw(v); savePref('cuaderno-avg', v); };
  // En el móvil, por defecto, tocar una celda abre la tarjeta de «poner notas rápido».
  const [quick, setQuickRaw] = useState<boolean>(() => pref('cuaderno-rapido', typeof window !== 'undefined' && window.innerWidth < 700));
  const setQuick = (v: boolean) => { setQuickRaw(v); savePref('cuaderno-rapido', v); };
  const students = useStudents(doc, notebook.groupId, sort, (s) => termValue(doc, termId, s.id));
  const { rows, leaves, maxDepth } = useMemo(() => layout(doc, termId, avg), [doc.nodes, termId, avg]);
  const [commentFor, setCommentFor] = useState<{ col: Node; s: Student } | null>(null);
  const [rubricFor, setRubricFor] = useState<{ col: Node; i: number } | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const colors = bandsOf(notebook);

  // Las filas de la cabecera quedan fijas al bajar: cada una justo debajo de la anterior, mida lo que mida
  // (en el móvil los títulos ocupan varias líneas y una altura fija las montaba unas sobre otras).
  useLayoutEffect(() => {
    const t = tableRef.current;
    if (!t) return;
    // Notas borrosas: las casillas no se pueden tocar, ni con el ratón ni con el tabulador.
    const off = isBlurred();
    t.querySelectorAll<HTMLElement>('tbody td').forEach((td) => td.toggleAttribute('inert', off));
    const place = () => t.querySelectorAll<HTMLTableRowElement>('thead tr').forEach((tr) =>
      tr.querySelectorAll<HTMLElement>(':scope > th').forEach((th) => { th.style.top = `${tr.offsetTop}px`; }));
    place();
    const ro = new ResizeObserver(place);
    ro.observe(t);
    return () => ro.disconnect();
  });

  const focusCell = (r: number, c: number) => {
    const el = tableRef.current?.querySelector<HTMLElement>(`[data-cell="${r}:${c}"]`);
    el?.focus();
  };

  const headRows: ReactNode[] = rows.map((cells, d) => (
    <tr key={d}>
      {d === 0 && <th rowSpan={maxDepth} className="sticky-col name-head">Alumno</th>}
      {cells.map(({ node, span, avg: isAvg, rowSpan }) => isAvg ? (
        <th key={node.id + '-avg'} rowSpan={rowSpan} className="h-avg" title={`Nota de «${node.name}»`}>
          <div className="h-name">Nota {node.name}</div>
        </th>
      ) : (
        <th key={node.id} colSpan={span} rowSpan={rowSpan} className={`h-${node.kind}`} onClick={() => onEditNode(node)}
          onContextMenu={node.kind !== 'column' && onAddInside ? (e) => { e.preventDefault(); onAddInside(node); } : undefined}
          title={node.kind === 'column' ? 'Pulsa para editar' : 'Pulsa para editar · mantén pulsado (o clic derecho) o usa ＋ para añadir dentro'}>
          {node.kind !== 'column' && onAddInside && (
            <button className="h-add" title={`Añadir columna o carpeta dentro de «${node.name}»`} aria-label={`Añadir dentro de «${node.name}»`}
              onClick={(e) => { e.stopPropagation(); onAddInside(node); }}>＋</button>
          )}
          <div className="h-name">{node.name}</div>
          <div className="h-weight">{subLabel(doc, node)}</div>
          {node.kind === 'column' && students.length > 0 && (
            <button className="h-quick" title="Poner notas alumno a alumno" aria-label={`Poner notas de «${node.name}» alumno a alumno`}
              onClick={(e) => { e.stopPropagation(); openQuickEntry(node.id, students[0].id); }}>⚡</button>
          )}
        </th>
      ))}
      {d === 0 && <>
        <th rowSpan={maxDepth} className={`final-head${onEditFinal ? ' clickable' : ''}`} onClick={onEditFinal}
          onContextMenu={onEditFinal ? (e) => { e.preventDefault(); onEditFinal(); } : undefined}
          title="Pulsa para elegir qué cuenta y con qué porcentaje">Nota final<br />{doc.terms[termId]?.name}{onEditFinal && <div><button className="small" onClick={(e) => { e.stopPropagation(); onEditFinal(); }}>⚙ Qué cuenta y %</button></div>}</th>
        <th rowSpan={maxDepth} className="final-head">Nota final<br />redondeada</th>
      </>}
    </tr>
  ));

  return (
    <>
    <GridOptions sort={sort} setSort={setSort} avg={avg} setAvg={setAvg} quick={quick} setQuick={setQuick} notebook={notebook} />
    {!students.length && <p className="hint">Este grupo no tiene alumnos todavía. Añádelos en «Alumnos».</p>}
    {!leaves.length && <p className="hint">Esta pestaña está vacía. Usa «+ Carpeta / columna».</p>}
    <div className="grid-wrap">
      <table className="grid" ref={tableRef}>
        <thead>{headRows}</thead>
        <tbody>
          {students.map((s, r) => {
            const fin = termValue(doc, termId, s.id);
            return (
              <tr key={s.id}>
                <NameCell s={s} notebook={notebook} />
                {leaves.map((lf, c) => 'empty' in lf
                  ? <td key={lf.empty.id} className="empty-slot" />
                  : 'avg' in lf
                    ? (() => { const av = shownValue(doc, lf.avg, s.id); const n = lf.avg; const on10 = av === null ? null : n.calc === 'sum' ? (n.max ? (av * 10) / n.max : null) : av; return <td key={lf.avg.id + '-avg'} className="avg" style={tint(colors, on10)}>{fmt(av)}</td>; })()
                    : <Cell key={lf.col.id} doc={doc} col={lf.col} s={s} r={r} c={c} quick={quick} colors={colors}
                        onComment={() => setCommentFor({ col: lf.col, s })}
                        onRubric={() => setRubricFor({ col: lf.col, i: r })}
                        onMove={(dr, dc) => focusCell(r + dr, c + dc)} />)}
                <td className={`final${fin !== null && fin < 5 ? ' fail' : ''}`} style={tint(colors, fin)}>{fmt(fin)}</td>
                <RoundedCell v={roundGrade(fin, notebook.rounding)} bands={bandsOf(notebook)} />
              </tr>
            );
          })}
        </tbody>
      </table>
      <QuickEntryHost doc={doc} students={students} notebook={notebook} />
      {rubricFor && <RubricEval doc={doc} col={rubricFor.col} students={students} start={rubricFor.i} onClose={() => setRubricFor(null)} />}
      {commentFor && (
        <PromptModal
          title={`Comentario · ${commentFor.col.name}`}
          label={fullName(commentFor.s)}
          multiline
          initial={doc.grades[gradeId(commentFor.col.id, commentFor.s.id)]?.comment ?? ''}
          okLabel="Guardar"
          onOk={(v) => setComment(commentFor.col.id, commentFor.s.id, v)}
          onClose={() => setCommentFor(null)}
          extra={<div className="chips">
            {['No hace el examen', 'No vino y no se pudo evaluar', 'Entrega tarde', 'Adaptado (DEA)'].map((t) => (
              <button key={t} className="chip" onClick={() => {
                setComment(commentFor.col.id, commentFor.s.id, t); setCommentFor(null);
              }}>{t}</button>
            ))}
          </div>}
        />
      )}
    </div>
    </>
  );
}

/** Pestaña «Final»: nota de cada trimestre y nota final del curso. */
export function FinalGrid({ doc, notebook, onEditFinal }: { doc: Doc; notebook: Notebook; onEditFinal?: (termId: string) => void }) {
  const [sort, setSortRaw] = useState<SortMode>(() => pref('cuaderno-sort', 'list'));
  const setSort = (v: SortMode) => { setSortRaw(v); savePref('cuaderno-sort', v); };
  const terms = live(doc.terms).filter((t) => t.notebookId === notebook.id).sort((a, b) => a.order - b.order);
  const students = useStudents(doc, notebook.groupId, sort, (s) => courseValue(doc, notebook.id, s.id));
  const tw = terms.reduce((s, t) => s + ((t.weight ?? 1) > 0 ? t.weight ?? 1 : 0), 0);
  return (
    <>
      <GridOptions sort={sort} setSort={setSort} />
      <div className="grid-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th className="sticky-col name-head">Alumno</th>
              {terms.map((t) => (
                <th key={t.id} className="h-column">
                  <div className="h-name">{t.name}</div>
                  <div className="h-weight">
                    peso <input className="w-in" inputMode="decimal" defaultValue={t.weight ?? 1} aria-label={`Peso de ${t.name}`}
                      onBlur={(e) => {
                        const n = parseFloat(e.target.value.replace(',', '.'));
                        if (Number.isFinite(n) && n >= 0 && n !== (t.weight ?? 1)) updateTerm(t.id, { weight: n });
                      }} />
                    {' '}({tw ? Math.round((((t.weight ?? 1) > 0 ? t.weight ?? 1 : 0) / tw) * 100) : 0} %)
                  </div>
                  {onEditFinal && <button className="small" title={`Qué carpetas cuentan para la nota de ${t.name} y con qué %`} onClick={() => onEditFinal(t.id)}>⚙ Qué cuenta</button>}
                </th>
              ))}
              <th className="final-head">Nota final<br />del curso</th>
              <th className="final-head">Final<br />redondeada</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s) => {
              const fin = courseValue(doc, notebook.id, s.id);
              return (
                <tr key={s.id}>
                  <NameCell s={s} notebook={notebook} />
                  {terms.map((t) => {
                    const v = termValue(doc, t.id, s.id);
                    return <td key={t.id} className={`avg${v !== null && v < 5 ? ' fail' : ''}`} style={tint(bandsOf(notebook), v)}>{fmt(v)}</td>;
                  })}
                  <td className={`final${fin !== null && fin < 5 ? ' fail' : ''}`} style={tint(bandsOf(notebook), fin)}>{fmt(fin)}</td>
                  <RoundedCell v={roundGrade(fin, notebook.rounding)} bands={bandsOf(notebook)} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="hint">La nota final del curso es la media ponderada de los trimestres que tienen nota. Cambia los pesos arriba (p. ej. 1, 1, 2).</p>
    </>
  );
}

const typeLabel = (n: Node) => ({ icon: 'iconos', color: 'colores', text: 'texto', number: '', rubric: 'rúbrica' })[n.type ?? 'number'];

function Cell({ doc, col, s, r, c, quick, colors, onComment, onRubric, onMove }: {
  doc: Doc; col: Node; s: Student; r: number; c: number; quick?: boolean; colors?: ColorBand[] | null;
  onComment: () => void; onRubric: () => void; onMove: (dr: number, dc: number) => void;
}) {
  const g = doc.grades[gradeId(col.id, s.id)];
  const live_ = g && !g._del ? g : undefined;
  const type = col.type ?? 'number';
  const pressTimer = useRef<ReturnType<typeof setTimeout>>();
  const longPressed = useRef(false);

  // Pulsación larga en táctil = comentario (equivale al clic derecho de Additio).
  const touch = {
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); onComment(); },
    onTouchStart: () => {
      longPressed.current = false;
      pressTimer.current = setTimeout(() => { longPressed.current = true; onComment(); }, 550);
    },
    onTouchEnd: () => clearTimeout(pressTimer.current),
    onTouchMove: () => clearTimeout(pressTimer.current),
  };
  const mark = live_?.comment ? <span className="comment-mark" title={live_.comment} /> : null;
  const cls = `cell${live_?.comment ? ' has-comment' : ''}`;

  const nav = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); onMove(1, 0); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); onMove(-1, 0); }
    else if (e.key === 'ArrowRight') onMove(0, 1);
    else if (e.key === 'ArrowLeft') onMove(0, -1);
  };

  if (type === 'rubric') {
    const v = live_ && typeof live_.value === 'number' ? live_.value : null;
    return (
      <td className={`${cls}${v !== null && v < 5 ? ' low' : ''}`} style={tint(colors, v)} {...touch} title={live_?.comment ?? 'Pulsa para evaluar con la rúbrica'}>
        <button className="cell-btn rubric-cell" data-cell={`${r}:${c}`}
          onClick={() => { if (!longPressed.current) onRubric(); }}
          onKeyDown={(e) => { if (e.key === 'Delete' || e.key === 'Backspace') setGrade(col.id, s.id, null); else nav(e); }}>
          {v === null ? <span className="rub-empty">▦</span> : fmt(roundTo(v, col.round))}
        </button>
        {mark}
      </td>
    );
  }

  // Modo rápido: la celda es un botón que abre la tarjeta de ese alumno.
  if (quick) {
    const v = type === 'number' ? numericValue(col, live_) : null;
    const opt = (type === 'icon' || type === 'color') ? col.options?.find((o) => o.key === live_?.value) : undefined;
    const shownQ = live_?.value == null ? '' : typeof live_.value === 'number' ? fmt(live_.value) : String(live_.value);
    return (
      <td className={`${cls}${v !== null && v < 5 && type === 'number' ? ' low' : ''}`} style={tint(colors, v)} {...touch} title={live_?.comment}>
        <button className={`cell-btn quick${type === 'text' ? ' txt' : ''}`} data-cell={`${r}:${c}`}
          onClick={() => { if (!longPressed.current) openQuickEntry(col.id, s.id); }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openQuickEntry(col.id, s.id); } else nav(e); }}>
          {opt ? (type === 'color' ? <span className="swatch" style={{ background: opt.key }} /> : opt.key) : shownQ}
        </button>
        {mark}
      </td>
    );
  }

  if (type === 'icon' || type === 'color') {
    const opts = col.options ?? [];
    const idx = opts.findIndex((o) => o.key === live_?.value);
    // Cada toque pasa a la siguiente opción: vacío → opción 1 → … → vacío.
    const cycle = (dir: 1 | -1) => {
      const seq = [null, ...opts.map((o) => o.key)];
      const next = (idx + 1 + dir + seq.length) % seq.length;
      setGrade(col.id, s.id, seq[next]);
    };
    const opt = idx >= 0 ? opts[idx] : undefined;
    return (
      <td className={cls} {...touch} title={live_?.comment ?? opt?.label}>
        <button
          className="cell-btn"
          data-cell={`${r}:${c}`}
          onClick={() => { if (!longPressed.current) cycle(1); }}
          onKeyDown={(e) => {
            if (e.key === 'Delete' || e.key === 'Backspace') setGrade(col.id, s.id, null);
            else if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); onMove(1, 0); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); onMove(-1, 0); }
            else if (e.key === 'ArrowRight') onMove(0, 1);
            else if (e.key === 'ArrowLeft') onMove(0, -1);
          }}
        >
          {opt && (type === 'color'
            ? <span className="swatch" style={{ background: opt.key }} />
            : opt.key)}
        </button>
        {mark}
      </td>
    );
  }

  const shown = live_?.value == null ? '' : typeof live_.value === 'number' ? fmt(live_.value) : String(live_.value);
  const commit = (raw: string) => {
    const t = raw.trim();
    if (t === shown) return;
    if (type === 'text') return setGrade(col.id, s.id, t || null);
    const res = parseGradeInput(t, colMax(col));
    if ('error' in res) { notify(`${res.error} (columna «${col.name}»)`); return; }
    setGrade(col.id, s.id, res.value);
  };
  const value = numericValue(col, live_);
  // Columnas sobre otra escala (p. ej. 8 preguntas): se ve también la nota sobre 10.
  const conv = type === 'number' && (colMax(col) !== 10 || col.round) && value !== null && live_?.value !== NP ? roundTo(value, col.round) : null;
  return (
    <td className={`${cls}${value !== null && value < 5 ? ' low' : ''}`} style={type === 'number' ? tint(colors, conv ?? value) : undefined} {...touch} title={live_?.comment}>
      <input
        key={shown /* se reinicia si cambia desde fuera (deshacer, sincronizar) */}
        data-cell={`${r}:${c}`}
        className={type === 'text' ? 'txt' : 'num'}
        defaultValue={shown}
        inputMode={type === 'number' ? 'decimal' : 'text'}
        title={conv !== null ? `${shown} de ${fmt(colMax(col))} = ${fmt(conv)} sobre 10` : undefined}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || (e.key === 'ArrowDown' && type === 'number')) {
            e.preventDefault(); commit(e.currentTarget.value); onMove(1, 0);
          } else if (e.key === 'ArrowUp' && type === 'number') {
            e.preventDefault(); commit(e.currentTarget.value); onMove(-1, 0);
          } else if (e.key === 'Tab') {
            commit(e.currentTarget.value);
          } else if (e.key === 'Escape') {
            e.currentTarget.value = shown; e.currentTarget.blur();
          }
        }}
      />
      {conv !== null && (colMax(col) !== 10 || conv !== value) && <span className="conv">{fmt(Math.round(conv * 100) / 100)}</span>}
      {mark}
    </td>
  );
}

/** Nota redondeada con el color fijo de su calificación (rojo, naranja, amarillo, azul, verde). */
function RoundedCell({ v, bands }: { v: number | null; bands: ColorBand[] | null }) {
  const c = bandFor(bands, v);
  return <td className="final rounded" style={c?.bg ? { background: c.bg } : undefined} title={c?.label}>{fmt(v)}</td>;
}
