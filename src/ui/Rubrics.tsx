import { useRef, useState } from 'react';
import { parseRubricFile, rubricTemplateXlsx } from '../model/rubricImport';
import { downloadBlob } from '../model/export';
import { duplicateRubric, newRubricTemplate, removeRubric, saveRubric, setRubricGrade } from '../model/actions';
import { fmt, gradeId, live, rubricScore } from '../model/grading';
import { getDoc, uid } from '../model/store';
import { buildRubricPrompt, claudeLink, parseRubricReply } from '../model/rubricAI';
import type { Doc, Node, Rubric, Student } from '../model/types';
import { ask, notify } from './dialogs';
import { Modal } from './Modal';

type Draft = Omit<Rubric, '_ts' | '_dev' | '_del'>;

/** Biblioteca de rúbricas: se guardan aparte y se reutilizan en cualquier columna. */
export function RubricLibrary({ doc }: { doc: Doc }) {
  const rubrics = live(doc.rubrics).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const [editing, setEditing] = useState<Draft | null>(null);
  const [ai, setAi] = useState(false);
  const [imported, setImported] = useState<{ rubrics: Draft[]; warnings: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const uses = (id: string) => live(doc.nodes).filter((n) => n.rubricId === id).length;
  const shown = rubrics.filter((r) => `${r.name} ${r.subject ?? ''}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="panel">
      <h2>Rúbricas</h2>
      <p className="hint">Las rúbricas se guardan aquí y se pueden usar en tantas columnas como quieras, en cualquier cuaderno.
        Para usarlas, crea una columna de tipo «Rúbrica» y elígela.</p>
      <div className="toolbar">
        <button className="ask" onClick={() => setAi(true)}>✦ Crear con Claude</button>
        <button className="primary" onClick={() => setEditing(newRubricTemplate())}>+ Nueva rúbrica</button>
        <button onClick={() => fileRef.current?.click()}>Importar de Excel / CSV…</button>
        <input ref={fileRef} type="file" accept=".xlsx,.csv" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const res = await parseRubricFile(f, rubrics.length);
            if (res.rubrics.length === 1 && !res.warnings.length) setEditing(res.rubrics[0]);
            else setImported(res);
          } catch (err) { notify('No se pudo leer el archivo: ' + (err as Error).message); }
        }} />
        <button onClick={() => rubricTemplateXlsx().then((b) => downloadBlob(b, 'plantilla-rubrica.xlsx'))}>Plantilla de Excel</button>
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
      {ai && <RubricAIModal onClose={() => setAi(false)} />}
      {imported && (
        <Modal title="Importar rúbricas" onClose={() => setImported(null)} actions={<>
          <button onClick={() => setImported(null)}>Cancelar</button>
          <button className="primary" disabled={!imported.rubrics.length} onClick={() => {
            imported.rubrics.forEach((r) => saveRubric(r));
            notify(`${imported.rubrics.length} rúbrica(s) guardadas en la biblioteca.`);
            setImported(null);
          }}>Guardar todas</button>
        </>}>
          {imported.rubrics.length > 0 && <p>Se han encontrado {imported.rubrics.length} rúbrica(s), una por hoja:</p>}
          <ul className="backups">
            {imported.rubrics.map((r) => (
              <li key={r.id}><b>{r.name}</b> <span className="hint">· {r.criteria.length} criterios · {r.levels.map((l) => l.label).join(' / ')}</span>
                <button onClick={() => { setImported({ ...imported, rubrics: imported.rubrics.filter((x) => x.id !== r.id) }); setEditing(r); }}>Revisar</button></li>
            ))}
          </ul>
          {imported.warnings.map((w) => <p key={w} className="err">{w}</p>)}
          <p className="hint">Formato: una fila de cabecera «Criterio | Peso | nivel 1 | nivel 2 …» y debajo un criterio por fila. El título puede ir encima. Descarga la plantilla para ver un ejemplo.</p>
        </Modal>
      )}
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

/**
 * Crear una rúbrica con Claude, en dos pasos:
 *  1. se abre un chat nuevo de Claude con la petición ya escrita (o se copia);
 *  2. se pega aquí la respuesta, se revisa en el editor y se guarda en la biblioteca.
 * No se envía ningún dato de alumnos.
 */
export function RubricAIModal({ subject, course, onClose, onSaved }: {
  subject?: string; course?: string; onClose: () => void; onSaved?: (id: string) => void;
}) {
  const [desc, setDesc] = useState('');
  const [subj, setSubj] = useState(subject ?? '');
  const [crs, setCrs] = useState(course ?? '');
  const [levels, setLevels] = useState(4);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const prompt = buildRubricPrompt({ description: desc, subject: subj.trim() || undefined, course: crs.trim() || undefined, levels });
  const ready = desc.trim().length > 5;

  if (draft) {
    return <RubricEditor draft={draft} onClose={onClose} onSaved={(id) => { onSaved?.(id); notify(`Rúbrica «${draft.name}» guardada en la biblioteca.`); }} />;
  }
  return (
    <Modal wide title="✦ Crear rúbrica con Claude" onClose={onClose} actions={<button onClick={onClose}>Cancelar</button>}>
      <ol className="steps">
        <li>
          <b>Describe la rúbrica</b>
          <label className="field">
            <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} autoFocus
              placeholder="Ej.: Speaking sobre el verbo to be: presentarse y describir a un compañero (nombre, edad, cómo es)." />
          </label>
          <div className="row wrap">
            <label className="field grow"><span>Asignatura</span><input value={subj} onChange={(e) => setSubj(e.target.value)} /></label>
            <label className="field grow"><span>Curso</span><input value={crs} onChange={(e) => setCrs(e.target.value)} placeholder="3.º de Primaria" /></label>
            <label className="field"><span>Niveles</span>
              <select value={levels} onChange={(e) => setLevels(Number(e.target.value))}>
                <option value={3}>3</option><option value={4}>4</option><option value={5}>5</option>
              </select>
            </label>
          </div>
        </li>
        <li>
          <b>Pídesela a Claude</b>
          <div className="row wrap">
            <a className={`btn primary${ready ? '' : ' disabled'}`} href={ready ? claudeLink(prompt) : undefined} target="_blank" rel="noreferrer"
              aria-disabled={!ready}>Abrir Claude con la petición ↗</a>
            <button disabled={!ready} onClick={() => {
              navigator.clipboard?.writeText(prompt).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); })
                .catch(() => notify('No se pudo copiar. Selecciona el texto de «Ver la petición» y cópialo a mano.'));
            }}>{copied ? '✓ Copiada' : 'Copiar petición'}</button>
          </div>
          <details><summary className="hint">Ver la petición</summary><pre className="prompt">{prompt}</pre></details>
          <small className="hint">Se abre un chat nuevo de Claude. Si no se abre, copia la petición y pégala en Claude. Puedes pedirle cambios allí antes de copiar la respuesta.</small>
        </li>
        <li>
          <b>Pega aquí la respuesta de Claude</b>
          <label className="field">
            <textarea rows={5} value={reply} onChange={(e) => { setReply(e.target.value); setError(''); }}
              placeholder="Copia la respuesta entera de Claude (con el bloque de código) y pégala aquí." />
          </label>
          {error && <p className="err">{error}</p>}
          <button className="primary" disabled={!reply.trim()} onClick={() => {
            try { setDraft(parseRubricReply(reply, live(getDoc().rubrics).length)); } catch (e) { setError((e as Error).message); }
          }}>Revisar rúbrica</button>
        </li>
      </ol>
    </Modal>
  );
}
