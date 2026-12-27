import { rubricsByFolder } from '../model/rubricLevels';
import { useRef, useState } from 'react';
import {
  addNode, COLOR_PRESET, fitSiblingsTo100, suggestedPercent, COLUMN_TYPES, copyNode, fillEmpty, ICON_PRESET, moveNode, newRubricTemplate, removeNode, updateNode,
} from '../model/actions';
import { CALC_MODES, childrenOf, fmt, gradeId, live, ROUND_STEPS, roundTo, parseGradeInput, weightPercent } from '../model/grading';
import { getDoc } from '../model/store';
import { applyPasted, parsePasted, type PastedRow } from '../model/pasteGrades';
import type { CalcMode, ColumnType, Doc, Node, NodeRound, ScaleOption } from '../model/types';
import { ask, notify } from './dialogs';
import { Modal, PromptModal } from './Modal';
import { saveTemplate, templateFromFolder } from '../model/templates';
import { RubricAIModal, RubricEditor } from './Rubrics';
import { CriteriaPicker } from './Curriculum';
import { openQuickEntry } from './QuickEntry';
import { WeightsEditor } from './Weights';

const KIND_LABEL = { folder: 'Carpeta', category: 'Categoría', column: 'Columna' };
const num = (v: string) => { const n = parseFloat(v.replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

/** Editar una carpeta, categoría o columna: nombre, peso, cálculo, tipo, hijos, copiar. */
export function NodeEditor({ doc, node, onClose }: { doc: Doc; node: Node; onClose: () => void }) {
  const isCol = node.kind === 'column';
  const parent = node.parentId ? doc.nodes[node.parentId] : undefined;
  const parentMode: CalcMode = parent ? parent.calc ?? 'weighted' : 'weighted';
  const [name, setName] = useState(node.name);
  const [weight, setWeight] = useState(String(node.weight));
  const [calc, setCalc] = useState<CalcMode>(node.calc ?? 'weighted');
  const [type, setType] = useState<ColumnType>(node.type ?? 'number');
  const [max, setMax] = useState(node.max != null ? String(node.max) : isCol ? '10' : '');
  const [date, setDate] = useState(node.date ?? '');
  const [description, setDescription] = useState(node.description ?? '');
  const [options, setOptions] = useState<ScaleOption[]>(node.options ?? []);
  const [rubricId, setRubricId] = useState(node.rubricId ?? '');
  const [newRubric, setNewRubric] = useState<ReturnType<typeof newRubricTemplate> | null>(null);
  const [aiRubric, setAiRubric] = useState(false);
  const [fill, setFill] = useState('');
  const [pasting, setPasting] = useState(false);
  const [criteria, setCriteria] = useState<string[]>(node.criteria ?? []);
  const [pickCriteria, setPickCriteria] = useState(false);
  const [round, setRound] = useState<NodeRound | undefined>(node.round);
  const [adding, setAdding] = useState<Node['kind'] | null>(null);
  const weightsSave = useRef<(() => boolean) | null>(null);
  const [naming, setNaming] = useState(false);
  const [withCols, setWithCols] = useState(true);

  const term = doc.terms[node.termId];
  const notebook = doc.notebooks[term.notebookId];
  const targets = live(doc.terms).map((t) => {
    const nb = doc.notebooks[t.notebookId];
    if (!nb || nb._del) return null;
    return { id: t.id, label: `${doc.groups[nb.groupId]?.name ?? ''} · ${nb.subject} · ${t.name}`, sort: `${nb.order}-${t.order}` };
  }).filter(Boolean).sort((a, b) => a!.sort.localeCompare(b!.sort)) as { id: string; label: string }[];
  const [copyTo, setCopyTo] = useState(node.termId);

  const save = () => {
    if (weightsSave.current && !weightsSave.current()) return;
    const w = num(weight);
    const patch: Partial<Node> = { name: name.trim() || node.name, weight: w >= 0 ? w : node.weight, description: description.trim() || undefined };
    const m = num(max);
    if (isCol) {
      if (type === 'rubric' && !rubricId) return notify('Elige una rúbrica o crea una nueva.');
      patch.type = type;
      patch.max = m > 0 ? m : 10;
      patch.date = date || undefined;
      patch.rubricId = type === 'rubric' ? rubricId : undefined;
      patch.criteria = criteria.length ? criteria : undefined;
      if (type === 'icon' || type === 'color') patch.options = options;
    } else {
      patch.calc = calc;
      patch.max = calc === 'sum' && m > 0 ? m : undefined;
    }
    patch.round = round;
    updateNode(node.id, patch);
    onClose();
  };
  const current = doc.nodes[node.id];
  const children = live(doc.nodes).filter((n) => n.parentId === node.id).length;

  return (
    <Modal title={`${KIND_LABEL[node.kind]}: ${current?.name ?? node.name}`} onClose={onClose} actions={<>
      <button className="danger" onClick={() => ask(`¿Borrar «${node.name}»${children ? ' y todo lo que contiene' : ''}? Se puede deshacer.`)
        .then((ok) => { if (ok) { removeNode(node.id); onClose(); } })}>Borrar</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save}>Guardar</button>
    </>}>
      <label className="field"><span>Nombre</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      {!isCol && <div className="row wrap">
        <button className={adding ? '' : 'primary'} onClick={() => setAdding(adding ? null : 'column')}>{adding ? '✕ Cerrar «Añadir dentro»' : '＋ Añadir dentro (columna, carpeta o categoría)'}</button>
        <button onClick={() => setNaming(true)} title="Para usar esta misma organización en otro tema u otra clase">💾 Guardar como plantilla…</button>
      </div>}
      {naming && <PromptModal title={`Guardar «${node.name}» como plantilla`} label="Nombre de la plantilla" initial={`${notebook.subject} · ${node.name.replace(/\s*\d+\s*$/, '')}`} okLabel="Guardar"
        extra={<label className="check"><input type="checkbox" checked={withCols} onChange={(e) => setWithCols(e.target.checked)} /> Con las columnas (sin notas)</label>}
        onClose={() => setNaming(false)}
        onOk={(tplName) => {
          if (!tplName.trim()) return;
          saveTemplate({ name: tplName, scope: 'topic', subject: notebook.subject, nodes: templateFromFolder(doc, node.id, { clean: true, columns: withCols }) });
          notify(`Guardada «${tplName.trim()}». Úsala en «Plantillas» de cualquier cuaderno o al crear uno nuevo.`);
        }} />}
      {!isCol && adding && <fieldset className="field">
        <legend>Añadir dentro de «{current?.name ?? node.name}»</legend>
        <AddNodeForm key={adding} doc={doc} termId={node.termId} parentId={node.id} defaultKind={adding} />
      </fieldset>}
      {!isCol && calc === 'weighted' && children > 0 && (
        <fieldset className="field">
          <legend>Porcentajes de lo que hay dentro de «{current?.name ?? node.name}»</legend>
          <WeightsEditor key={children} doc={doc} termId={node.termId} parentId={node.id} saveRef={weightsSave} />
        </fieldset>
      )}

      {parentMode === 'weighted' ? (
        <label className="field"><span>Porcentaje (ahora vale el {Math.round(weightPercent(doc, node))} % de «{parent?.name ?? term.name}»)</span>
          <input value={weight} inputMode="decimal" onChange={(e) => setWeight(e.target.value)} />
          <small>Pon 0 para que no cuente. Si los de su nivel no suman 100, cada uno pesa en proporción.</small>
          {(() => {
            const sib = childrenOf(doc, node.termId, node.parentId).filter((n) => n.id !== node.id && n.weight > 0);
            const w = num(weight);
            const sum = Math.round((sib.reduce((a, n) => a + n.weight, 0) + (w > 0 ? w : 0)) * 100) / 100;
            const looksPct = sum >= 20 || sib.some((n) => n.weight >= 5) || w >= 5;
            return sib.length > 0 && looksPct
              ? <small className={Math.abs(sum - 100) < 0.01 ? 'hint' : 'bad'}>Con este peso, los de «{parent?.name ?? term.name}» suman {String(sum).replace('.', ',')} %{Math.abs(sum - 100) < 0.01 ? ' ✓' : ' (no 100 %)'}: {sib.map((n) => `${n.name} ${n.weight}`).join(', ')}.</small>
              : null;
          })()}
        </label>
      ) : (
        <div className="field">
          <label className="check"><input type="checkbox" checked={num(weight) > 0} onChange={(e) => setWeight(e.target.checked ? '1' : '0')} />
            Cuenta para «{parent?.name}» ({CALC_MODES.find((m) => m.value === parentMode)?.label.toLowerCase()})</label>
          <small>«{parent?.name}» no usa porcentajes: todo vale igual.{' '}
            <button className="link" onClick={() => { updateNode(parent!.id, { calc: 'weighted' }); onClose(); }}>Cambiar «{parent?.name}» a media ponderada para poner %</button></small>
        </div>
      )}

      {!isCol && <>
        <label className="field"><span>Cómo se calcula su nota</span>
          <select value={calc} onChange={(e) => { const c = e.target.value as CalcMode; setCalc(c); if (c === 'sum' && !max) setMax('10'); }}>
            {CALC_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          <small>{CALC_MODES.find((m) => m.value === calc)?.help} Lo que está vacío no cuenta.</small>
        </label>
        {calc === 'sum' && <label className="field"><span>Tope de la suma (vacío = sin tope)</span>
          <input value={max} inputMode="decimal" onChange={(e) => setMax(e.target.value)} />
          <small>En la suma, cada columna aporta su nota tal cual: un 3 sobre 4 suma 3 puntos.</small>
        </label>}
      </>}

      {isCol && current && <div className="row">
        <button className="primary" onClick={() => { onClose(); openQuickEntry(node.id); }}>⚡ Poner notas alumno a alumno</button>
      </div>}
      {isCol && <>
        <label className="field"><span>Tipo de nota</span>
          <select value={type} onChange={(e) => {
            const t = e.target.value as ColumnType;
            setType(t);
            if ((t === 'icon' || t === 'color') && !options.length) setOptions(t === 'icon' ? ICON_PRESET : COLOR_PRESET);
          }}>
            {COLUMN_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        {type === 'number' && <label className="field"><span>Se puntúa sobre (nota máxima o número de preguntas)</span>
          <input value={max} inputMode="decimal" onChange={(e) => setMax(e.target.value)} />
          <ScaleHint max={num(max)} />
        </label>}
        {type === 'rubric' && <label className="field"><span>Rúbrica (de la biblioteca)</span>
          <select value={rubricId} onChange={(e) => setRubricId(e.target.value)}>
            <option value="">— Elige —</option>
            {rubricsByFolder(doc).map((g) => <optgroup key={g.folder} label={g.folder}>{g.rubrics.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>)}
          </select>
          <div className="row wrap">
            <button className="ask" onClick={() => setAiRubric(true)}>✦ Crear con Claude</button>
            <button onClick={() => setNewRubric(newRubricTemplate(name.trim() || 'Nueva rúbrica'))}>+ Crear a mano</button>
          </div>
          <small>Para evaluar, toca la celda del alumno. Si luego cambias la rúbrica, las notas ya puestas no cambian.</small>
        </label>}
        {(type === 'icon' || type === 'color') && <OptionsEditor type={type} options={options} onChange={setOptions} />}
        {type === 'text' && <p className="hint">Las columnas de texto no cuentan para la media.</p>}
        <label className="field"><span>Fecha</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <div className="field"><span>Criterios de evaluación (LOMLOE)</span>
          <div className="row wrap">
            {criteria.length ? <span className="chips">{criteria.map((c) => <span key={c} className="chip static">{c}</span>)}</span>
              : <small>Ninguno</small>}
            <button onClick={() => setPickCriteria(true)}>Elegir criterios…</button>
          </div>
          <small>Las notas de esta columna cuentan como evidencia de esos criterios en la pestaña «Competencias».</small>
        </div>
        {(type === 'number' || type === 'text') && <fieldset className="field">
          <legend>Rellenar o pegar notas</legend>
          <div className="row">
            <input value={fill} inputMode={type === 'number' ? 'decimal' : 'text'} placeholder={type === 'number' ? 'p. ej. 10 o NP' : 'Texto'} onChange={(e) => setFill(e.target.value)} />
            <button disabled={!fill.trim()} onClick={() => {
              if (type === 'text') { fillEmpty(node.id, notebook.groupId, fill.trim()); setFill(''); return; }
              const res = parseGradeInput(fill, num(max) > 0 ? num(max) : 10);
              if ('error' in res || res.value === null) return notify('error' in res ? res.error : 'Escribe una nota.');
              fillEmpty(node.id, notebook.groupId, res.value); setFill('');
            }}>Rellenar</button>
          </div>
          <div className="row"><button onClick={() => setPasting(true)}>📋 Pegar notas de Excel…</button></div>
        </fieldset>}
        {pasting && <PasteGradesModal doc={doc} node={node} groupId={notebook.groupId} max={type === 'number' && num(max) > 0 ? num(max) : 10}
          type={type === 'text' ? 'text' : 'number'} onClose={() => setPasting(false)} />}
      </>}

      {(!isCol || type === 'number' || type === 'rubric') && <fieldset className="field">
        <legend>Redondeo {isCol ? 'de esta columna' : `de la nota de «${name || node.name}»`}</legend>
        <div className="row wrap">
          <select value={round ? String(round.step) : ''} onChange={(e) => setRound(e.target.value ? { step: +e.target.value, mode: round?.mode ?? 'nearest', useInCalc: round?.useInCalc } : undefined)}>
            <option value="">Sin redondeo (decimales)</option>
            {ROUND_STEPS.map((s) => <option key={s} value={s}>A {String(s).replace('.', ',')}</option>)}
          </select>
          {round && <select value={round.mode} onChange={(e) => setRound({ ...round, mode: e.target.value as NodeRound['mode'] })}>
            <option value="nearest">al más cercano</option>
            <option value="up">hacia arriba</option>
            <option value="down">hacia abajo</option>
          </select>}
          {round && <label className="check"><input type="checkbox" checked={!!round.useInCalc} onChange={(e) => setRound({ ...round, useInCalc: e.target.checked || undefined })} /> Usar la nota redondeada en las medias</label>}
        </div>
        {round && <small className="hint">Ejemplo: 6,3 → {fmt(roundTo(6.3, round))} · 6,7 → {fmt(roundTo(6.7, round))}. {round.useInCalc ? 'Las medias de arriba usarán la redondeada.' : 'Solo cambia cómo se ve; las medias usan la nota con decimales.'}</small>}
      </fieldset>}
      <label className="field"><span>Descripción (opcional)</span>
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="p. ej. Unidad 2: el verbo to be" />
      </label>

      <fieldset className="field">
        <legend>Copiar {isCol ? 'la columna' : 'con todo lo que contiene'} (sin las notas)</legend>
        <div className="row wrap">
          <select value={copyTo} onChange={(e) => setCopyTo(e.target.value)}>
            {targets.map((t) => <option key={t.id} value={t.id}>{t.id === node.termId ? `${t.label} (aquí)` : t.label}</option>)}
          </select>
          <button onClick={() => {
            copyNode(node.id, copyTo, copyTo === node.termId ? node.parentId : null);
            notify(`Copiado en ${targets.find((t) => t.id === copyTo)?.label}.`);
          }}>Copiar</button>
        </div>
      </fieldset>
      <div className="row">
        <button onClick={() => moveNode(node.id, -1)}>← Mover antes</button>
        <button onClick={() => moveNode(node.id, 1)}>Mover después →</button>
      </div>
      {newRubric && <RubricEditor draft={newRubric} onClose={() => setNewRubric(null)} onSaved={(id) => { setRubricId(id); setType('rubric'); }} />}
      {pickCriteria && <CriteriaPicker doc={doc} nb={notebook} value={criteria} onChange={setCriteria} onClose={() => setPickCriteria(false)} />}
      {aiRubric && <RubricAIModal subject={notebook.subject} course={courseOf(doc, notebook.groupId)} onClose={() => setAiRubric(false)}
        onSaved={(id) => { setRubricId(id); setType('rubric'); }} />}
    </Modal>
  );
}

function OptionsEditor({ type, options, onChange }: {
  type: 'icon' | 'color'; options: ScaleOption[]; onChange: (o: ScaleOption[]) => void;
}) {
  const upd = (i: number, p: Partial<ScaleOption>) => onChange(options.map((o, j) => (j === i ? { ...o, ...p } : o)));
  return (
    <fieldset className="field">
      <legend>Opciones (valor vacío = no cuenta para la media)</legend>
      {options.map((o, i) => (
        <div className="row" key={i}>
          {type === 'color'
            ? <input type="color" value={o.key} onChange={(e) => upd(i, { key: e.target.value })} />
            : <input className="icon-in" value={o.key} onChange={(e) => upd(i, { key: e.target.value })} />}
          <input placeholder="Etiqueta" value={o.label ?? ''} onChange={(e) => upd(i, { label: e.target.value })} />
          <input className="num-in" placeholder="Valor" inputMode="decimal" value={o.value ?? ''}
            onChange={(e) => {
              const v = e.target.value.trim();
              const n = parseFloat(v.replace(',', '.'));
              upd(i, { value: v === '' || !Number.isFinite(n) ? null : n });
            }} />
          <button onClick={() => onChange(options.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button onClick={() => onChange([...options, { key: type === 'color' ? '#1565c0' : '⭐', value: null }])}>+ Opción</button>
    </fieldset>
  );
}

/** Formulario para añadir una carpeta, categoría o columna con sus opciones principales. */
export function AddNodeForm({ doc, termId, parentId, defaultKind, onDone }: {
  doc: Doc; termId: string; parentId: string | null; defaultKind: Node['kind']; onDone?: () => void;
}) {
  const [kind, setKind] = useState<Node['kind']>(defaultKind);
  const [name, setName] = useState('');
  const [calc, setCalc] = useState<CalcMode>('weighted');
  const [type, setType] = useState<ColumnType>('number');
  const [max, setMax] = useState('10');
  const sibW = () => childrenOf(doc, termId, parentId).map((n) => n.weight);
  const [weight, setWeight] = useState(() => String(suggestedPercent(sibW())));
  const [rubricId, setRubricId] = useState('');
  const [newRubric, setNewRubric] = useState<ReturnType<typeof newRubricTemplate> | null>(null);
  const [aiRubric, setAiRubric] = useState(false);
  const [added, setAdded] = useState('');
  const nb = doc.terms[termId] ? doc.notebooks[doc.terms[termId].notebookId] : undefined;
  const parent = parentId ? doc.nodes[parentId] : undefined;
  const parentMode = parent?.calc ?? 'weighted';
  const KINDS: { k: Node['kind']; label: string }[] = [
    { k: 'folder', label: 'Carpeta (p. ej. Tema 4)' }, { k: 'category', label: 'Categoría (p. ej. Exámenes)' }, { k: 'column', label: 'Columna de notas' },
  ];
  const add = () => {
    if (kind === 'column' && type === 'rubric' && !rubricId) return notify('Elige una rúbrica o crea una nueva.');
    const label = name.trim() || (kind === 'column' ? 'Nueva columna' : kind === 'folder' ? 'Nueva carpeta' : 'Nueva categoría');
    const w = num(weight);
    const m = num(max);
    const newId = addNode(termId, parentId, kind, label, kind === 'column'
      ? { type, max: type === 'number' && m > 0 ? m : 10, weight: w >= 0 ? w : 1, rubricId: type === 'rubric' ? rubricId : undefined }
      : { calc, max: calc === 'sum' && m > 0 ? m : undefined, weight: w >= 0 ? w : 1 });
    const fitted = parentMode === 'weighted' ? fitSiblingsTo100(newId) : null;
    setAdded(fitted ? `${label}». Para que sume 100 % queda: ${fitted}` : `${label}»`);
    setName('');
    setWeight(String(suggestedPercent(childrenOf(getDoc(), termId, parentId).map((n) => n.weight))));
    onDone?.();
  };
  return (
    <div className="add-form">
      <div className="seg">
        {KINDS.map((k) => <button key={k.k} className={kind === k.k ? 'on' : ''} onClick={() => setKind(k.k)}>{k.label}</button>)}
      </div>
      <div className="row wrap">
        <label className="field grow"><span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder={kind === 'column' ? 'Examen unidad 1' : kind === 'folder' ? 'Tema 4' : 'Exámenes'} />
        </label>
        {parentMode === 'weighted' && <label className="field"><span>Vale (%)</span>
          <input className="num-in" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </label>}
      </div>
      {kind !== 'column' ? (
        <div className="row wrap">
          <label className="field grow"><span>Cómo se calcula</span>
            <select value={calc} onChange={(e) => setCalc(e.target.value as CalcMode)}>
              {CALC_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
          {calc === 'sum' && <label className="field"><span>Tope</span>
            <input className="num-in" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} />
          </label>}
        </div>
      ) : (
        <div className="row wrap">
          <label className="field grow"><span>Tipo</span>
            <select value={type} onChange={(e) => setType(e.target.value as ColumnType)}>
              {COLUMN_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          {type === 'number' && <label className="field"><span>{parentMode === 'sum' ? 'Puntos máx.' : 'Sobre (nota o nº de preguntas)'}</span>
            <input className="num-in" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} />
          </label>}
          {type === 'rubric' && <label className="field grow"><span>Rúbrica</span>
            <select value={rubricId} onChange={(e) => setRubricId(e.target.value)}>
              <option value="">— Elige —</option>
              {rubricsByFolder(doc).map((g) => <optgroup key={g.folder} label={g.folder}>{g.rubrics.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>)}
            </select>
            <div className="row wrap">
              <button className="ask" onClick={() => setAiRubric(true)}>✦ Crear con Claude</button>
              <button onClick={() => setNewRubric(newRubricTemplate(name.trim() || 'Nueva rúbrica'))}>+ Crear a mano</button>
            </div>
          </label>}
        </div>
      )}
      {parentMode !== 'weighted' && parent && <small className="hint">«{parent.name}» usa {CALC_MODES.find((m) => m.value === parentMode)?.label.toLowerCase()}: lo que añadas vale igual que lo demás. Para poner %, cambia «{parent.name}» a media ponderada.</small>}
      {parentMode === 'weighted' && (() => {
        const sum = sibW().filter((x) => x > 0).reduce((a, b) => a + b, 0) + (num(weight) > 0 ? num(weight) : 0);
        if (!sibW().some((x) => x > 0)) return null;
        if (sum > 100.01 && num(weight) < 100) return <small className="hint">Al añadirlo, lo que ya hay se ajusta en proporción para que todo siga sumando 100 %.</small>;
        return <small className={Math.abs(sum - 100) < 0.01 ? 'hint' : 'bad'}>Con esto, lo de «{parent?.name ?? 'la nota final'}» suma {String(Math.round(sum * 100) / 100).replace('.', ',')} %{Math.abs(sum - 100) < 0.01 ? ' ✓' : ' (puedes cambiar el reparto luego en «Porcentajes»)'}.</small>;
      })()}
      {kind === 'column' && type === 'number' && parentMode !== 'sum' && <ScaleHint max={num(max)} />}
      {kind !== 'column' && <div><small className="hint">{CALC_MODES.find((m) => m.value === calc)?.help}</small></div>}
      <div className="row">
        <button className="primary" onClick={add}>Añadir</button>
        {added && <span className="hint">✓ Añadido «{added}. Puedes seguir añadiendo.</span>}
      </div>
      {newRubric && <RubricEditor draft={newRubric} onClose={() => setNewRubric(null)} onSaved={(id) => setRubricId(id)} />}
      {aiRubric && <RubricAIModal subject={nb?.subject} course={nb ? courseOf(doc, nb.groupId) : undefined} onClose={() => setAiRubric(false)} onSaved={(id) => setRubricId(id)} />}
    </div>
  );
}

/** «3.º Primaria» o, si no hay, el nombre del grupo. */
function courseOf(doc: Doc, groupId: string): string | undefined {
  const g = doc.groups[groupId];
  return g?.course || g?.name || undefined;
}

/** Ejemplo en vivo de cómo se pasa a nota sobre 10. */
export function ScaleHint({ max }: { max: number }) {
  if (!(max > 0) || max === 10) {
    return <small>Normalmente 10. Si el examen tiene 8 preguntas, pon 8: al escribir 4 aciertos, la nota es un 5. También puedes escribir «4/8» o NP (no presentado, cuenta 0).</small>;
  }
  const half = Math.round(max / 2 * 2) / 2;
  return <small>Escribes los aciertos (de 0 a {fmt(max)}) y la app calcula la nota: {fmt(half)} de {fmt(max)} → <b>{fmt(Math.round(half / max * 1000) / 100)}</b>, {fmt(max)} de {fmt(max)} → <b>10</b>. NP = no presentado (cuenta 0).</small>;
}

/** Pegar una columna de notas copiada de Excel, Google Sheets o una lista. */
export function PasteGradesModal({ doc, node, groupId, max, type, onClose }: {
  doc: Doc; node: Node; groupId: string; max: number; type: 'number' | 'text'; onClose: () => void;
}) {
  const list = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const [text, setText] = useState('');
  const [overwrite, setOverwrite] = useState(false);
  const rows = text.trim() ? parsePasted(text, list, { max, type }) : [];
  const ok = rows.filter((r) => r.studentId && !r.error && r.value !== undefined);
  const bad = rows.filter((r) => r.error);
  const has = (id: string) => { const g = doc.grades[gradeId(node.id, id)]; return !!g && !g._del && g.value !== null && g.value !== ''; };
  const show = (v: PastedRow['value']) => (v === null ? '(vacía)' : typeof v === 'number' ? fmt(v, 2) : String(v));
  return (
    <Modal wide title={`Pegar notas en «${node.name}»`} onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!ok.length} onClick={() => {
        const n = applyPasted(node.id, rows, overwrite);
        onClose();
        notify(`Puestas ${n} nota(s).${bad.length ? ` ${bad.length} línea(s) no se han podido usar.` : ''} Puedes deshacerlo con ↶.`);
      }}>Poner {ok.length} nota(s)</button>
    </>}>
      <p className="hint">
        Copia la columna en Excel, Google Sheets o Additio y pégala aquí. Si solo pegas las notas, van en el orden de lista ({list.length} alumnos).
        Si copias dos columnas (nombre y nota), se busca a cada alumno por su nombre.
        {type === 'number' && max !== 10 && ` Esta columna es sobre ${fmt(max)}: también vale «aciertos/total» o «%».`}
      </p>
      <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} autoFocus placeholder={'7,5\n8\nNP\n…\n\no bien\n\nAlonso Gil, Lucía\t7,5\nBenítez Mora, Hugo\t8'} style={{ width: '100%', boxSizing: 'border-box' }} />
      <label className="check"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /> Sustituir las notas que ya hay (si no, solo se rellenan las vacías)</label>
      {!!rows.length && (
        <div className="scroll-x" style={{ maxHeight: 260 }}><table className="list">
          <thead><tr><th>Línea pegada</th><th>Alumno</th><th>Nota</th><th /></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i} className={r.error ? 'bad-row' : ''}>
              <td><code>{r.line}</code></td>
              <td>{r.name ?? ''}</td>
              <td>{r.error ? '' : r.value === undefined ? <small className="hint">cabecera</small> : show(r.value)}</td>
              <td>{r.error ? <small className="bad">{r.error}</small> : r.studentId && has(r.studentId) ? <small className="hint">{overwrite ? 'sustituye la que hay' : 'ya tiene nota: no se toca'}</small> : null}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </Modal>
  );
}
