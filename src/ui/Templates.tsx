import { useState } from 'react';
import { childrenOf } from '../model/grading';
import {
  applyTemplate, countNodes, fixWeights, removeTemplate, renameTemplate, saveTemplate, templateFromFolder, templateFromTerm,
  templatesFor, termHasGrades, weightIssues,
} from '../model/templates';
import type { Doc, Notebook, Template, TemplateNode } from '../model/types';
import { ask, notify } from './dialogs';
import { Modal, PromptModal } from './Modal';

const summary = (ns: TemplateNode[]) => {
  const c = countNodes(ns);
  return [c.folders && `${c.folders} carpeta(s)`, c.categories && `${c.categories} categoría(s)`, c.columns && `${c.columns} columna(s)`].filter(Boolean).join(', ') || 'vacía';
};

/** Lo que tiene un tema de la plantilla: «Trabajo 10 % · Exámenes 50 % …». */
function TopicLine({ n }: { n?: TemplateNode }) {
  const ch = n?.children ?? [];
  const sum = ch.reduce((a, x) => a + x.weight, 0) || 1;
  return <small className="hint">{ch.map((x) => `${x.name} ${Math.round((x.weight / sum) * 100)} %`).join(' · ') || 'sin categorías'}</small>;
}

/** Aviso encima de la tabla cuando unos pesos parecen porcentajes pero no suman 100. */
export function WeightWarnings({ doc, termId }: { doc: Doc; termId: string }) {
  const issues = weightIssues(doc, termId);
  if (!issues.length) return null;
  return (
    <div className="warn-box">
      {issues.map((i) => (
        <div key={i.parentId ?? 'top'} className="row wrap">
          <span>⚠ Los pesos de <b>{i.label}</b> suman <b>{String(i.sum).replace('.', ',')} %</b>, no 100 % ({i.children.map((c) => `${c.name} ${c.weight}`).join(', ')}).
            La nota se calcula igual en proporción, pero quizá falta o sobra algo.</span>
          <button className="small" onClick={() => fixWeights(i)}>Repartir para que sumen 100</button>
        </div>
      ))}
    </div>
  );
}

