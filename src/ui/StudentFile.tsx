import { useEffect, useState, useSyncExternalStore } from 'react';
import { exportStudentPdf } from '../model/export';
import { fmt, live } from '../model/grading';
import { addAnnotation, ANNOTATION_KINDS, removeAnnotation, studentFile, updateAnnotation } from '../model/student';
import { useStore } from '../model/store';
import type { Annotation, Contact, Student } from '../model/types';
import { transact } from '../model/store';
import { today } from './Attendance';
import { ask } from './dialogs';
import { CalChip } from './Junta';
import { Modal } from './Modal';
import { eventTime, kindInfo } from '../model/calendar';

// Ficha del alumno: se abre desde cualquier sitio con openStudent(id).
let current: { id: string; notebookId?: string } | null = null;
const subs = new Set<() => void>();
export function openStudent(id: string, notebookId?: string) { current = { id, notebookId }; subs.forEach((s) => s()); }
const close = () => { current = null; subs.forEach((s) => s()); };

export function StudentFileHost() {
  const cur = useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => current);
  if (!cur) return null;
  return <StudentFileModal id={cur.id} notebookId={cur.notebookId} />;
}

const STATUS: Record<string, string> = { F: 'Falta', FJ: 'Falta justificada', R: 'Retraso' };
const dmy = (d: string) => d.split('-').reverse().join('/');

