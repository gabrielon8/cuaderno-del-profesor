import { useState } from 'react';
import { addNode, COLOR_PRESET, COLUMN_TYPES, ICON_PRESET, moveNode, removeNode, updateNode } from '../model/actions';
import { weightPercent } from '../model/grading';
import type { ColumnType, Doc, Node, ScaleOption } from '../model/types';
import { Modal } from './Modal';
import { ask } from './dialogs';

const KIND_LABEL = { folder: 'Carpeta', category: 'Categoría', column: 'Columna' };

/** Editar una carpeta, categoría o columna: nombre, peso, tipo, hijos. */
export function NodeEditor({ doc, node, onClose }: { doc: Doc; node: Node; onClose: () => void }) {
  const [name, setName] = useState(node.name);
  const [weight, setWeight] = useState(String(node.weight));
  const [type, setType] = useState<ColumnType>(node.type ?? 'number');
  const [max, setMax] = useState(String(node.max ?? 10));
  const [date, setDate] = useState(node.date ?? '');
  const [options, setOptions] = useState<ScaleOption[]>(node.options ?? []);
  const [childName, setChildName] = useState('');

  const save = () => {
    const w = parseFloat(weight.replace(',', '.'));
    const patch: Partial<Node> = { name: name.trim() || node.name, weight: Number.isFinite(w) && w >= 0 ? w : node.weight };
    if (node.kind === 'column') {
      patch.type = type;
      const m = parseFloat(max.replace(',', '.'));
      patch.max = Number.isFinite(m) && m > 0 ? m : 10;
      patch.date = date || undefined;
      if (type === 'icon' || type === 'color') patch.options = options;
    }
    updateNode(node.id, patch);
    onClose();
  };
  const add = (kind: Node['kind']) => {
    const n = childName.trim() || (kind === 'column' ? 'Nueva columna' : 'Nueva categoría');
    addNode(node.termId, node.id, kind, n);
    setChildName('');
  };
  const live = doc.nodes[node.id];

  return (
    <Modal title={`${KIND_LABEL[node.kind]}: ${live?.name ?? node.name}`} onClose={onClose} actions={<>
      <button className="danger" onClick={() => {
        ask(`¿Borrar «${node.name}» y todo lo que contiene? Se puede deshacer.`).then((ok) => { if (ok) { removeNode(node.id); onClose(); } });
      }}>Borrar</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save}>Guardar</button>
    </>}>
      <label className="field"><span>Nombre</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label className="field"><span>Peso (relativo a sus hermanos · ahora {Math.round(weightPercent(doc, node))} %)</span>
        <input value={weight} inputMode="decimal" onChange={(e) => setWeight(e.target.value)} />
        <small>Pon 0 para que no cuente. Los pesos se reparten entre los que tienen nota.</small>
      </label>

      {node.kind === 'column' && <>
        <label className="field"><span>Tipo de nota</span>
          <select value={type} onChange={(e) => {
            const t = e.target.value as ColumnType;
            setType(t);
            if ((t === 'icon' || t === 'color') && !options.length) {
              setOptions(t === 'icon' ? ICON_PRESET : COLOR_PRESET);
            }
          }}>
            {COLUMN_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        {type === 'number' && <label className="field"><span>Nota máxima</span>
          <input value={max} inputMode="decimal" onChange={(e) => setMax(e.target.value)} />
        </label>}
        {(type === 'icon' || type === 'color') && <OptionsEditor type={type} options={options} onChange={setOptions} />}
        {type === 'text' && <p className="hint">Las columnas de texto no cuentan para la media.</p>}
        <label className="field"><span>Fecha</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </>}

      {node.kind !== 'column' && (
        <fieldset className="field">
          <legend>Añadir dentro</legend>
          <input placeholder="Nombre (p. ej. Examen unidad 1)" value={childName} onChange={(e) => setChildName(e.target.value)} />
          <div className="row">
            <button onClick={() => add('column')}>+ Columna</button>
            <button onClick={() => add('category')}>+ Categoría</button>
          </div>
        </fieldset>
      )}
      <div className="row">
        <button onClick={() => moveNode(node.id, -1)}>← Mover antes</button>
        <button onClick={() => moveNode(node.id, 1)}>Mover después →</button>
      </div>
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
