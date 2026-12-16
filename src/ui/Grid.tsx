import { useMemo, useRef, useState, type ReactNode } from 'react';
import { setComment, setGrade } from '../model/actions';
import { childrenOf, fmt, gradeId, live, numericValue, roundGrade, termValue, weightPercent } from '../model/grading';
import type { Doc, Node, Notebook, Student } from '../model/types';
import { PromptModal } from './Modal';
import { notify } from './dialogs';

type Leaf = { col: Node } | { empty: Node };
interface HeadCell { node: Node; span: number; depth: number; leaf: boolean }

function leafCount(doc: Doc, n: Node): number {
  if (n.kind === 'column') return 1;
  const ch = childrenOf(doc, n.termId, n.id);
  return Math.max(1, ch.reduce((s, c) => s + leafCount(doc, c), 0));
}
function depthOf(doc: Doc, n: Node): number {
  if (n.kind === 'column') return 1;
  const ch = childrenOf(doc, n.termId, n.id);
  return 1 + (ch.length ? Math.max(...ch.map((c) => depthOf(doc, c))) : 0);
}

/** Calcula filas de cabecera (carpetas › categorías › columnas) y la lista de hojas. */
function layout(doc: Doc, termId: string) {
  const top = childrenOf(doc, termId, null);
  const maxDepth = Math.max(1, ...top.map((n) => depthOf(doc, n)));
  const rows: HeadCell[][] = Array.from({ length: maxDepth }, () => []);
  const leaves: Leaf[] = [];
  const walk = (n: Node, d: number) => {
    const ch = n.kind === 'column' ? [] : childrenOf(doc, termId, n.id);
    const leaf = n.kind === 'column' || ch.length === 0;
    rows[d].push({ node: n, span: leafCount(doc, n), depth: d, leaf });
    if (n.kind === 'column') leaves.push({ col: n });
    else if (!ch.length) leaves.push({ empty: n });
    else ch.forEach((c) => walk(c, d + 1));
  };
  top.forEach((n) => walk(n, 0));
  return { rows, leaves, maxDepth };
}

export const fullName = (s: Student) => `${s.lastName}, ${s.firstName}`;

export function Grid({ doc, notebook, termId, onEditNode }: {
  doc: Doc; notebook: Notebook; termId: string; onEditNode: (n: Node) => void;
}) {
  const students = useMemo(
    () => live(doc.students).filter((s) => s.groupId === notebook.groupId).sort((a, b) => a.order - b.order),
    [doc.students, notebook.groupId],
  );
  const { rows, leaves, maxDepth } = useMemo(() => layout(doc, termId), [doc.nodes, termId]);
  const [commentFor, setCommentFor] = useState<{ col: Node; s: Student } | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const focusCell = (r: number, c: number) => {
    const el = tableRef.current?.querySelector<HTMLElement>(`[data-cell="${r}:${c}"]`);
    el?.focus();
  };

  const headRows: ReactNode[] = rows.map((cells, d) => (
    <tr key={d}>
      {d === 0 && <th rowSpan={maxDepth} className="sticky-col name-head">Alumno</th>}
      {cells.map(({ node, span, leaf }) => (
        <th
          key={node.id}
          colSpan={span}
          rowSpan={leaf ? maxDepth - d : 1}
          className={`h-${node.kind}`}
          onClick={() => onEditNode(node)}
          title="Pulsa para editar"
        >
          <div className="h-name">{node.name}</div>
          <div className="h-weight">{Math.round(weightPercent(doc, node))} %
            {node.kind === 'column' && node.type !== 'number' ? ` · ${typeLabel(node)}` : ''}
            {node.kind === 'column' && node.type === 'number' && node.max && node.max !== 10 ? ` · /${node.max}` : ''}
          </div>
        </th>
      ))}
      {d === 0 && <>
        <th rowSpan={maxDepth} className="final-head">Nota final<br />(decimal)</th>
        <th rowSpan={maxDepth} className="final-head">Nota final<br />redondeada</th>
      </>}
    </tr>
  ));

  return (
    <>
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
                <th className="sticky-col name-cell">
                  {s.photo && <img src={s.photo} alt="" className="avatar" />}
                  <span>{fullName(s)}</span>
                  {s.dea && <span className="tag" title="DEA">DEA</span>}
                  {s.compensatoria?.includes(notebook.id) && <span className="tag comp" title="Compensatoria">C</span>}
                </th>
                {leaves.map((lf, c) => 'empty' in lf
                  ? <td key={lf.empty.id} className="empty-slot" />
                  : <Cell key={lf.col.id} doc={doc} col={lf.col} s={s} r={r} c={c}
                      onComment={() => setCommentFor({ col: lf.col, s })}
                      onMove={(dr, dc) => focusCell(r + dr, c + dc)} />)}
                <td className="final">{fmt(fin)}</td>
                <td className="final rounded">{fmt(roundGrade(fin, notebook.rounding))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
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

const typeLabel = (n: Node) => ({ icon: 'iconos', color: 'colores', text: 'texto', number: '' })[n.type ?? 'number'];

function Cell({ doc, col, s, r, c, onComment, onMove }: {
  doc: Doc; col: Node; s: Student; r: number; c: number;
  onComment: () => void; onMove: (dr: number, dc: number) => void;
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
    if (!t) return setGrade(col.id, s.id, null);
    const n = parseFloat(t.replace(',', '.'));
    const max = col.max && col.max > 0 ? col.max : 10;
    if (!Number.isFinite(n) || n < 0 || n > max) { notify(`«${t}» no es una nota válida en «${col.name}». Tiene que ser un número de 0 a ${fmt(max)}.`); return; }
    setGrade(col.id, s.id, n);
  };
  const value = numericValue(col, live_);
  return (
    <td className={`${cls}${value !== null && value < 5 ? ' low' : ''}`} {...touch} title={live_?.comment}>
      <input
        key={shown /* se reinicia si cambia desde fuera (deshacer, sincronizar) */}
        data-cell={`${r}:${c}`}
        className={type === 'text' ? 'txt' : 'num'}
        defaultValue={shown}
        inputMode={type === 'number' ? 'decimal' : 'text'}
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
      {mark}
    </td>
  );
}
