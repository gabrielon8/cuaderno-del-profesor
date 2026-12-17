import { applyTemplate, templateFromTerm } from '../model/templates';
import { useState } from 'react';
import { BandLegend, ColorBandsModal } from './ColorBands';
import {
  addTerm, removeGroup, removeNotebook, removeTerm, renameGroup, updateNotebook, updateTerm,
} from '../model/actions';
import { live } from '../model/grading';
import type { Doc, Group, Notebook } from '../model/types';
import { ask, notify } from './dialogs';
import { Modal } from './Modal';
import { CurriculumFields } from './Curriculum';
import { notebookColor, PALETTE } from './Planner';

/** Ajustes de un cuaderno: nombre, redondeo, pestañas y copiar estructura. */
export function NotebookSettings({ doc, nb, onClose, onDeleted }: { doc: Doc; nb: Notebook; onClose: () => void; onDeleted: () => void }) {
  const terms = live(doc.terms).filter((t) => t.notebookId === nb.id).sort((a, b) => a.order - b.order);
  const [colors, setColors] = useState(false);
  const [subject, setSubject] = useState(nb.subject);
  const [from, setFrom] = useState(terms[0]?.id ?? '');
  const [to, setTo] = useState(terms[1]?.id ?? '');
  return (
    <Modal title={`Ajustes · ${nb.subject}`} onClose={onClose} actions={<>
      <button className="danger" onClick={() => ask(`¿Borrar el cuaderno de ${nb.subject} con todas sus notas? Se puede deshacer.`)
        .then((ok) => { if (ok) { removeNotebook(nb.id); onDeleted(); } })}>Borrar cuaderno</button>
      <span className="spacer" />
      <button className="primary" onClick={onClose}>Hecho</button>
    </>}>
      <label className="field"><span>Asignatura</span>
        <input value={subject} onChange={(e) => setSubject(e.target.value)}
          onBlur={() => subject.trim() && subject.trim() !== nb.subject && updateNotebook(nb.id, { subject: subject.trim() })} />
      </label>
      <fieldset className="field"><legend>Color de {nb.subject}</legend>
        <div className="row wrap">
          {PALETTE.map((c) => (
            <button key={c} className={`swatch-btn${(notebookColor(doc, nb.id) === c) ? ' on' : ''}`} style={{ background: c }}
              title={c} aria-label={`Color ${c}`} onClick={() => updateNotebook(nb.id, { color: c })} />
          ))}
          <input type="color" value={notebookColor(doc, nb.id) ?? '#dbeafe'} title="Otro color" onChange={(e) => updateNotebook(nb.id, { color: e.target.value })} />
        </div>
        <small className="hint">Se ve en el menú, en la cabecera del cuaderno, en el horario, en el planificador y en «Hoy». Mejor un color claro.</small>
      </fieldset>
      <div className="field"><span>Colores de las notas</span>
        <div className="row wrap"><BandLegend nb={nb} />{nb.gradeColors === false && <small>Apagados</small>}<button onClick={() => setColors(true)}>Elegir colores…</button></div>
      </div>
      {colors && <ColorBandsModal nb={nb} onClose={() => setColors(false)} />}
      <label className="field"><span>Redondeo de la nota final</span>
        <select value={nb.rounding} onChange={(e) => updateNotebook(nb.id, { rounding: e.target.value as Notebook['rounding'] })}>
          <option value="half-up">Al más cercano (4,5 → 5; 4,49 → 4)</option>
          <option value="floor">Truncar (4,9 → 4)</option>
        </select>
      </label>

      <CurriculumFields doc={doc} nb={nb} onChange={(p) => updateNotebook(nb.id, p)} />

      <fieldset className="field">
        <legend>Pestañas</legend>
        {terms.map((t) => (
          <div className="row" key={t.id}>
            <input defaultValue={t.name} aria-label="Nombre de la pestaña"
              onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== t.name && updateTerm(t.id, { name: e.target.value.trim() })} />
            <button className="danger" title="Borrar pestaña" onClick={() =>
              ask(`¿Borrar la pestaña «${t.name}» con todas sus columnas y notas? Se puede deshacer.`).then((ok) => ok && removeTerm(t.id))}>✕</button>
          </div>
        ))}
        <button onClick={() => addTerm(nb.id, `Pestaña ${terms.length + 1}`)}>+ Pestaña</button>
        <small>Por ejemplo «Evaluación final» o «Recuperación». El peso de cada trimestre en la nota final se cambia en la pestaña «Final».</small>
      </fieldset>

      {terms.length > 1 && <fieldset className="field">
        <legend>Copiar la estructura de una pestaña a otra (sin notas ni carpetas vacías)</legend>
        <div className="row wrap">
          <select value={from} onChange={(e) => setFrom(e.target.value)}>{terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          →
          <select value={to} onChange={(e) => setTo(e.target.value)}>{terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <button disabled={!from || !to || from === to} onClick={() => {
            applyTemplate({ name: 'copia', scope: 'term', nodes: templateFromTerm(doc, from, { clean: true }) }, to);
            notify(`Copiadas las carpetas y columnas de «${doc.terms[from].name}» al final de «${doc.terms[to].name}».`);
          }}>Copiar</button>
        </div>
      </fieldset>}
    </Modal>
  );
}

export function GroupSettings({ g, onClose, onDeleted }: { g: Group; onClose: () => void; onDeleted: () => void }) {
  const [name, setName] = useState(g.name);
  return (
    <Modal title={`Grupo ${g.name}`} onClose={onClose} actions={<>
      <button className="danger" onClick={() => ask(`¿Borrar el grupo ${g.name} con sus alumnos, cuadernos, notas y asistencia? Se puede deshacer.`)
        .then((ok) => { if (ok) { removeGroup(g.id); onDeleted(); } })}>Borrar grupo</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => { if (name.trim()) renameGroup(g.id, name.trim()); onClose(); }}>Guardar</button>
    </>}>
      <label className="field"><span>Nombre del grupo</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
    </Modal>
  );
}