function StudentFileModal({ id, notebookId }: { id: string; notebookId?: string }) {
  const { doc } = useStore();
  const s = doc.students[id];
  const [tab, setTab] = useState<'notas' | 'anot' | 'asist' | 'familia'>('notas');
  const [draft, setDraft] = useState<{ kind: Annotation['kind']; text: string; date: string; notebookId?: string }>(
    { kind: 'positivo', text: '', date: today(), notebookId });
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => { if (!s || s._del) close(); }, [s]);
  if (!s || s._del) return null;
  const f = studentFile(doc, id);
  const nbs = live(doc.notebooks).filter((n) => n.groupId === s.groupId);
  const siblings = live(doc.students).filter((x) => x.groupId === s.groupId).sort((a, b) => a.order - b.order);
  const idx = siblings.findIndex((x) => x.id === id);
  const go = (d: number) => { const n = siblings[idx + d]; if (n) openStudent(n.id, notebookId); };
  const pos = f.annotations.filter((a) => a.kind === 'positivo').length;
  const neg = f.annotations.filter((a) => a.kind === 'negativo').length;

  const save = () => {
    if (!draft.text.trim() && draft.kind !== 'positivo' && draft.kind !== 'negativo') return;
    const text = draft.text.trim() || ANNOTATION_KINDS[draft.kind].label;
    if (editing) { updateAnnotation(editing, { ...draft, text }); setEditing(null); }
    else addAnnotation({ ...draft, text, studentId: id });
    setDraft({ ...draft, text: '' });
  };

  return (
    <Modal wide title={`${s.firstName} ${s.lastName}`} onClose={close} actions={<>
      <button onClick={() => go(-1)} disabled={idx <= 0}>◀ Anterior</button>
      <button onClick={() => go(1)} disabled={idx >= siblings.length - 1}>Siguiente ▶</button>
      <span className="spacer" />
      <button onClick={() => exportStudentPdf(doc, id)}>PDF de la ficha</button>
      <button className="primary" onClick={close}>Cerrar</button>
    </>}>
      <div className="sf-head">
        {s.photo && <img className="avatar big" src={s.photo} alt="" />}
        <div>
          <div className="hint">{doc.groups[s.groupId]?.name} · nº {idx + 1}</div>
          <div className="row">
            {s.dea && <span className="tag">DEA</span>}
            {f.subjects.filter((x) => x.comp).map((x) => <span key={x.nb.id} className="tag comp">Compensatoria {x.nb.subject}</span>)}
            <span className="tag pos">👍 {pos}</span><span className="tag neg">👎 {neg}</span>
            <span className="tag">Faltas {f.attendance.F + f.attendance.FJ} · Retrasos {f.attendance.R}</span>
            {s.health && <span className="tag health" title={s.health}>⚠ {s.health.length > 40 ? s.health.slice(0, 39) + '…' : s.health}</span>}
          </div>
          {s.notes && <p className="hint">{s.notes}</p>}
        </div>
      </div>
      <div className="seg">
        <button className={tab === 'notas' ? 'on' : ''} onClick={() => setTab('notas')}>Notas</button>
        <button className={tab === 'anot' ? 'on' : ''} onClick={() => setTab('anot')}>Anotaciones ({f.annotations.length})</button>
        <button className={tab === 'asist' ? 'on' : ''} onClick={() => setTab('asist')}>Asistencia</button>
        <button className={tab === 'familia' ? 'on' : ''} onClick={() => setTab('familia')}>👪 Familia{s.contacts?.length ? ` (${s.contacts.length})` : ''}</button>
      </div>

      {tab === 'familia' && <FamilyTab s={s} />}

      {tab === 'notas' && <>
        {!f.subjects.length && <p className="hint">El grupo aún no tiene cuadernos.</p>}
        {!!f.subjects.length && (
          <div className="scroll-x"><table className="list sf-grades">
            <thead><tr><th>Asignatura</th>{f.subjects[0].periods.map((p) => <th key={p.key}>{p.label}</th>)}</tr></thead>
            <tbody>{f.subjects.map((x) => (
              <tr key={x.nb.id}>
                <td>{x.nb.subject}{x.comp && <span className="tag comp" title="Compensatoria">C</span>}</td>
                {x.periods.map((p) => (
                  <td key={p.key} title={p.obs ?? ''}>
                    {p.junta === null ? <span className="hint">—</span> : <>
                      <b>{fmt(p.junta)}</b> <CalChip n={p.junta} short /> <small className="hint">{fmt(p.decimal, 2)}</small>
                    </>}
                    {p.obs && <div className="sf-obs">{p.obs}</div>}
                  </td>
                ))}
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {f.groupObs.map((o) => <p key={o.period}><b>Junta del grupo ({o.period}):</b> {o.text}</p>)}
        {f.subjects.some((x) => x.comments.length) && <>
          <h4>Comentarios en el cuaderno</h4>
          <ul className="sf-list">{f.subjects.flatMap((x) => x.comments.map((c, i) => (
            <li key={x.nb.id + i}><small className="hint">{x.nb.subject} · {c.term} · {c.column}</small><br />{c.text}</li>
          )))}</ul>
        </>}
      </>}

      {tab === 'anot' && <>
        <div className="sf-add">
          <div className="seg">
            {(Object.keys(ANNOTATION_KINDS) as Annotation['kind'][]).map((k) => (
              <button key={k} className={draft.kind === k ? 'on' : ''} onClick={() => setDraft({ ...draft, kind: k })}>
                {ANNOTATION_KINDS[k].icon} {ANNOTATION_KINDS[k].label}
              </button>
            ))}
          </div>
          <textarea rows={2} value={draft.text} placeholder={draft.kind === 'familia' ? 'Reunión con la madre: acuerdos, próximos pasos…' : 'Qué ha pasado (opcional en positivo/negativo)'}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && save()} />
          <div className="row">
            <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            <select value={draft.notebookId ?? ''} onChange={(e) => setDraft({ ...draft, notebookId: e.target.value || undefined })}>
              <option value="">Sin asignatura</option>
              {nbs.map((n) => <option key={n.id} value={n.id}>{n.subject}</option>)}
            </select>
            <span className="spacer" />
            {editing && <button onClick={() => { setEditing(null); setDraft({ ...draft, text: '' }); }}>Cancelar</button>}
            <button className="primary" onClick={save}>{editing ? 'Guardar cambios' : 'Añadir'}</button>
          </div>
        </div>
        {(() => {
          const evs = live(doc.events).filter((e) => e.studentId === id).sort((a, b) => b.date.localeCompare(a.date));
          return evs.length > 0 && <>
            <h4>Tutorías y citas en el calendario</h4>
            <ul className="sf-list">
              {evs.map((e) => (
                <li key={e.id} style={{ borderLeft: `4px solid ${kindInfo(e.kind).color}`, paddingLeft: 6 }}>
                  <b>{dmy(e.date)}</b> · {eventTime(e)} · {e.title}{e.date >= today() ? ' (próxima)' : ''}
                </li>
              ))}
            </ul>
          </>;
        })()}
        {!f.annotations.length && <p className="hint">Sin anotaciones. Úsalas para conducta, trabajo diario o reuniones con la familia.</p>}
        <ul className="sf-list">
          {f.annotations.map((a) => (
            <li key={a.id} className={`an-${a.kind}`}>
              <span className="an-ico">{ANNOTATION_KINDS[a.kind].icon}</span>
              <div className="grow">
                <small className="hint">{dmy(a.date)}{a.notebookId && doc.notebooks[a.notebookId] ? ` · ${doc.notebooks[a.notebookId].subject}` : ''}</small>
                <div>{a.text}</div>
              </div>
              <button className="small" onClick={() => { setEditing(a.id); setDraft({ kind: a.kind, text: a.text, date: a.date, notebookId: a.notebookId }); }}>Editar</button>
              <button className="small" onClick={() => ask('¿Borrar esta anotación?').then((ok) => ok && removeAnnotation(a.id))}>✕</button>
            </li>
          ))}
        </ul>
      </>}

      {tab === 'asist' && <>
        <p>Faltas: <b>{f.attendance.F}</b> · Justificadas: <b>{f.attendance.FJ}</b> · Retrasos: <b>{f.attendance.R}</b> · Días con lista: {f.attendance.P + f.attendance.F + f.attendance.FJ + f.attendance.R}</p>
        <ul className="sf-list">
          {f.absences.map((x) => <li key={x.date}><b>{dmy(x.date)}</b> · {STATUS[x.status]}{x.comment ? ` · ${x.comment}` : ''}</li>)}
          {!f.absences.length && <li className="hint">Sin faltas ni retrasos.</li>}
        </ul>
      </>}
    </Modal>
  );
}

const telHref = (p: string) => `tel:${p.replace(/[^+0-9]/g, '')}`;

/** Familia: contactos (con llamar y escribir), quién puede recogerle, salud y situación familiar. */
function FamilyTab({ s }: { s: Student }) {
  const [edit, setEdit] = useState(false);
  const contacts = s.contacts ?? [];
  const pick = contacts.filter((c) => c.canPickUp);
  const age = s.birthDate ? Math.floor((Date.now() - Date.parse(s.birthDate)) / (365.25 * 864e5)) : null;
  if (edit) return <FamilyEditor s={s} onDone={() => setEdit(false)} />;
  return (
    <div className="family">
      {s.health && <div className="health-box">⚠ <b>Salud / alergias:</b> {s.health}</div>}
      {contacts.length ? (
        <ul className="contacts">
          {contacts.map((c, i) => (
            <li key={i}>
              <div><b>{c.name}</b>{c.relation && <small> · {c.relation}</small>}{c.canPickUp && <span className="tag pos">Puede recogerle</span>}</div>
              <div className="row wrap">
                {c.phone && <a className="btn small" href={telHref(c.phone)}>📞 {c.phone}</a>}
                {c.phone2 && <a className="btn small" href={telHref(c.phone2)}>📞 {c.phone2}</a>}
                {c.email && <a className="btn small" href={`mailto:${c.email}`}>✉ {c.email}</a>}
              </div>
              {c.notes && <small className="hint">{c.notes}</small>}
            </li>
          ))}
        </ul>
      ) : <p className="hint">Aún no hay datos de contacto. Puedes añadirlos aquí o pegarlos para toda la clase en Alumnos › «👪 Datos de familias».</p>}
      <p><b>Autorizados a recogerle:</b> {pick.length ? pick.map((c) => `${c.name}${c.relation ? ` (${c.relation})` : ''}`).join(', ') : <span className="hint">sin indicar</span>}</p>
      {s.family && <p><b>Situación familiar:</b> {s.family}</p>}
      {s.birthDate && <p><b>Fecha de nacimiento:</b> {s.birthDate.split('-').reverse().join('/')}{age !== null ? ` (${age} años)` : ''}</p>}
      <button className="primary" onClick={() => setEdit(true)}>Editar datos de familia</button>
    </div>
  );
}

function FamilyEditor({ s, onDone }: { s: Student; onDone: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>(s.contacts?.length ? s.contacts : [{ name: '' }]);
  const [health, setHealth] = useState(s.health ?? '');
  const [family, setFamily] = useState(s.family ?? '');
  const [birth, setBirth] = useState(s.birthDate ?? '');
  const setC = (i: number, p: Partial<Contact>) => setContacts(contacts.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const save = () => {
    const clean = contacts.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== '' && v !== false && v !== undefined)) as unknown as Contact)
      .filter((c) => c.name?.trim() || c.phone || c.email).map((c) => ({ ...c, name: c.name?.trim() || c.relation || 'Contacto' }));
    transact('Datos de familia', (tx) => tx.patch('students', s.id, {
      contacts: clean.length ? clean : undefined, health: health.trim() || undefined, family: family.trim() || undefined, birthDate: birth || undefined,
    }));
    onDone();
  };
  return (
    <div className="family">
      {contacts.map((c, i) => (
        <fieldset key={i} className="contact-edit">
          <legend>Contacto {i + 1}</legend>
          <div className="row wrap">
            <label className="field"><span>Nombre</span><input value={c.name} onChange={(e) => setC(i, { name: e.target.value })} /></label>
            <label className="field"><span>Parentesco</span><input list="relations" value={c.relation ?? ''} onChange={(e) => setC(i, { relation: e.target.value })} /></label>
            <label className="field"><span>Teléfono</span><input type="tel" value={c.phone ?? ''} onChange={(e) => setC(i, { phone: e.target.value })} /></label>
            <label className="field"><span>Otro teléfono</span><input type="tel" value={c.phone2 ?? ''} onChange={(e) => setC(i, { phone2: e.target.value })} /></label>
            <label className="field"><span>Correo</span><input type="email" value={c.email ?? ''} onChange={(e) => setC(i, { email: e.target.value })} /></label>
          </div>
          <div className="row">
            <label className="check"><input type="checkbox" checked={!!c.canPickUp} onChange={(e) => setC(i, { canPickUp: e.target.checked })} /> Puede recogerle</label>
            <span className="spacer" />
            <button className="small" onClick={() => setContacts(contacts.filter((_, j) => j !== i))}>Quitar</button>
          </div>
        </fieldset>
      ))}
      <datalist id="relations">{['Madre', 'Padre', 'Abuela', 'Abuelo', 'Tía', 'Tío', 'Hermana', 'Hermano', 'Tutor legal', 'Canguro'].map((r) => <option key={r} value={r} />)}</datalist>
      <button onClick={() => setContacts([...contacts, { name: '' }])}>+ Añadir contacto</button>
      <label className="field"><span>⚠ Alergias y salud</span><textarea rows={2} value={health} onChange={(e) => setHealth(e.target.value)} placeholder="Alergias, intolerancias, medicación…" /></label>
      <label className="field"><span>Situación familiar</span><textarea rows={2} value={family} onChange={(e) => setFamily(e.target.value)} placeholder="Con quién vive, custodia, cosas a tener en cuenta…" /></label>
      <label className="field"><span>Fecha de nacimiento</span><input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></label>
      <div className="row"><span className="spacer" /><button onClick={onDone}>Cancelar</button><button className="primary" onClick={save}>Guardar</button></div>
    </div>
  );
}
