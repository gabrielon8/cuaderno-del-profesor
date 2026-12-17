import { useState } from 'react';
import { allNotebookIds, BAND_PRESETS, bandsOf, DEFAULT_BANDS, normalizeBands, setBands } from '../model/colors';
import { updateNotebook } from '../model/actions';
import type { ColorBand, Notebook } from '../model/types';
import { Modal, PromptModal } from './Modal';
import { useStore } from '../model/store';
import { colorTemplates, removeTemplate, saveTemplate } from '../model/templates';
import { ask, notify } from './dialogs';

const show = (n: number) => String(n).replace('.', ',');
const SWATCHES = ['#fde2e2', '#ffe8cc', '#fff4b8', '#d8f0da', '#dbe8fb', '#ede1f7', '#f1f1f1'];

/** Leyenda pequeña de los colores del cuaderno. */
export function BandLegend({ nb }: { nb: Notebook }) {
  const bands = bandsOf(nb);
  if (!bands) return null;
  const sorted = [...bands].sort((a, b) => a.from - b.from);
  return (
    <span className="band-legend">
      {sorted.map((b, i) => (
        <span key={i} className="band-chip" style={{ background: b.bg || 'transparent' }}>
          {b.label || `${show(b.from)}–${i + 1 < sorted.length ? show(sorted[i + 1].from) : '10'}`}
        </span>
      ))}
    </span>
  );
}

/** Elegir los tramos de color de las notas de un cuaderno. */
export function ColorBandsModal({ nb, onClose }: { nb: Notebook; onClose: () => void }) {
  const [on, setOn] = useState(nb.gradeColors !== false);
  const [bands, setBandsState] = useState<ColorBand[]>(() => [...(nb.colorBands?.length ? nb.colorBands : DEFAULT_BANDS)].sort((a, b) => a.from - b.from));
  const [fromText, setFromText] = useState<string[]>(() => bands.map((b) => show(b.from)));
  const set = (list: ColorBand[]) => { setBandsState(list); setFromText(list.map((b) => show(b.from))); };
  const upd = (i: number, p: Partial<ColorBand>) => setBandsState(bands.map((b, j) => (j === i ? { ...b, ...p } : b)));
  const { doc } = useStore();
  const mine = colorTemplates(doc);
  const [naming, setNaming] = useState(false);
  const result = () => normalizeBands(bands.map((b, i) => ({ ...b, from: parseFloat((fromText[i] ?? '').replace(',', '.')) })));

  const save = (all: boolean) => {
    if (!on) { updateNotebook(nb.id, { gradeColors: false }); return onClose(); }
    const r = result();
    if (!r.length) return;
    setBands(all ? allNotebookIds() : [nb.id], r);
    onClose();
  };

  return (
    <Modal wide title={`Colores de las notas · ${nb.subject}`} onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button disabled={!on} onClick={() => ask('¿Poner estos colores en todos tus cuadernos?').then((ok) => ok && save(true))}>Usar en todos mis cuadernos</button>
      <button className="primary" onClick={() => save(false)}>Guardar</button>
    </>}>
      <label className="check"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Colorear las notas</label>
      {on && <>
        <div className="field"><span>Empezar con</span>
          <div className="row wrap">
            {BAND_PRESETS.map((p) => <button key={p.name} onClick={() => set(p.bands)}>{p.name}</button>)}
          </div>
        </div>
        <div className="field"><span>Mis plantillas de colores</span>
          <div className="row wrap">
            {mine.map((t) => (
              <span key={t.id} className="tpl-chip">
                <button onClick={() => set([...t.bands!].sort((a, b) => a.from - b.from))} title="Usar estos colores">{t.name}</button>
                <button className="small" aria-label={`Borrar la plantilla ${t.name}`} onClick={() => ask(`¿Borrar la plantilla «${t.name}»?`).then((ok) => ok && removeTemplate(t.id))}>✕</button>
              </span>
            ))}
            {!mine.length && <small>Todavía no has guardado ninguna.</small>}
            <button onClick={() => setNaming(true)}>💾 Guardar estos colores como plantilla…</button>
          </div>
        </div>
        <table className="weights-table">
          <thead><tr><th>Desde la nota</th><th>Hasta</th><th>Color</th><th>Nombre (opcional)</th><th /></tr></thead>
          <tbody>
            {bands.map((b, i) => (
              <tr key={i}>
                <td><input className="num-in" inputMode="decimal" value={fromText[i] ?? ''} disabled={i === 0} aria-label="Desde"
                  onChange={(e) => setFromText(fromText.map((t, j) => (j === i ? e.target.value : t)))} /></td>
                <td>{i + 1 < bands.length ? `menos de ${fromText[i + 1]}` : '10'}</td>
                <td>
                  <div className="row">
                    {SWATCHES.map((c) => <button key={c} className={`swatch-btn${b.bg === c ? ' on' : ''}`} style={{ background: c }} aria-label={`Color ${c}`} onClick={() => upd(i, { bg: c })} />)}
                    <input type="color" value={b.bg || '#ffffff'} title="Otro color" onChange={(e) => upd(i, { bg: e.target.value })} />
                    <button className="small" title="Sin color" onClick={() => upd(i, { bg: '' })}>Sin color</button>
                  </div>
                </td>
                <td><input value={b.label ?? ''} placeholder="p. ej. Aprobado" onChange={(e) => upd(i, { label: e.target.value || undefined })} /></td>
                <td>{i > 0 && <button className="small" onClick={() => { setBandsState(bands.filter((_, j) => j !== i)); setFromText(fromText.filter((_, j) => j !== i)); }}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row"><button onClick={() => {
          const last = parseFloat((fromText[fromText.length - 1] ?? '0').replace(',', '.')) || 0;
          setBandsState([...bands, { from: Math.min(10, last + 1), bg: '#dbe8fb' }]); setFromText([...fromText, show(Math.min(10, last + 1))]);
        }}>+ Tramo</button></div>
        <small className="hint">Cada color va desde su nota hasta la del tramo siguiente. Por ejemplo «8» incluye 8,0 y todo lo que sea mayor. Las notas sobre otra escala (sobre 8 preguntas, sumas) se colorean según su equivalente sobre 10. La junta de evaluación sigue usando Insuficiente → Sobresaliente.</small>
      </>}
      {naming && <PromptModal title="Guardar plantilla de colores" label="Nombre de la plantilla" initial="" okLabel="Guardar"
        onClose={() => setNaming(false)}
        onOk={(name) => {
          if (!name.trim()) return;
          saveTemplate({ name, scope: 'colors', nodes: [], bands: result() });
          notify(`Guardada «${name.trim()}». La tienes en «Elegir colores…» de cualquier cuaderno.`);
        }} />}
    </Modal>
  );
}
