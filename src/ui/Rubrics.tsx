import { useState } from 'react';
import { duplicateRubric, newRubricTemplate, removeRubric, saveRubric, setRubricGrade } from '../model/actions';
import { fmt, gradeId, live, rubricScore } from '../model/grading';
import { uid } from '../model/store';
import type { Doc, Node, Rubric, Student } from '../model/types';
import { ask } from './dialogs';
import { Modal } from './Modal';

type Draft = Omit<Rubric, '_ts' | '_dev' | '_del'>;

/** Biblioteca de rúbricas: se guardan aparte y se reutilizan en cualquier columna. */
export function RubricLibrary({ doc }: { doc: Doc }) {
  const rubrics = live(doc.rubrics).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const [editing, setEditing] = useState<Draft | null>(null);
  const [q, setQ] = useState('');
  const uses = (id: string) => live(doc.nodes).filter((n) => n.rubricId === id).length;
  const shown = rubrics.filter((r) => `${r.name} ${r.subject ?? ''}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="panel">
      <h2>Rúbricas</h2>
      <p className="hint">Las rúbricas se guardan aquí y se pueden usar en tantas columnas como quieras, en cualquier cuaderno.
        Para usarlas, crea una columna de tipo «Rúbrica» y elígela.</p>
      <div className="toolbar">
        <button className="primary" onClick={() => setEditing(newRubricTemplate())}>+ Nueva rúbrica</button>
        <input placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {shown.map((r) => (
        <div key={r.id} className="card">
          <h3>{r.name} {r.subject && <small>· {r.subject}</small>}</h3>
          <p className="hint">{r.criteria.length} criterios · {r.levels.map((l) => l.label).join(' / ')} · usada en {uses(r.id)} columna(s)</p>
          {r.description && <p>{r.description}</p>}
          <div className="row wrap">
            <button onClick={() => { const { _ts, _dev, _del, ...d } = r; setEditing(structuredClone(d)); }}>Editar</button>
            <button onClick={() => duplicateRubric(r.id)}>Duplicar</button>
            <button className="danger" onClick={() => ask(
              uses(r.id)
                ? `«${r.name}» se usa en ${uses(r.id)} columna(s). Las notas ya puestas se conservan, pero no podrás volver a evaluar con ella. ¿Borrarla?`
                : `¿Borrar la rúbrica «${r.name}»?`,
            ).then((ok) => ok && removeRubric(r.id))}>Borrar</button>
          </div>
        </div>
      ))}
      {!rubrics.length && <p>Aún no hay rúbricas. Crea la primera con «+ Nueva rúbrica».</p>}
      {editing && <RubricEditor draft={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export function RubricEditor({ draft, onClose, onSaved }: { draft: Draft; onClose: () => void; onSaved?: (id: string) => void }) {
  const [r, setR] = useState<Draft>(draft);
  const set = (p: Partial<Draft>) => setR((x) => ({ ...x, ...p }));
  const setLevel = (i: number, p: Partial<Draft['levels'][number]>) => set({ levels: r.levels.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const setCrit = (i: number, p: Partial<Draft['criteria'][number]>) => set({ criteria: r.criteria.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const num = (v: string, d: number) => { const n = parseFloat(v.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : d; };
  const totalW = r.criteria.reduce((s, c) => s + (c.weight > 0 ? c.weight : 0), 0);

  return (
    <Modal wide title={draft.name ? `Rúbrica: ${draft.name}` : 'Rúbrica'} onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => { saveRubric({ ...r, name: r.name.trim() || 'Rúbrica' }); onSaved?.(r.id); onClose(); }}>Guardar</button>
    </>}>
      <div className="row wrap">
        <label className="field grow"><span>Nombre</span><input value={r.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="field"><span>Asignatura</span><input value={r.subject ?? ''} onChange={(e) => set({ subject: e.target.value || undefined })} /></label>
      </div>
      <label className="field"><span>Descripción</span><input value={r.description ?? ''} onChange={(e) => set({ description: e.target.value || undefined })} /></label>

      <div className="scroll">
        <table className="rubric-edit">
          <thead>
            <tr>
              <th>Criterio</th>
              <th>Peso</th>
              {r.levels.map((l, i) => (
                <th key={l.id}>
                  <input value={l.label} onChange={(e) => setLevel(i, { label: e.target.value })} aria-label="Nivel" />
                  <div className="row">
                    <input className="num-in" inputMode="decimal" defaultValue={l.score} onBlur={(e) => setLevel(i, { score: num(e.target.value, l.score) })} aria-label="Puntos" />
                    <span className="hint">pt</span>
                    {r.levels.length > 2 && <button title="Quitar nivel" onClick={() => set({ levels: r.levels.filter((_, j) => j !== i) })}>✕</button>}
                  </div>
                </th>
              ))}
              <th><button onClick={() => set({ levels: [...r.levels, { id: uid('l_'), label: 'Nivel', score: Math.max(0, ...r.levels.map((l) => l.score)) + 1 }] })}>+ Nivel</button></th>
            </tr>
          </thead>
          <tbody>
            {r.criteria.map((c, i) => (
              <tr key={c.id}>
                <td><textarea rows={2} value={c.name} onChange={(e) => setCrit(i, { name: e.target.value })} aria-label="Criterio" /></td>
                <td>
                  <input className="num-in" inputMode="decimal" defaultValue={c.weight} onBlur={(e) => setCrit(i, { weight: num(e.target.value, c.weight) })} aria-label="Peso" />
                  <div className="hint">{totalW ? Math.round((c.weight / totalW) * 100) : 0} %</div>
                </td>
                {r.levels.map((l) => (
                  <td key={l.id}>
                    <textarea rows={3} placeholder="Descriptor…" value={c.descriptors[l.id] ?? ''}
                      onChange={(e) => setCrit(i, { descriptors: { ...c.descriptors, [l.id]: e.target.value } })} />
                  </td>
                ))}
                <td>{r.criteria.length > 1 && <button title="Quitar criterio" onClick={() => set({ criteria: r.criteria.filter((_, j) => j !== i) })}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button onClick={() => set({ criteria: [...r.criteria, { id: uid('c_'), name: `Criterio ${r.criteria.length + 1}`, weight: 1, descriptors: {} }] })}>+ Criterio</button>
      <p className="hint">La nota sale sobre 10: en cada criterio, los puntos del nivel elegido entre los del nivel más alto, y luego la media ponderada por el peso de cada criterio.</p>
    </Modal>
  );
}

/** Evaluar a un alumno con la rúbrica de una columna. */
export function RubricEval({ doc, col, students, start, onClose }: {
  doc: Doc; col: Node; students: Student[]; start: number; onClose: () => void;
}) {
  const r = col.rubricId ? doc.rubrics[col.rubricId] : undefined;
  const [i, setI] = useState(start);
  const s = students[i];
  const g = doc.grades[gradeId(col.id, s.id)];
  const [sel, setSel] = useState<Record<string, string>>(g && !g._del ? g.rubric ?? {} : {});
  if (!r || r._del) {
    return <Modal title={col.name} onClose={onClose}><p>Esta columna no tiene una rúbrica válida. Edita la columna y elige una.</p></Modal>;
  }
  const save = () => setRubricGrade(col.id, s.id, sel);
  const go = (d: number) => {
    save();
    const j = i + d;
    if (j < 0 || j >= students.length) return onClose();
    const gg = doc.grades[gradeId(col.id, students[j].id)];
    setSel(gg && !gg._del ? gg.rubric ?? {} : {});
    setI(j);
  };
  const score = rubricScore(r, sel);
  return (
    <Modal wide title={`${col.name} · ${s.firstName} ${s.lastName}`} onClose={onClose} actions={<>
      <span className="score">Nota: <b>{score === null ? '—' : fmt(score)}</b></span>
      <span className="spacer" />
      <button onClick={() => setSel({})}>Vaciar</button>
      <button onClick={() => go(-1)} disabled={i === 0}>← Anterior</button>
      <button className="primary" onClick={() => go(1)}>{i < students.length - 1 ? 'Guardar y siguiente →' : 'Guardar y cerrar'}</button>
    </>}>
      <div className="scroll">
        <table className="rubric-eval">
          <thead><tr><th>Criterio</th>{r.levels.map((l) => <th key={l.id}>{l.label}<div className="hint">{fmt(l.score)} pt</div></th>)}</tr></thead>
          <tbody>
            {r.criteria.map((c) => (
              <tr key={c.id}>
                <th>{c.name}</th>
                {r.levels.map((l) => (
                  <td key={l.id}>
                    <button className={sel[c.id] === l.id ? 'lvl on' : 'lvl'}
                      onClick={() => setSel((x) => ({ ...x, [c.id]: x[c.id] === l.id ? '' : l.id }))}>
                      {c.descriptors[l.id] || l.label}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
