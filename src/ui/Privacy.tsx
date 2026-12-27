import { useState } from 'react';
import { setAttendance } from '../model/actions';
import { notebookLabel } from '../model/export';
import { childrenOf, courseValue, fmt, live, nodeValue, termValue } from '../model/grading';
import { photoIdOf } from '../model/photos';
import { addDays, isDayOff, longDate, notebookAt, periodsOf, sessionAt, slotAt, weekday } from '../model/planner';
import type { AttendanceStatus, Doc, Node, Student } from '../model/types';
import { today } from './Attendance';
import { DialogHost } from './dialogs';
import { PRIVACY_MODES, setPrivacy, usePrivacy, type PrivacyMode } from './privacyState';
import { FileViewerHost } from './FileViewer';
import { Modal } from './Modal';
import { PhotoHost, PhotoStrip } from './Photos';
import { notebookColor } from './Planner';
import { SessionLinkA } from './Resources';
import { RandomPicker, Teams } from './Seating';

// Modo privacidad, para abrir la app delante de los alumnos. No tapa la app normal: pinta una
// pantalla aparte que solo contiene lo que pueden ver. Así, lo que se añada a la app en el futuro
// no se escapa por olvido. Se recuerda en este dispositivo (si se recarga en clase, sigue puesto).

function Modes({ cur, onPick }: { cur?: PrivacyMode; onPick: (m: PrivacyMode) => void }) {
  return <div className="pv-modes">{PRIVACY_MODES.map((m) => (
    <button key={m.k} className={m.k === cur ? 'primary' : ''} onClick={() => onPick(m.k)}><b>{m.label}</b><small>{m.help}</small></button>))}</div>;
}

export function PrivacyButton() {
  const [open, setOpen] = useState(false);
  const cur = usePrivacy();
  // Con las notas borrosas, el mismo botón las vuelve a enseñar.
  if (cur === 'blur') return <button className="pv-exit" title="Quitar el modo privacidad y volver a ver las notas" onClick={() => setPrivacy(null)}>👁 Ver notas</button>;
  return <>
    <button className="icon" title="Modo privacidad: abrir el cuaderno delante de los alumnos" aria-label="Modo privacidad" onClick={() => setOpen(true)}>🙈</button>
    {open && <Modal title="🙈 Modo privacidad" onClose={() => setOpen(false)} actions={<button onClick={() => setOpen(false)}>Cancelar</button>}>
      <p>Elige qué se ve en la pantalla. Se quita con el botón de arriba a la derecha.</p>
      <Modes onPick={(m) => { setOpen(false); setPrivacy(m); }} />
    </Modal>}
  </>;
}

const first = (s: Student) => s.firstName.trim().split(/\s+/)[0] ?? '';
const shortName = (s: Student) => `${s.num ? `${s.num}. ` : ''}${first(s)} ${(s.lastName.trim().replace(/^((de|del|la|las|los|el|y)\s+)+/i, '')[0] ?? '').toUpperCase()}.`;
const studentsOf = (doc: Doc, gid: string) => live(doc.students).filter((s) => s.groupId === gid).sort((a, b) => a.order - b.order);
const byOrder = <T extends { order: number }>(l: T[]) => [...l].sort((a, b) => a.order - b.order);

