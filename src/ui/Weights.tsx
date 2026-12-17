import { useState } from 'react';
import { setWeights, updateNode } from '../model/actions';
import { CALC_MODES, childrenOf } from '../model/grading';
import { scaleTo100 } from '../model/templates';
import type { Doc } from '../model/types';
import { notify } from './dialogs';

const KIND_ICON = { folder: '📁', category: '🗂', column: '▦' };
const num = (v: string) => { const n = parseFloat(v.replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const show = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/**
 * Reparto de porcentajes de lo que hay dentro de una carpeta (o de la nota final
 * del trimestre si parentId es null): qué cuenta y cuánto, todo a la vez.
 */
export function WeightsEditor({ doc, termId, parentId, onSaved, saveRef }: {
  doc: Doc; termId: string; parentId: string | null; onSaved?: () => void;
  /** Para que el «Guardar» del diálogo que lo contiene guarde también los porcentajes. */
  saveRef?: { current: (() => boolean) | null };
}) {
  const parent = parentId ? doc.nodes[parentId] : undefined;
  const mode = parent ? parent.calc ?? 'weighted' : 'weighted';
  const kids = childrenOf(doc, termId, parentId);
  const [rows, setRows] = useState(() => {
    const pos = kids.map((n) => (n.weight > 0 ? n.weight : 0));
    const total = pos.reduce((a, b) => a + b, 0);
    // Si ya suman 100 se enseñan tal cual; si no (pesos relativos), se pasan a % enteros que suman 100.
    const pcts = Math.abs(total - 100) < 0.01 ? pos : scaleTo100(pos);
    return kids.map((n, i) => ({ id: n.id, name: n.name, kind: n.kind, on: n.weight > 0, pct: n.weight > 0 ? show(pcts[i]) : '' }));
  });
  const [saved, setSaved] = useState('');
  const [initial, setInitial] = useState(() => JSON.stringify(rows));
  if (saveRef) saveRef.current = null;

  if (!kids.length) return <p className="hint">Todavía no hay nada dentro. Añade columnas o carpetas.</p>;
  if (mode !== 'weighted') {
    return (
      <div className="info-box">
        «{parent?.name}» se calcula con <b>{CALC_MODES.find((m) => m.value === mode)?.label.toLowerCase()}</b>: todo vale lo mismo y no lleva porcentajes.
        <button onClick={() => updateNode(parentId!, { calc: 'weighted' })}>Cambiar a media ponderada (con %)</button>
      </div>
    );
  }

  const on = rows.filter((r) => r.on);
  const sum = Math.round(on.reduce((a, r) => a + (num(r.pct) || 0), 0) * 100) / 100;
  const ok = Math.abs(sum - 100) < 0.01;
  const upd = (i: number, p: Partial<(typeof rows)[number]>) => { setSaved(''); setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r))); };
  const spread = (vals: number[]) => {
    let k = 0;
    setSaved(''); setRows(rows.map((r) => (r.on ? { ...r, pct: show(vals[k++]) } : r)));
  };

  const save = (): boolean => {
    if (!on.length) { notify('Marca al menos una cosa que cuente para la nota.'); return false; }
    if (on.some((r) => !(num(r.pct) > 0))) { notify('Pon un porcentaje a todo lo que está marcado (o desmárcalo).'); return false; }
    setWeights(Object.fromEntries(rows.map((r) => [r.id, r.on ? num(r.pct) : 0])), `Porcentajes de ${parent?.name ?? 'la nota final'}`);
    setSaved(ok ? '✓ Guardado.' : `✓ Guardado. Ojo: suman ${show(sum)} %, así que cada uno pesa en proporción.`);
    setInitial(JSON.stringify(rows));
    onSaved?.();
    return true;
  };
  // El «Guardar» del diálogo guarda los % solo si se han cambiado aquí.
  if (saveRef) saveRef.current = () => (JSON.stringify(rows) === initial ? true : save());

  return (
    <div className="weights">
      <table className="weights-table">
        <thead><tr><th>Cuenta</th><th>Qué</th><th>%</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} className={r.on ? '' : 'off'}>
              <td><input type="checkbox" checked={r.on} aria-label={`«${r.name}» cuenta para la nota`}
                onChange={(e) => upd(i, { on: e.target.checked, pct: e.target.checked && !r.pct ? show(Math.max(0, 100 - sum)) || '' : r.pct })} /></td>
              <td>{KIND_ICON[r.kind]} {r.name}</td>
              <td><input className="num-in" inputMode="decimal" disabled={!r.on} value={r.on ? r.pct : ''} aria-label={`Porcentaje de «${r.name}»`}
                onChange={(e) => upd(i, { pct: e.target.value })} /> %</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td /><td>Total</td><td className={ok ? 'good' : 'bad'}>{show(sum)} % {ok ? '✓' : ''}</td></tr></tfoot>
      </table>
      <div className="row wrap">
        <button className="primary" onClick={save}>Guardar porcentajes</button>
        <button disabled={!on.length} onClick={() => spread(scaleTo100(on.map(() => 1)))}>A partes iguales</button>
        <button disabled={!on.length || ok || !sum} onClick={() => spread(scaleTo100(on.map((r) => num(r.pct) || 0)))}>Ajustar para que sumen 100</button>
        {saved && <span className="hint">{saved}</span>}
      </div>
      <small className="hint">Lo que no está marcado se queda en la tabla pero no cuenta para la nota.</small>
    </div>
  );
}
