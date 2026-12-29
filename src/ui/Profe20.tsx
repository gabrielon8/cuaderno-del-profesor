import { useEffect, useMemo, useState } from 'react';
import { p20Home, p20Match, p20Of, p20Search, p20Topics, type P20Topic, type RawTopic } from '../model/profe20';
import type { Doc, SessionLink } from '../model/types';
import { Modal } from './Modal';

let index: Record<string, RawTopic[]> | null = null;

/** Botón «📚 Profe 2.0» de una clase: abre su tema, su examen o lo deja añadido a la clase. */
export function Profe20Button({ doc, notebookId, text, links, onAdd, small }: {
  doc: Doc; notebookId?: string; text: string; links: SessionLink[]; onAdd: (l: SessionLink) => void; small?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={small ? 'small' : ''} onClick={() => setOpen(true)}>📚 Profe 2.0</button>
    {open && <Picker doc={doc} notebookId={notebookId} text={text} links={links} onAdd={onAdd} onClose={() => setOpen(false)} />}
  </>;
}

function Picker({ doc, notebookId, text, links, onAdd, onClose }: {
  doc: Doc; notebookId?: string; text: string; links: SessionLink[]; onAdd: (l: SessionLink) => void; onClose: () => void;
}) {
  const me = p20Of(doc, notebookId);
  const [idx, setIdx] = useState(index);
  const [course, setCourse] = useState(me.course ?? 3);
  const [q, setQ] = useState('');
  useEffect(() => { if (!index) import('../model/profe20.json').then((m) => { index = m.default as unknown as Record<string, RawTopic[]>; setIdx(index); }); }, []);
  const topics = useMemo(() => (idx && me.subject ? p20Topics(idx, me.subject, course) : []), [idx, me.subject, course]);
  const hits = q.trim() ? [] : p20Match(topics, text);
  const list = q.trim() ? p20Search(topics, q) : topics;
  const blocks = [...new Set(list.map((t) => t.block))];
  const row = (t: P20Topic) => {
    const has = links.some((l) => l.url === t.url);
    return (
      <li key={t.url}>
        <a className="p20-t" href={t.url} target="_blank" rel="noopener noreferrer"><b>{t.title}</b><small>{t.desc}</small></a>
        <a className="p20-x" href={t.exam} target="_blank" rel="noopener noreferrer">📝 Examen</a>
        <button className="small" disabled={has} onClick={() => onAdd({ url: t.url, title: `📚 ${t.title}` })}>{has ? '✓ En la clase' : '＋ A la clase'}</button>
      </li>
    );
  };
  return (
    <Modal wide title="📚 Profe 2.0" onClose={onClose} actions={<>
      <a href={p20Home(me.subject, course)} target="_blank" rel="noopener noreferrer">Abrir la web ↗</a>
      <span className="spacer" />
      <button onClick={onClose}>Cerrar</button>
    </>}>
      {!me.subject ? <p className="hint">Esta clase no es de Lengua, Matemáticas, Inglés, Naturales ni Sociales. Puedes abrir la web entera abajo.</p> : <>
        <div className="row wrap">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar tema: tablas, verbos, mapas…" aria-label="Buscar tema" style={{ flex: 1, minWidth: 160 }} />
          <select value={course} onChange={(e) => setCourse(Number(e.target.value))} aria-label="Curso">{[1, 2, 3, 4, 5, 6].map((c) => <option key={c} value={c}>{c}.º</option>)}</select>
        </div>
        {!idx && <p className="hint">Cargando temas…</p>}
        {hits.length > 0 && <><h4>Para esta clase</h4><ul className="p20 best">{hits.map(row)}</ul></>}
        {blocks.map((b) => <div key={b}><h4>{b}</h4><ul className="p20">{list.filter((t) => t.block === b).map(row)}</ul></div>)}
        {idx && q.trim() && !list.length && <p className="hint">Nada con «{q}» en {course}.º. Prueba con otra palabra u otro curso.</p>}
      </>}
    </Modal>
  );
}