export function TemplatesModal({ doc, nb, termId, onClose }: { doc: Doc; nb: Notebook; termId: string; onClose: () => void }) {
  const term = doc.terms[termId];
  const all = templatesFor(doc, nb.subject);
  const topics = all.filter((t) => t.scope === 'topic');
  const terms = all.filter((t) => t.scope === 'term');
  const [topicId, setTopicId] = useState(topics[0]?.id ?? '');
  const [count, setCount] = useState('1');
  const [termTplId, setTermTplId] = useState(terms[0]?.id ?? '');
  const [replace, setReplace] = useState(false);
  const folders = childrenOf(doc, termId, null).filter((n) => n.kind === 'folder');
  const [source, setSource] = useState<string>(folders[0]?.id ?? 'term');
  const [clean, setClean] = useState(true);
  const [columns, setColumns] = useState(true);
  const [naming, setNaming] = useState<null | { nodes: TemplateNode[]; scope: Template['scope'] }>(null);
  const [renaming, setRenaming] = useState<Template | null>(null);
  const saved = all.filter((t) => !t.id.startsWith('builtin:'));

  const preview = source === 'term' ? templateFromTerm(doc, termId, { clean, columns }) : source ? templateFromFolder(doc, source, { clean, columns }) : [];
  const topicTpl = topics.find((t) => t.id === topicId);

  const applyTerm = async () => {
    const t = terms.find((x) => x.id === termTplId);
    if (!t) return;
    if (replace) {
      const g = termHasGrades(doc, termId);
      if (!(await ask(`Se borrará todo lo que hay en «${term.name}»${g ? `, incluidas ${g} nota(s)` : ''}, y se pondrá la plantilla «${t.name}». Se puede deshacer con ↶. ¿Seguir?`))) return;
    }
    applyTemplate(t, termId, { replace });
    onClose();
    notify(`Plantilla «${t.name}» aplicada en «${term.name}».`);
  };

  return (
    <Modal wide title={`Plantillas · ${nb.subject} · ${term?.name}`} onClose={onClose}>
      <fieldset className="field">
        <legend>Añadir temas desde una plantilla</legend>
        <div className="row wrap">
          <select value={topicId} onChange={(e) => setTopicId(e.target.value)}>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <label className="inline">¿Cuántos? <input type="number" min={1} max={12} value={count} onChange={(e) => setCount(e.target.value)} /></label>
          <button className="primary" disabled={!topicTpl} onClick={() => {
            const n = applyTemplate(topicTpl!, termId, { count: Math.max(1, Math.min(12, parseInt(count) || 1)) });
            onClose(); notify(`Añadido(s) ${n} tema(s) a «${term.name}», numerados a continuación de los que había.`);
          }}>Añadir</button>
        </div>
        {topicTpl && <><TopicLine n={topicTpl.nodes[0]} /><br /><small className="hint">Contiene: {summary(topicTpl.nodes)}. Sin notas.</small></>}
      </fieldset>

      {!!terms.length && <fieldset className="field">
        <legend>Poner una plantilla de pestaña completa</legend>
        <div className="row wrap">
          <select value={termTplId} onChange={(e) => setTermTplId(e.target.value)}>
            {terms.map((t) => <option key={t.id} value={t.id}>{t.name} ({summary(t.nodes)})</option>)}
          </select>
          <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Sustituir lo que hay ahora</label>
          <button onClick={() => void applyTerm()}>Aplicar</button>
        </div>
      </fieldset>}

      <fieldset className="field">
        <legend>Guardar como plantilla (limpia, sin notas)</legend>
        <div className="row wrap">
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            {folders.map((f) => <option key={f.id} value={f.id}>Un tema: «{f.name}»</option>)}
            <option value="term">Toda la pestaña «{term?.name}»</option>
          </select>
          <label className="check"><input type="checkbox" checked={columns} onChange={(e) => setColumns(e.target.checked)} /> Con las columnas</label>
          {columns && <label className="check"><input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} /> Quitar carpetas y categorías vacías</label>}
          <button disabled={!preview.length} onClick={() => setNaming({ nodes: preview, scope: source === 'term' ? 'term' : 'topic' })}>Guardar…</button>
        </div>
        <small className="hint">Se guardará: {summary(preview)}. Nombres, pesos, tipo de cálculo, «sobre N», rúbricas y criterios; nunca notas ni comentarios.</small>
      </fieldset>

      {!!saved.length && <fieldset className="field">
        <legend>Mis plantillas</legend>
        <ul className="sf-list">
          {saved.map((t) => (
            <li key={t.id}>
              <div className="grow"><b>{t.name}</b> <small className="hint">{t.scope === 'topic' ? 'tema' : 'pestaña'}{t.subject ? ` · ${t.subject}` : ''} · {summary(t.nodes)}</small>
                {t.scope === 'topic' && <div><TopicLine n={t.nodes[0]} /></div>}</div>
              <button className="small" onClick={() => setRenaming(t)}>Renombrar</button>
              <button className="small" onClick={() => ask(`¿Borrar la plantilla «${t.name}»? Lo creado con ella no cambia.`).then((ok) => ok && removeTemplate(t.id))}>✕</button>
            </li>
          ))}
        </ul>
      </fieldset>}

      {naming && <PromptModal title="Nombre de la plantilla" label="Por ejemplo «Tema de Mates (10-50-10-30)»"
        initial={naming.scope === 'topic' ? `Tema de ${nb.subject}` : `${term?.name} de ${nb.subject}`}
        onClose={() => setNaming(null)} okLabel="Guardar"
        onOk={(name) => { if (!name.trim()) return; saveTemplate({ name, scope: naming.scope, subject: nb.subject, nodes: naming.nodes }); notify(`Plantilla «${name.trim()}» guardada. Puedes usarla en cualquier trimestre o cuaderno de ${nb.subject}, y en los nuevos.`); }} />}
      {renaming && <PromptModal title="Renombrar plantilla" initial={renaming.name} onClose={() => setRenaming(null)} onOk={(n) => n.trim() && renameTemplate(renaming.id, n)} />}
    </Modal>
  );
}
