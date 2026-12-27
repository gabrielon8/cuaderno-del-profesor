import { useRef, useState } from 'react';
import { parseRubricFile, rubricTemplateXlsx } from '../model/rubricImport';
import { downloadBlob } from '../model/export';
import { duplicateRubric, newRubricTemplate, removeRubric, saveRubric, setRubricGrade } from '../model/actions';
import { fmt, gradeId, live, rubricScore } from '../model/grading';
import { getDoc, uid } from '../model/store';
import { buildRubricPrompt, claudeLink, parseRubricReply } from '../model/rubricAI';
import { applyLevelSet, BUILTIN_LEVELS, colorFromSets, defaultLevels, levelColor, levelSets, removeLevelSet, rubricFolder, rubricFolders, rubricsByFolder, saveLevelSet, setDefaultSet, type LevelSpec } from '../model/rubricLevels';
import { useStore } from '../model/store';
import type { Doc, Node, Rubric, Student } from '../model/types';
import { ask, notify } from './dialogs';
import { Modal, PromptModal } from './Modal';

type Draft = Omit<Rubric, '_ts' | '_dev' | '_del'>;

/** Biblioteca de rúbricas: se guardan aparte y se reutilizan en cualquier columna. */
export function RubricLibrary({ doc }: { doc: Doc }) {
  const rubrics = live(doc.rubrics);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [ai, setAi] = useState(false);
  const [imported, setImported] = useState<{ rubrics: Draft[]; warnings: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState<string | undefined>(); // undefined: todas
  const [extra, setExtra] = useState<string[]>([]); // carpetas nuevas, aún vacías
  const [newFolder, setNewFolder] = useState<string | null>(null); // '': crear; id: crear y mover ahí esa rúbrica
  const [scales, setScales] = useState(false);
  const folders = rubricFolders(doc, extra);
  const moveTo = (id: string, f: string) => { const cur = getDoc().rubrics[id]; if (cur) saveRubric({ ...cur, folder: f }); };
  const here = folder ? { folder } : {};
  const uses = (id: string) => live(doc.nodes).filter((n) => n.rubricId === id).length;
  const shown = rubrics.filter((r) => `${r.name} ${r.subject ?? ''} ${rubricFolder(r)}`.toLowerCase().includes(q.toLowerCase()))
    .filter((r) => q.trim() || !folder || rubricFolder(r) === folder);

  return (
    <div className="panel">
      <h2>Rúbricas</h2>
      <p className="hint">Las rúbricas se guardan aquí y se pueden usar en tantas columnas como quieras, en cualquier cuaderno.
        Para usarlas, crea una columna de tipo «Rúbrica» y elígela.</p>
      <div className="toolbar">
        <button className="ask" onClick={() => setAi(true)}>✦ Crear con Claude</button>
        <button className="primary" onClick={() => setEditing({ ...newRubricTemplate(), ...here })}>+ Nueva rúbrica</button>
        <button onClick={() => fileRef.current?.click()}>Importar de Excel / CSV…</button>
        <input ref={fileRef} type="file" accept=".xlsx,.csv" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const res = await parseRubricFile(f, rubrics.length);
            res.rubrics = res.rubrics.map((r) => ({ ...r, levels: colorFromSets(doc, r.levels), ...here }));
            if (res.rubrics.length === 1 && !res.warnings.length) setEditing(res.rubrics[0]);
            else setImported(res);
          } catch (err) { notify('No se pudo leer el archivo: ' + (err as Error).message); }
        }} />
        <button onClick={() => rubricTemplateXlsx().then((b) => downloadBlob(b, 'plantilla-rubrica.xlsx'))}>Plantilla de Excel</button>
        <button onClick={() => setScales(true)}>🎚 Mis niveles…</button>
        <input placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="notes-view">
        <aside className="notes-side">
          <button className={!folder ? 'on' : ''} onClick={() => setFolder(undefined)}>▦ Todas <small>{rubrics.length || ''}</small></button>
          {folders.map((f) => <button key={f} className={folder === f ? 'on' : ''} onClick={() => { setFolder(f); setQ(''); }}>📁 {f} <small>{rubrics.filter((r) => rubricFolder(r) === f).length || ''}</small></button>)}
          <button onClick={() => setNewFolder('')}>+ Carpeta</button>
        </aside>
        <section className="notes-main">
          {rubricsByFolder(doc, shown).map((g) => (
            <div key={g.folder}>
              <h3>📁 {g.folder}</h3>
              {g.rubrics.map((r) => (
        <div key={r.id} className="card">
          <h3>{r.name} {r.subject && <small>· {r.subject}</small>}</h3>
          <LevelBar levels={r.levels} />
          <p className="hint">{r.criteria.length} criterios · usada en {uses(r.id)} columna(s)</p>
          {r.description && <p>{r.description}</p>}
          <div className="row wrap">
            <button onClick={() => { const { _ts, _dev, _del, ...d } = r; setEditing(structuredClone(d)); }}>Editar</button>
            <button onClick={() => duplicateRubric(r.id)}>Duplicar</button>
            <label className="row hint">📁 <select aria-label={`Carpeta de ${r.name}`} value={rubricFolder(r)} onChange={(e) => (e.target.value === '__new' ? setNewFolder(r.id) : moveTo(r.id, e.target.value))}>
              {folders.map((f) => <option key={f} value={f}>{f}</option>)}
              <option value="__new">+ Carpeta nueva…</option>
            </select></label>
            <span className="spacer" />
            <button className="danger" onClick={() => ask(
              uses(r.id)
                ? `«${r.name}» se usa en ${uses(r.id)} columna(s). Las notas ya puestas se conservan, pero no podrás volver a evaluar con ella. ¿Borrarla?`
                : `¿Borrar la rúbrica «${r.name}»?`,
            ).then((ok) => ok && removeRubric(r.id))}>Borrar</button>
          </div>
        </div>
              ))}
            </div>
          ))}
          {!shown.length && rubrics.length > 0 && <p className="hint">{q.trim() ? 'No hay ninguna rúbrica con esas palabras.' : `«${folder}» está vacía. Crea una rúbrica aquí o mueve otra desde su 📁.`}</p>}
          {!rubrics.length && <p>Aún no hay rúbricas. Crea la primera con «+ Nueva rúbrica».</p>}
        </section>
      </div>
      {newFolder !== null && <PromptModal title="Carpeta nueva" label="Nombre" onOk={(v) => {
        const n = v.trim(); if (!n) return;
        const name = folders.find((f) => f.toLowerCase() === n.toLowerCase()) ?? n;
        if (newFolder) moveTo(newFolder, name); else { setExtra([...extra, name]); setFolder(name); }
      }} onClose={() => setNewFolder(null)} />}
      {editing && <RubricEditor draft={editing} onClose={() => setEditing(null)} />}
      {ai && <RubricAIModal onSaved={(id) => folder && moveTo(id, folder)} onClose={() => setAi(false)} />}
      {scales && <LevelSetsModal onClose={() => setScales(false)} />}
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
  const { doc } = useStore();
  const [r, setR] = useState<Draft>(draft);
  const [saveScale, setSaveScale] = useState(false);
  const sets = levelSets(doc);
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
        <label className="field"><span>Carpeta</span><input list="rubric-folders" value={r.folder ?? ''} onChange={(e) => set({ folder: e.target.value.trim() ? e.target.value : undefined })} placeholder={rubricFolder(r)} /></label>
        <datalist id="rubric-folders">{rubricFolders(doc).map((f) => <option key={f} value={f} />)}</datalist>
      </div>
      <div className="row wrap">
        <label className="field"><span>Niveles</span>
          <select value="" onChange={(e) => {
            const v = e.target.value; if (!v) return;
            const spec = v === '__builtin' ? BUILTIN_LEVELS : sets.find((t) => t.id === v)?.levels;
            if (spec) set(applyLevelSet(r, spec));
          }}>
            <option value="">Cambiar a una escala…</option>
            {sets.map((t) => <option key={t.id} value={t.id}>{t.name}{t.isDefault ? ' (la mía por defecto)' : ''}: {t.levels!.map((l) => l.label).join(' / ')}</option>)}
            <option value="__builtin">De serie: {BUILTIN_LEVELS.map((l) => `${l.label} ${l.score}`).join(' / ')}</option>
          </select>
        </label>
        <button onClick={() => setSaveScale(true)}>💾 Guardar estos niveles como escala…</button>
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
                  <div className="row">
                    <input type="color" className="lvl-color" value={levelColor(r.levels, l)} onChange={(e) => setLevel(i, { color: e.target.value })} title="Color del nivel" />
                    <input value={l.label} onChange={(e) => setLevel(i, { label: e.target.value })} aria-label="Nivel" />
                  </div>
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
      {saveScale && <PromptModal title="Guardar escala de niveles" label="Nombre de la escala" initial="Mis niveles" okLabel="Guardar" onOk={(name) => {
        saveLevelSet({ name, levels: r.levels.map(({ label, score, color }) => ({ label, score, color })), isDefault: !sets.length });
        notify(`Escala «${name || 'Mis niveles'}» guardada. Puedes hacerla tu escala por defecto en «🎚 Mis niveles».`);
      }} onClose={() => setSaveScale(false)} />}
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
          <thead><tr><th>Criterio</th>{r.levels.map((l) => <th key={l.id} style={{ borderTop: `5px solid ${levelColor(r.levels, l)}` }}>{l.label}<div className="hint">{fmt(l.score)} pt</div></th>)}</tr></thead>
          <tbody>
            {r.criteria.map((c) => (
              <tr key={c.id}>
                <th>{c.name}</th>
                {r.levels.map((l) => (
                  <td key={l.id}>
                    <button className={sel[c.id] === l.id ? 'lvl on' : 'lvl'} style={sel[c.id] === l.id ? { background: levelColor(r.levels, l), borderColor: levelColor(r.levels, l), color: '#1d2733' } : { borderLeft: `4px solid ${levelColor(r.levels, l)}` }}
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
  const [levels, setLevels] = useState(0); // 0: mis niveles
  const mine = defaultLevels(getDoc());
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const prompt = buildRubricPrompt({ description: desc, subject: subj.trim() || undefined, course: crs.trim() || undefined, levels: levels || 4, scale: levels ? undefined : mine });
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
                <option value={0}>Mis niveles ({mine.map((l) => l.label).join(' / ')})</option>
                <option value={3}>3 niveles</option><option value={4}>4 niveles</option><option value={5}>5 niveles</option>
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
            try { const d = parseRubricReply(reply, live(getDoc().rubrics).length); setDraft({ ...d, levels: colorFromSets(getDoc(), d.levels) }); } catch (e) { setError((e as Error).message); }
          }}>Revisar rúbrica</button>
        </li>
      </ol>
    </Modal>
  );
}

/** Tira de colores con los niveles de una rúbrica. */
export function LevelBar({ levels }: { levels: { id?: string; label: string; score: number; color?: string }[] }) {
  const ls = [...levels].sort((a, b) => b.score - a.score);
  return (
    <div className="level-bar">
      {ls.map((l, i) => <span key={l.id ?? i} style={{ background: levelColor(levels, l) }}>{l.label} <b>{fmt(l.score)}</b></span>)}
    </div>
  );
}

/** «🎚 Mis niveles»: escalas de niveles editables; la marcada por defecto se usa en las rúbricas nuevas. */
function LevelSetsModal({ onClose }: { onClose: () => void }) {
  const { doc } = useStore();
  const sets = levelSets(doc);
  const [edit, setEdit] = useState<{ id?: string; name: string; levels: LevelSpec[]; isDefault?: boolean } | null>(null);
  if (edit) return <LevelSetEditor init={edit} onClose={() => setEdit(null)} />;
  const builtinIsDefault = !sets.some((t) => t.isDefault);
  return (
    <Modal title="🎚 Mis niveles de rúbrica" onClose={onClose} actions={<>
      <button onClick={() => setEdit({ name: 'Mis niveles', levels: defaultLevels(doc).map((l) => ({ ...l })), isDefault: !sets.length })}>+ Nueva escala</button>
      <span className="spacer" /><button className="primary" onClick={onClose}>Hecho</button>
    </>}>
      <p className="hint">La escala <b>por defecto</b> es la que llevan las rúbricas nuevas y la que se le pide a Claude. Cambiarla no toca las rúbricas que ya tienes (en cada rúbrica puedes cambiar sus niveles con «Cambiar a una escala…»).</p>
      {sets.map((t) => (
        <div key={t.id} className="card">
          <div className="row"><b>{t.name}</b>{t.isDefault && <span className="tag pos">Por defecto</span>}<span className="spacer" />
            {!t.isDefault && <button className="small" onClick={() => setDefaultSet(t.id)}>Usar por defecto</button>}
            <button className="small" onClick={() => setEdit({ id: t.id, name: t.name, levels: t.levels!.map((l) => ({ ...l })), isDefault: t.isDefault })}>Editar</button>
            <button className="small danger" onClick={() => ask(`¿Borrar la escala «${t.name}»? Las rúbricas que la usan no cambian.`).then((ok) => ok && removeLevelSet(t.id))}>Borrar</button>
          </div>
          <LevelBar levels={t.levels!} />
        </div>
      ))}
      <div className="card">
        <div className="row"><b>De serie</b>{builtinIsDefault && <span className="tag pos">Por defecto</span>}<span className="spacer" />
          {!builtinIsDefault && <button className="small" onClick={() => setDefaultSet(null)}>Usar por defecto</button>}
          <button className="small" onClick={() => setEdit({ name: 'Mis niveles', levels: BUILTIN_LEVELS.map((l) => ({ ...l })), isDefault: builtinIsDefault })}>Copiar y editar</button>
        </div>
        <LevelBar levels={BUILTIN_LEVELS} />
      </div>
    </Modal>
  );
}

function LevelSetEditor({ init, onClose }: { init: { id?: string; name: string; levels: LevelSpec[]; isDefault?: boolean }; onClose: () => void }) {
  const [name, setName] = useState(init.name);
  const [levels, setLevels] = useState<LevelSpec[]>([...init.levels].sort((a, b) => b.score - a.score));
  const [isDefault, setIsDefault] = useState(!!init.isDefault);
  const setL = (i: number, p: Partial<LevelSpec>) => setLevels(levels.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const num = (v: string, d: number) => { const n = parseFloat(v.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : d; };
  const ok = levels.length >= 2 && levels.every((l) => l.label.trim());
  return (
    <Modal title={init.id ? `Escala: ${init.name}` : 'Nueva escala de niveles'} onClose={onClose} actions={<>
      <span className="spacer" /><button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!ok} onClick={() => { saveLevelSet({ id: init.id, name, levels: levels.map((l) => ({ ...l, label: l.label.trim() })), isDefault }); onClose(); }}>Guardar</button>
    </>}>
      <label className="field"><span>Nombre</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <p className="hint">De más alto a más bajo. La nota sale sobre 10 comparando con el nivel más alto: con 10 · 7 · 5 · 2, «Satisfactorio» vale un 7.</p>
      {levels.map((l, i) => (
        <div key={`${i}:${levels.length}`} className="row level-row">
          <input type="color" className="lvl-color" value={levelColor(levels, l)} onChange={(e) => setL(i, { color: e.target.value })} title="Color" />
          <input className="grow" value={l.label} onChange={(e) => setL(i, { label: e.target.value })} placeholder="Nombre del nivel" />
          <input className="num-in" inputMode="decimal" defaultValue={l.score} onBlur={(e) => setL(i, { score: num(e.target.value, l.score) })} aria-label="Puntos" />
          <span className="hint">pt</span>
          {levels.length > 2 && <button className="small" onClick={() => setLevels(levels.filter((_, j) => j !== i))}>✕</button>}
        </div>
      ))}
      <button onClick={() => setLevels([...levels, { label: 'Nivel', score: 0 }])}>+ Nivel</button>
      <label className="check"><input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} /> Usar esta escala por defecto en las rúbricas nuevas</label>
      <LevelBar levels={levels} />
    </Modal>
  );
}