export function PrivateShell({ doc, mode: m }: { doc: Doc; mode: PrivacyMode }) {
  const [tab, setTab] = useState<'clase' | 'cuaderno' | 'lista'>('clase');
  const [change, setChange] = useState(false);
  const groups = byOrder(live(doc.groups));
  const [gid, setGid] = useState('');
  const g = groups.find((x) => x.id === gid) ?? groups[0];
  const [tool, setTool] = useState<null | 'azar' | 'equipos'>(null);
  const t = m === 'notas' ? tab : 'clase';
  const groupPicker = groups.length > 1 && <select aria-label="Grupo" value={g?.id} onChange={(e) => setGid(e.target.value)}>{groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>;
  return (
    <div className="app">
      <header className="top">
        <h1>{PRIVACY_MODES.find((x) => x.k === m)!.label}</h1>
        <span className="spacer" />
        <button onClick={() => setChange(true)}>Cambiar</button>
        <button onClick={() => setPrivacy(null)}>Salir</button>
      </header>
      <main className="content">
        {m === 'notas' && <div className="tabs">
          {([['clase', 'Clase'], ['cuaderno', 'Cuaderno'], ['lista', 'Pasar lista']] as const).map(([k, l]) => <button key={k} className={t === k ? 'tab on' : 'tab'} onClick={() => setTab(k)}>{l}</button>)}
        </div>}
        <div className="panel panel-wide">
          {m === 'alumno' ? (g ? <><div className="row">{groupPicker}</div><OneStudent key={g.id} doc={doc} gid={g.id} /></> : <p>No hay grupos.</p>)
            : t === 'clase' ? <>
              <ClassToday doc={doc} />
              {g && <div className="row wrap">{groupPicker}<button onClick={() => setTool('azar')}>🎲 Alumno al azar</button><button onClick={() => setTool('equipos')}>👥 Equipos</button></div>}
            </>
            : !g ? <p>No hay grupos.</p>
            : <><div className="row">{groupPicker}</div>{t === 'lista' ? <SimpleList doc={doc} gid={g.id} /> : <Masked key={g.id} doc={doc} gid={g.id} />}</>}
        </div>
      </main>
      {tool === 'azar' && g && <RandomPicker simple doc={doc} groupId={g.id} onClose={() => setTool(null)} />}
      {tool === 'equipos' && g && <Teams simple doc={doc} groupId={g.id} onClose={() => setTool(null)} />}
      {change && <Modal title="Cambiar lo que se ve" onClose={() => setChange(false)} actions={<button onClick={() => setChange(false)}>Cancelar</button>}>
        <Modes cur={m} onPick={(k) => { setChange(false); setPrivacy(k); }} />
      </Modal>}
      <PhotoHost /><FileViewerHost /><DialogHost />
    </div>
  );
}

const now = () => { const n = new Date(); return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`; };

/** Las clases del día para proyectar. Ni el diario ni lo previsto (pueden llevar notas del maestro). */
function ClassToday({ doc }: { doc: Doc }) {
  const [date, setDate] = useState(today());
  const list = isDayOff(doc, date) ? [] : periodsOf(doc).filter((p) => !p.label).map((p) => {
    const nb = notebookAt(doc, date, p.id);
    return { p, nb, label: nb ? notebookLabel(doc, nb) : slotAt(doc, weekday(date), p.id)?.text, s: sessionAt(doc, date, p.id) };
  }).filter((x) => x.label);
  const isNow = (x: (typeof list)[number]) => date === today() && x.p.start <= now() && now() < x.p.end;
  const [pick, setPick] = useState<string | null>(null);
  const cur = list.find((x) => x.p.id === pick) ?? list.find(isNow) ?? list[0];
  const links = cur?.s?.links ?? [];
  return <>
    <div className="row wrap">
      <button aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}>◀</button><b>{longDate(date)}</b>
      <button aria-label="Día siguiente" onClick={() => setDate(addDays(date, 1))}>▶</button>
    </div>
    {!cur ? <p>No hay clases este día.</p> : <>
      <div className="row wrap">{list.map((x) => <button key={x.p.id} className={x === cur ? 'primary' : ''} onClick={() => setPick(x.p.id)}>{x.p.start} · {x.label}</button>)}</div>
      <div className="pv-class"><div className="card" style={{ borderLeftColor: notebookColor(doc, cur.nb) }}>
        <h2>{cur.label}</h2>
        {cur.s?.title && <p><b>{cur.s.title}</b></p>}
        <PhotoStrip big links={links} />
        {links.some((l) => !photoIdOf(l)) && <p className="p-links">{links.filter((l) => !photoIdOf(l)).map((l, i) => <SessionLinkA key={i} l={l} />)}</p>}
        {cur.s?.homework && <p>📝 Deberes: {cur.s.homework}</p>}
        {!cur.s?.title && !links.length && !cur.s?.homework && <p className="hint">Esta clase no tiene fotos ni enlaces. Se añaden en el Planificador.</p>}
      </div></div>
    </>}
  </>;
}

const STATUS: [AttendanceStatus, string][] = [['P', 'Presente'], ['F', 'Falta'], ['R', 'Retraso']];
function SimpleList({ doc, gid }: { doc: Doc; gid: string }) {
  const d = today();
  return <table className="list attendance"><thead><tr><th>Alumno</th><th>Hoy</th></tr></thead><tbody>{studentsOf(doc, gid).map((s) => {
    const a = doc.attendance[`${gid}|${d}|${s.id}`];
    const st = a && !a._del ? a.status : null;
    return <tr key={s.id}><td>{shortName(s)}</td><td><div className="att-btns">{STATUS.map(([k, l]) => {
      const on = st === k || (k === 'F' && st === 'FJ');
      return <button key={k} title={l} className={`att att-${k}${on ? ' on' : ''}`} onClick={() => { if (st !== 'FJ' || k !== 'F') setAttendance(gid, d, s.id, on ? null : k); }}>{k}</button>;
    })}</div></td></tr>;
  })}</tbody></table>;
}

function useNotebook(doc: Doc, gid: string) {
  const nbs = byOrder(live(doc.notebooks).filter((n) => n.groupId === gid));
  const [nbId, setNb] = useState('');
  const nb = nbs.find((n) => n.id === nbId) ?? nbs[0];
  const terms = nb ? byOrder(live(doc.terms).filter((t) => t.notebookId === nb.id)) : [];
  const [termId, setTerm] = useState('');
  const term = terms.find((t) => t.id === termId) ?? terms[0];
  const pickers = <>
    <select aria-label="Asignatura" value={nb?.id} onChange={(e) => setNb(e.target.value)}>{nbs.map((n) => <option key={n.id} value={n.id}>{n.subject}</option>)}</select>
    <select aria-label="Trimestre" value={term?.id} onChange={(e) => setTerm(e.target.value)}>{terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
  </>;
  return { nb, term, pickers };
}

/** El cuaderno con todas las casillas tapadas: ni notas, ni colores, ni quién no tiene nota. */
function Masked({ doc, gid }: { doc: Doc; gid: string }) {
  const { term, pickers } = useNotebook(doc, gid);
  const cols: { n: Node; top: string }[] = [];
  const walk = (parent: string | null, top: string) => { for (const n of childrenOf(doc, term.id, parent)) if (n.kind === 'column') cols.push({ n, top }); else walk(n.id, top || n.name); };
  if (term) walk(null, '');
  return <><div className="row">{pickers}</div>
    <div className="grid-wrap"><table className="grid"><thead><tr><th className="sticky-col name-head">Alumno</th>{cols.map((c) => <th key={c.n.id}><div className="h-weight">{c.top}</div><div className="h-name">{c.n.name}</div></th>)}</tr></thead>
      <tbody>{studentsOf(doc, gid).map((s) => <tr key={s.id}><th className="sticky-col name-cell">{shortName(s)}</th>{cols.map((c) => <td key={c.n.id} className="pv-dot">•</td>)}</tr>)}</tbody></table></div></>;
}

function OneStudent({ doc, gid }: { doc: Doc; gid: string }) {
  const { nb, term, pickers } = useNotebook(doc, gid);
  const [sid, setSid] = useState('');
  const s = studentsOf(doc, gid).find((x) => x.id === sid);
  const rows: { n: Node; depth: number; v: number | null }[] = [];
  const walk = (parent: string | null, depth: number) => { for (const n of childrenOf(doc, term!.id, parent)) {
    const v = nodeValue(doc, n, s!.id);
    if (v === null) continue;
    rows.push({ n, depth, v }); if (n.kind !== 'column') walk(n.id, depth + 1);
  } };
  if (s && term) walk(null, 0);
  return <>
    <div className="row wrap"><select aria-label="Alumno" value={sid} onChange={(e) => setSid(e.target.value)}><option value="">Elige alumno…</option>{studentsOf(doc, gid).map((x) => <option key={x.id} value={x.id}>{shortName(x)}</option>)}</select>{pickers}</div>
    {!s ? <p className="hint">Elige un alumno: solo se verán sus notas.</p> : nb && term && <>
      <h2>{first(s)} · {nb.subject}</h2>
      <table className="list"><tbody>
        {rows.map(({ n, depth, v }) => <tr key={n.id}><td style={{ paddingLeft: 8 + depth * 18 }}>{n.kind === 'column' ? n.name : <b>{n.name}</b>}</td><td>{fmt(v)}</td></tr>)}
        {!rows.length && <tr><td>Todavía no tiene notas en este trimestre.</td></tr>}
        <tr><td><b>Nota de {term.name}</b></td><td><b>{fmt(termValue(doc, term.id, s.id))}</b></td></tr>
        <tr><td>Nota del curso hasta ahora</td><td>{fmt(courseValue(doc, nb.id, s.id))}</td></tr>
      </tbody></table></>}
  </>;
}
