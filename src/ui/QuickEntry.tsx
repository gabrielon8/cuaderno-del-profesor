// Poner notas alumno a alumno: una tarjeta grande con el nombre, la nota y
// «Intro = guardar y siguiente». Pensado para el móvil (como la ventanita de Additio).
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { setComment, setGrade } from '../model/actions';
import { colMax, fmt, gradeId, NP, numericValue, parseGradeInput } from '../model/grading';
import type { Doc, Grade, Node, Notebook, Student } from '../model/types';
import { Modal } from './Modal';
import { RubricEval } from './Rubrics';

// ---------- Abrir desde cualquier sitio ----------

let current: { colId: string; studentId?: string } | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());
export function openQuickEntry(colId: string, studentId?: string) { current = { colId, studentId }; emit(); }
const close = () => { current = null; emit(); };

/** Va dentro de la tabla, que es la que sabe en qué orden están los alumnos. */
export function QuickEntryHost({ doc, students, notebook }: { doc: Doc; students: Student[]; notebook: Notebook }) {
  const cur = useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => current);
  useEffect(() => () => { current = null; }, []);
  if (!cur) return null;
  const col = doc.nodes[cur.colId];
  if (!col || col._del || col.kind !== 'column' || !students.length) return null;
  const start = Math.max(0, students.findIndex((s) => s.id === cur.studentId));
  if (col.type === 'rubric') return <RubricEval doc={doc} col={col} students={students} start={start} onClose={close} />;
  return <QuickEntry key={col.id} doc={doc} col={col} students={students} start={start} notebook={notebook} onClose={close} />;
}

// ---------- Utilidades ----------

const alive = (g: Grade | undefined) => (g && !g._del ? g : undefined);
const hasValue = (g: Grade | undefined) => { const x = alive(g); return !!x && x.value !== null && x.value !== ''; };
const shownValue = (g: Grade | undefined) => {
  const x = alive(g);
  return x?.value == null ? '' : typeof x.value === 'number' ? fmt(x.value) : String(x.value);
};

/** Ruta de la columna: «Tema 1 › Exámenes». */
function pathOf(doc: Doc, col: Node): string {
  const parts: string[] = [];
  for (let p = col.parentId ? doc.nodes[col.parentId] : undefined; p; p = p.parentId ? doc.nodes[p.parentId] : undefined) parts.unshift(p.name);
  return parts.join(' › ');
}

const pref = (k: string, d: boolean) => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch { return d; } };
const savePref = (k: string, v: boolean) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* nada */ } };

const QUICK_COMMENTS = ['No hace el examen', 'No vino y no se pudo evaluar', 'Examen sin acabar', 'Entrega tarde', 'Adaptado (DEA)'];

// ---------- Tarjeta ----------

export function QuickEntry({ doc, col, students, start, notebook, onClose }: {
  doc: Doc; col: Node; students: Student[]; start: number; notebook: Notebook; onClose: () => void;
}) {
  const type = col.type ?? 'number';
  const max = colMax(col);
  const [i, setI] = useState(start);
  const [onlyEmpty, setOnlyEmptyRaw] = useState(() => pref('cuaderno-rapido-vacias', false));
  const setOnlyEmpty = (v: boolean) => {
    setOnlyEmptyRaw(v); savePref('cuaderno-rapido-vacias', v);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const [done, setDone] = useState(false);
  const [last, setLast] = useState<{ name: string; value: string } | null>(null);
  const [error, setError] = useState('');
  const [commentOpen, setCommentOpen] = useState(false);
  const s = students[i];
  const g = doc.grades[gradeId(col.id, s.id)];
  const [text, setText] = useState(shownValue(g));
  const [comment, setCommentText] = useState(alive(g)?.comment ?? '');
  const inputRef = useRef<HTMLInputElement>(null);

  // Al cambiar de alumno (o si la nota cambia desde fuera), se carga lo que tiene.
  useEffect(() => {
    setText(shownValue(g)); setCommentText(alive(g)?.comment ?? ''); setError('');
    setCommentOpen(!!alive(g)?.comment);
    requestAnimationFrame(() => { inputRef.current?.focus(); inputRef.current?.select(); });
  }, [i, g?._ts]);

  const filled = students.filter((x) => hasValue(doc.grades[gradeId(col.id, x.id)])).length;
  const nameOf = (x: Student) => `${x.firstName} ${x.lastName}`;

  const go = (dir: 1 | -1, skipFilled = onlyEmpty) => {
    for (let k = i + dir; k >= 0 && k < students.length; k += dir) {
      if (!skipFilled || dir < 0 || !hasValue(doc.grades[gradeId(col.id, students[k].id)])) { setI(k); return; }
    }
    if (dir > 0) setDone(true);
  };

  /** Guarda lo escrito (si cambió) y pasa al siguiente. Vacío = no tocar la nota. */
  const saveAndNext = (raw = text) => {
    const t = raw.trim();
    let value: number | string | null | undefined;
    if (type === 'text') value = t === shownValue(g) ? undefined : t || null;
    else if (!t || t === shownValue(g)) value = undefined;
    else {
      const res = parseGradeInput(t, max);
      if ('error' in res) { setError(res.error); return; }
      value = res.value;
    }
    const c = comment.trim();
    const commentChanged = c !== (alive(g)?.comment ?? '');
    if (value !== undefined) setGrade(col.id, s.id, value, commentChanged ? c : undefined);
    else if (commentChanged) setComment(col.id, s.id, c);
    if (value !== undefined) setLast({ name: nameOf(s), value: value === null ? 'borrada' : typeof value === 'number' ? fmt(value) : String(value) });
    go(1);
  };

  const pick = (key: string | null) => {
    setGrade(col.id, s.id, key, comment.trim() !== (alive(g)?.comment ?? '') ? comment.trim() : undefined);
    const opt = col.options?.find((o) => o.key === key);
    setLast({ name: nameOf(s), value: key === null ? 'borrada' : opt?.label ? `${key} ${opt.label}` : key });
    go(1);
  };

  // Vista previa: nota sobre 10 de lo que se está escribiendo.
  let preview = '';
  if (type === 'number' && text.trim() && text.trim() !== shownValue(g)) {
    const res = parseGradeInput(text, max);
    if (!('error' in res) && typeof res.value === 'number' && (max !== 10 || /[/%]/.test(text))) preview = `= ${fmt((res.value / max) * 10)} sobre 10`;
  }
  const current10 = type === 'number' ? numericValue(col, alive(g)) : null;

  if (done) {
    const missing = students.length - filled;
    return (
      <Modal title={`⚡ ${col.name}`} onClose={onClose} actions={<button className="primary" onClick={onClose}>Cerrar</button>}>
        <div className="qe-done">
          <p className="qe-big">✓ Has llegado al final</p>
          <p>{filled} de {students.length} alumnos tienen nota en «{col.name}».</p>
          {last && <p className="hint">Última: {last.name} → {last.value}</p>}
          <div className="row wrap">
            {missing > 0 && <button className="primary" onClick={() => {
              const k = students.findIndex((x) => !hasValue(doc.grades[gradeId(col.id, x.id)]));
              setOnlyEmpty(true); setDone(false); setI(k < 0 ? 0 : k);
            }}>Poner las {missing} que faltan</button>}
            <button onClick={() => { setDone(false); setI(0); }}>Volver al primero</button>
          </div>
        </div>
      </Modal>
    );
  }

  const options = col.options ?? [];
  const intButtons = type === 'number' && max <= 12 && Number.isInteger(max) ? Array.from({ length: max + 1 }, (_, k) => k) : [];

  return (
    <Modal title={`⚡ ${col.name}`} onClose={onClose} actions={<>
      <label className="check qe-only"><input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} /> Saltar los que ya tienen nota</label>
      <span className="spacer" />
      <button onClick={onClose}>Cerrar</button>
    </>}>
      <div className="qe-head">
        <small>{[pathOf(doc, col), type === 'number' && max !== 10 ? `sobre ${fmt(max)}` : ''].filter(Boolean).join(' · ')}</small>
        <small>Alumno {i + 1} de {students.length} · {filled} con nota</small>
      </div>
      <div className="qe-bar"><span style={{ width: `${(filled / students.length) * 100}%` }} /></div>

      <div className="qe-card">
        {s.photo ? <img src={s.photo} alt="" className="avatar big" /> : <span className="qe-initials">{(s.firstName[0] ?? '') + (s.lastName[0] ?? '')}</span>}
        <div className="qe-who">
          <div className="qe-name">{s.firstName} <b>{s.lastName}</b></div>
          <div className="qe-tags">
            {s.dea && <span className="tag dea">DEA</span>}
            {s.compensatoria?.includes(notebook.id) && <span className="tag comp">Compensatoria</span>}
            {hasValue(g) ? <span className="hint">Ahora: <b>{shownValue(g)}</b>{current10 !== null && max !== 10 ? ` (${fmt(current10)} sobre 10)` : ''}</span> : <span className="hint">Sin nota</span>}
          </div>
        </div>
      </div>

      {(type === 'number' || type === 'text') && <>
        <div className="qe-input-row">
          <input ref={inputRef} className={`qe-input${type === 'text' ? ' txt' : ''}`} value={text} aria-label={`Nota de ${nameOf(s)}`}
            inputMode={type === 'number' ? 'decimal' : 'text'} enterKeyHint="next" autoComplete="off"
            placeholder={type === 'number' ? `0–${fmt(max)}, 4/8, NP` : 'Texto'}
            onChange={(e) => { setText(e.target.value); setError(''); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); go(-1); }
              else if (e.key === 'Enter') { e.preventDefault(); saveAndNext(); }
            }} />
          <button className="primary qe-next" onClick={() => saveAndNext()}>Siguiente ⏎</button>
        </div>
        {preview && <div className="hint">{preview}</div>}
        {error && <div className="err">{error}</div>}
        {type === 'number' && <div className="qe-keys">
          {intButtons.map((k) => <button key={k} onClick={() => saveAndNext(String(k))}>{k}</button>)}
          <button className="np" title="No presentado (cuenta 0)" onClick={() => saveAndNext(NP)}>NP</button>
        </div>}
      </>}

      {(type === 'icon' || type === 'color') && <div className="qe-opts">
        {options.map((o) => {
          const on = alive(g)?.value === o.key;
          return (
            <button key={o.key} className={on ? 'on' : ''} onClick={() => pick(o.key)}>
              {type === 'color' ? <span className="swatch big" style={{ background: o.key }} /> : <span className="qe-ico">{o.key}</span>}
              <small>{o.label ?? ''}{o.value !== null ? ` · ${fmt(o.value)}` : ''}</small>
            </button>
          );
        })}
      </div>}

      <div className="row wrap qe-nav">
        <button onClick={() => go(-1, false)} disabled={i === 0}>◀ Anterior</button>
        <button onClick={() => go(1)}>Saltar ▶</button>
        <span className="spacer" />
        {hasValue(g) && <button className="danger" onClick={() => { setGrade(col.id, s.id, null); setText(''); }}>Borrar nota</button>}
        <button onClick={() => setCommentOpen(!commentOpen)}>💬 Comentario{alive(g)?.comment ? ' •' : ''}</button>
      </div>
      {commentOpen && <div className="qe-comment">
        <input value={comment} placeholder="Comentario de la celda" onChange={(e) => setCommentText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); type === 'icon' || type === 'color' ? (setComment(col.id, s.id, comment), go(1)) : saveAndNext(); } }} />
        <div className="chips">
          {QUICK_COMMENTS.map((t) => <button key={t} className="chip" onClick={() => setCommentText(t)}>{t}</button>)}
        </div>
        <small>Se guarda al pasar al siguiente. Un comentario solo (sin nota) no cuenta para la media.</small>
      </div>}

      {last && <p className="hint qe-last">✓ {last.name} → {last.value}</p>}
      <p className="hint">Intro: guardar y siguiente · Mayús+Intro: anterior · Con la casilla vacía, Intro pasa sin tocar la nota. Todo se puede deshacer con ↶.</p>
    </Modal>
  );
}
