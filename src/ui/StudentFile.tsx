import { usePrivacy } from './privacyState';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { fmt, live } from '../model/grading';
import { addAnnotation, ANNOTATION_KINDS, removeAnnotation, studentFile, updateAnnotation } from '../model/student';
import { useStore } from '../model/store';
import type { Annotation, Contact, Student, StudentHistory } from '../model/types';
import { TutoriasTab } from './Tutorias';
import { NoteEditor } from './Notes';
import { FICHA_SUGGESTIONS, newNote, setExtra } from '../model/notes';
import { StudentPdfDialog } from './StudentPdf';
import { transact } from '../model/store';
import { today } from './Attendance';
import { ask } from './dialogs';
import { CalChip } from './Junta';
import { Modal } from './Modal';
import { eventTime, kindInfo } from '../model/calendar';

// Ficha del alumno: se abre desde cualquier sitio con openStudent(id).
type FileTab = 'notas' | 'anot' | 'asist' | 'familia' | 'tut';
let current: { id: string; notebookId?: string; tab?: FileTab } | null = null;
const subs = new Set<() => void>();
export function openStudent(id: string, notebookId?: string, tab?: FileTab) { current = { id, notebookId, tab }; subs.forEach((s) => s()); }
const close = () => { current = null; subs.forEach((s) => s()); };

export function StudentFileHost() {
  const cur = useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => current);
  if (!cur) return null;
  return <StudentFileModal key={`${cur.id}-${cur.tab ?? ''}`} id={cur.id} notebookId={cur.notebookId} initialTab={cur.tab} />;
}

const STATUS: Record<string, string> = { F: 'Falta', FJ: 'Falta justificada', R: 'Retraso' };
const dmy = (d: string) => d.split('-').reverse().join('/');

function StudentFileModal({ id, notebookId, initialTab }: { id: string; notebookId?: string; initialTab?: FileTab }) {
  const { doc } = useStore();
  // Notas borrosas: en la ficha se ven las de este alumno, para enseñárselas. Sin pasar a otro ni leer lo que anota el maestro.
  const blur = usePrivacy() === 'blur';
  const s = doc.students[id];
  const [tab, setTab] = useState<FileTab>(initialTab ?? 'notas');
  const [draft, setDraft] = useState<{ kind: Annotation['kind']; text: string; date: string; notebookId?: string }>(
    { kind: 'positivo', text: '', date: today(), notebookId });
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [famEdit, setFamEdit] = useState(false);
  const [tutNew, setTutNew] = useState(0);
  const [noteDraft, setNoteDraft] = useState<ReturnType<typeof newNote> | null>(null);
  const [pdf, setPdf] = useState(false);
  useEffect(() => { if (!s || s._del) close(); }, [s]);
  if (!s || s._del) return null;
  const f = { ...studentFile(doc, id), tutorias: live(doc.tutorias ?? {}).filter((t) => t.studentId === id).length };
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
    <Modal wide title={`${s.num ? `${s.num}. ` : ''}${s.firstName} ${s.lastName}`} onClose={close} actions={<>
      {!blur && <><button onClick={() => go(-1)} disabled={idx <= 0}>◀ Anterior</button>
      <button onClick={() => go(1)} disabled={idx >= siblings.length - 1}>Siguiente ▶</button></>}
      <span className="spacer" />
      <button onClick={() => setPdf(true)}>PDF de la ficha…</button>
      <button className="primary" onClick={close}>Cerrar</button>
    </>}>
      <div className="sf-head">
        {s.photo && <img className="avatar big" src={s.photo} alt="" />}
        <div>
          <div className="hint">{doc.groups[s.groupId]?.name} · nº {idx + 1}</div>
          <div className="row">
            {s.dea && <span className="tag dea">DEA</span>}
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
        <button className={tab === 'familia' ? 'on' : ''} onClick={() => setTab('familia')}>👪 Datos y familia{s.contacts?.length ? ` (${s.contacts.length})` : ''}</button>
        <button className={tab === 'tut' ? 'on' : ''} onClick={() => setTab('tut')}>👪 Tutorías e historial{f.tutorias ? ` (${f.tutorias})` : ''}</button>
        <button className="primary add-file" onClick={() => setAdding(true)}>＋ Añadir a la ficha</button>
      </div>

      {tab === 'familia' && <FamilyTab s={s} edit={famEdit} setEdit={setFamEdit} />}
      {tab === 'tut' && <TutoriasTab s={s} newSignal={tutNew} />}
      {adding && <AddToFile s={s} onClose={() => setAdding(false)} go={(what) => {
        setAdding(false);
        if (what === 'anot') setTab('anot');
        else if (what === 'tut') { setTab('tut'); setTutNew((n) => n + 1); }
        else if (what === 'familia') { setTab('familia'); setFamEdit(true); }
        else if (what === 'nota') setNoteDraft(newNote({ folder: 'Tutoría', date: today(), groupId: s.groupId, studentIds: [s.id] }));
        else setTab('familia');
      }} />}
      {noteDraft && <NoteEditor doc={doc} n={noteDraft} onClose={() => setNoteDraft(null)} />}
      {pdf && <StudentPdfDialog doc={doc} studentId={id} onClose={() => setPdf(false)} />}

      {tab === 'notas' && <div>
        {!f.subjects.length && <p className="hint">El grupo aún no tiene cuadernos.</p>}
        {!!f.subjects.length && (
          <div className="scroll-x"><table className="list sf-grades">
            <thead><tr><th>Asignatura</th>{f.subjects[0].periods.map((p) => <th key={p.key}>{p.label}</th>)}</tr></thead>
            <tbody>{f.subjects.map((x) => (
              <tr key={x.nb.id}>
                <td>{x.nb.subject}{x.comp && <span className="tag comp" title="Compensatoria">C</span>}</td>
                {x.periods.map((p) => (
                  <td key={p.key} title={blur ? '' : p.obs ?? ''}>
                    {p.junta === null ? <span className="hint">—</span> : <>
                      <b>{fmt(p.junta)}</b> <CalChip n={p.junta} short /> <small className="hint">{fmt(p.decimal, 2)}</small>
                    </>}
                    {p.obs && <div className="sf-obs pv-nota">{p.obs}</div>}
                  </td>
                ))}
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {f.groupObs.map((o) => <p key={o.period} className="pv-nota"><b>Junta del grupo ({o.period}):</b> {o.text}</p>)}
        {f.subjects.some((x) => x.comments.length) && <>
          <h4>Comentarios en el cuaderno</h4>
          <ul className="sf-list pv-nota">{f.subjects.flatMap((x) => x.comments.map((c, i) => (
            <li key={x.nb.id + i}><small className="hint">{x.nb.subject} · {c.term} · {c.column}</small><br />{c.text}</li>
          )))}</ul>
        </>}
      </div>}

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
        {(() => {
          const ns = live(doc.notes ?? {}).filter((n) => n.studentIds?.includes(id)).sort((a, b) => b.date.localeCompare(a.date));
          return ns.length > 0 && <>
            <h4>📒 En tus anotaciones</h4>
            <ul className="sf-list">{ns.map((n) => (
              <li key={n.id} style={{ cursor: 'pointer' }} onClick={() => setNoteDraft(n)}>
                <div className="grow"><small className="hint">{dmy(n.date)} · {n.folder}</small>{n.title && <div><b>{n.title}</b></div>}<div className="pre">{n.text}</div></div>
              </li>
            ))}</ul>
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
function FamilyTab({ s, edit, setEdit }: { s: Student; edit: boolean; setEdit: (v: boolean) => void }) {
  const { doc } = useStore();
  const groupFields = doc.groups[s.groupId]?.fichaFields ?? [];
  const extras = [...groupFields.map((l) => ({ label: l, value: s.extra?.find((e) => e.label.toLowerCase() === l.toLowerCase())?.value ?? '' })),
    ...(s.extra ?? []).filter((e) => !groupFields.some((l) => l.toLowerCase() === e.label.toLowerCase()))];
  const contacts = s.contacts ?? [];
  const pick = contacts.filter((c) => c.canPickUp);
  const age = s.birthDate ? Math.floor((Date.now() - Date.parse(s.birthDate)) / (365.25 * 864e5)) : null;
  if (edit) return <FamilyEditor s={s} onDone={() => setEdit(false)} />;
  const guardians = contacts.filter((c) => c.guardian);
  const others = contacts.filter((c) => !c.guardian);
  const contactList = (list: Contact[]) => (
    <ul className="contacts">
      {list.map((c, i) => (
        <li key={i}>
          <div><b>{c.name}</b>{c.relation && <small> · {c.relation}</small>}{c.guardian && <span className="tag">Tutor legal</span>}{c.canPickUp && <span className="tag pos">Puede recogerle</span>}</div>
          <div className="row wrap">
            {c.phone && <a className="btn small" href={telHref(c.phone)}>📞 {c.phone}</a>}
            {c.phone2 && <a className="btn small" href={telHref(c.phone2)}>🚨 Urgencias {c.phone2}</a>}
            {c.email && <a className="btn small" href={`mailto:${c.email}`}>✉ {c.email}</a>}
          </div>
          {c.notes && <small className="hint">{c.notes}</small>}
        </li>
      ))}
    </ul>
  );
  const hasData = s.nia || s.fileNo || s.address || s.phone || s.phoneUrgent || s.email || s.birthDate;
  return (
    <div className="family">
      {s.health && <div className="health-box">⚠ <b>Salud / alergias:</b> {s.health}</div>}
      {hasData && (
        <dl className="kv">
          {s.birthDate && <><dt>Nacimiento</dt><dd>{s.birthDate.split('-').reverse().join('/')}{age !== null ? ` (${age} años)` : ''}</dd></>}
          {s.nia && <><dt>NIA</dt><dd>{s.nia}</dd></>}
          {s.fileNo && <><dt>Expediente</dt><dd>{s.fileNo}</dd></>}
          {s.address && <><dt>Dirección</dt><dd>{s.address}</dd></>}
          {s.phone && <><dt>Teléfono</dt><dd><a href={telHref(s.phone)}>📞 {s.phone}</a></dd></>}
          {s.phoneUrgent && <><dt>Urgencias</dt><dd><a href={telHref(s.phoneUrgent)}>🚨 {s.phoneUrgent}</a></dd></>}
          {s.email && <><dt>Correo</dt><dd><a href={`mailto:${s.email}`}>✉ {s.email}</a></dd></>}
        </dl>
      )}
      {guardians.length > 0 && <><h4>Tutores legales</h4>{contactList(guardians)}</>}
      {others.length > 0 && <><h4>{guardians.length ? 'Otros contactos y autorizados' : 'Contactos'}</h4>{contactList(others)}</>}
      {contacts.length ? null : <p className="hint">Aún no hay datos de contacto. Puedes añadirlos aquí o pegarlos para toda la clase en Alumnos › «👪 Datos de familias».</p>}
      <p><b>Autorizados a recogerle:</b> {pick.length ? pick.map((c) => `${c.name}${c.relation ? ` (${c.relation})` : ''}`).join(', ') : <span className="hint">sin indicar</span>}</p>
      {s.family && <p><b>Situación familiar:</b> {s.family}</p>}
      {extras.length > 0 && <>
        <h4>📋 Más datos</h4>
        <dl className="kv">{extras.map((e) => <><dt key={'t' + e.label}>{e.label}</dt><dd key={'d' + e.label} className="pre">{e.value || <span className="hint">—</span>}</dd></>)}</dl>
      </>}
      <h4>Lo que cuentan otros profesores / cursos anteriores</h4>
      {s.history?.length ? (
        <ul className="history">
          {s.history.map((h, i) => <li key={i}><div>{h.text}</div><small className="hint">{[h.author, h.course, h.date && h.date.split('-').reverse().join('/')].filter(Boolean).join(' · ')}</small></li>)}
        </ul>
      ) : <p className="hint">Nada apuntado todavía.</p>}
      <button className="primary" onClick={() => setEdit(true)}>Editar datos</button>
    </div>
  );
}

function FamilyEditor({ s, onDone }: { s: Student; onDone: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>(s.contacts?.length ? s.contacts : [{ name: '' }]);
  const [health, setHealth] = useState(s.health ?? '');
  const [family, setFamily] = useState(s.family ?? '');
  const [birth, setBirth] = useState(s.birthDate ?? '');
  const [info, setInfo] = useState({ nia: s.nia ?? '', fileNo: s.fileNo ?? '', address: s.address ?? '', phone: s.phone ?? '', phoneUrgent: s.phoneUrgent ?? '', email: s.email ?? '' });
  const [history, setHistory] = useState<StudentHistory[]>(s.history ?? []);
  const { doc } = useStore();
  const groupFields = doc.groups[s.groupId]?.fichaFields ?? [];
  const [extra, setExtraRows] = useState<{ label: string; value: string }[]>(() => {
    const ex = [...(s.extra ?? [])];
    for (const l of groupFields) if (!ex.some((e) => e.label.toLowerCase() === l.toLowerCase())) ex.push({ label: l, value: '' });
    return ex;
  });
  const setE = (i: number, p: Partial<{ label: string; value: string }>) => setExtraRows(extra.map((e, j) => (j === i ? { ...e, ...p } : e)));
  const setH = (i: number, p: Partial<StudentHistory>) => setHistory(history.map((h, j) => (j === i ? { ...h, ...p } : h)));
  const setC = (i: number, p: Partial<Contact>) => setContacts(contacts.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const save = () => {
    const clean = contacts.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== '' && v !== false && v !== undefined)) as unknown as Contact)
      .filter((c) => c.name?.trim() || c.phone || c.email).map((c) => ({ ...c, name: c.name?.trim() || c.relation || 'Contacto' }));
    transact('Datos de familia', (tx) => tx.patch('students', s.id, {
      contacts: clean.length ? clean : undefined, health: health.trim() || undefined, family: family.trim() || undefined, birthDate: birth || undefined,
      ...Object.fromEntries(Object.entries(info).map(([k, v]) => [k, v.trim() || undefined])),
      extra: extra.filter((e) => e.label.trim() && e.value.trim()).length ? extra.filter((e) => e.label.trim() && e.value.trim()).map((e) => ({ label: e.label.trim(), value: e.value.trim() })) : undefined,
      history: history.filter((h) => h.text.trim()).length ? history.filter((h) => h.text.trim()) : undefined,
    }));
    onDone();
  };
  return (
    <div className="family">
      <fieldset className="contact-edit">
        <legend>Datos del alumno</legend>
        <div className="row wrap">
          <label className="field"><span>Fecha de nacimiento</span><input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></label>
          <label className="field"><span>NIA</span><input value={info.nia} onChange={(e) => setInfo({ ...info, nia: e.target.value })} /></label>
          <label className="field"><span>Nº de expediente</span><input value={info.fileNo} onChange={(e) => setInfo({ ...info, fileNo: e.target.value })} /></label>
          <label className="field grow"><span>Dirección</span><input value={info.address} onChange={(e) => setInfo({ ...info, address: e.target.value })} /></label>
          <label className="field"><span>Teléfono</span><input type="tel" value={info.phone} onChange={(e) => setInfo({ ...info, phone: e.target.value })} /></label>
          <label className="field"><span>Tel. de urgencias</span><input type="tel" value={info.phoneUrgent} onChange={(e) => setInfo({ ...info, phoneUrgent: e.target.value })} /></label>
          <label className="field"><span>Correo</span><input type="email" value={info.email} onChange={(e) => setInfo({ ...info, email: e.target.value })} /></label>
        </div>
      </fieldset>
      {contacts.map((c, i) => (
        <fieldset key={i} className="contact-edit">
          <legend>Contacto {i + 1}</legend>
          <div className="row wrap">
            <label className="field"><span>Nombre</span><input value={c.name} onChange={(e) => setC(i, { name: e.target.value })} /></label>
            <label className="field"><span>Parentesco</span><input list="relations" value={c.relation ?? ''} onChange={(e) => setC(i, { relation: e.target.value })} /></label>
            <label className="field"><span>Teléfono</span><input type="tel" value={c.phone ?? ''} onChange={(e) => setC(i, { phone: e.target.value })} /></label>
            <label className="field"><span>Tel. de urgencias</span><input type="tel" value={c.phone2 ?? ''} onChange={(e) => setC(i, { phone2: e.target.value })} /></label>
            <label className="field"><span>Correo</span><input type="email" value={c.email ?? ''} onChange={(e) => setC(i, { email: e.target.value })} /></label>
          </div>
          <div className="row">
            <label className="check"><input type="checkbox" checked={!!c.guardian} onChange={(e) => setC(i, { guardian: e.target.checked })} /> Tutor legal</label>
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
      <fieldset className="contact-edit">
        <legend>📋 Más datos</legend>
        {extra.map((e, i) => (
          <div key={i} className="row wrap extra-edit">
            <input list="ficha-fields" placeholder="Apartado" value={e.label} onChange={(ev) => setE(i, { label: ev.target.value })} />
            <textarea rows={1} className="grow" placeholder="Lo que quieras apuntar" value={e.value} onChange={(ev) => setE(i, { value: ev.target.value })} />
            <button className="small" onClick={() => setExtraRows(extra.filter((_, j) => j !== i))}>Quitar</button>
          </div>
        ))}
        <datalist id="ficha-fields">{FICHA_SUGGESTIONS.map((x) => <option key={x} value={x} />)}</datalist>
        <button onClick={() => setExtraRows([...extra, { label: '', value: '' }])}>+ Añadir dato</button>
      </fieldset>
      <fieldset className="contact-edit">
        <legend>Lo que cuentan otros profesores / cursos anteriores</legend>
        {history.map((h, i) => (
          <div key={i} className="hist-edit">
            <textarea rows={2} value={h.text} onChange={(e) => setH(i, { text: e.target.value })} placeholder="Lo que te han contado, relevante para su bienestar" />
            <div className="row wrap">
              <input placeholder="Quién lo cuenta" value={h.author ?? ''} onChange={(e) => setH(i, { author: e.target.value || undefined })} />
              <input placeholder="Curso (p. ej. 2.º)" value={h.course ?? ''} onChange={(e) => setH(i, { course: e.target.value || undefined })} />
              <input type="date" value={h.date ?? ''} onChange={(e) => setH(i, { date: e.target.value || undefined })} />
              <button className="small" onClick={() => setHistory(history.filter((_, j) => j !== i))}>Quitar</button>
            </div>
          </div>
        ))}
        <button onClick={() => setHistory([...history, { text: '', date: today() }])}>+ Añadir observación</button>
      </fieldset>
      <div className="row"><span className="spacer" /><button onClick={onDone}>Cancelar</button><button className="primary" onClick={save}>Guardar</button></div>
    </div>
  );
}

type AddWhat = 'dato' | 'profe' | 'anot' | 'nota' | 'tut' | 'familia';

/** «＋ Añadir a la ficha»: cualquier cosa nueva sobre el alumno, desde un solo botón. */
function AddToFile({ s, onClose, go }: { s: Student; onClose: () => void; go: (w: AddWhat) => void }) {
  const { doc } = useStore();
  const [what, setWhat] = useState<AddWhat | null>(null);
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [forAll, setForAll] = useState(false);
  const [author, setAuthor] = useState('');
  const [course, setCourse] = useState('');
  const g = doc.groups[s.groupId];
  const save = () => {
    if (what === 'dato') {
      if (!label.trim()) return;
      if (value.trim()) setExtra(s.id, label, value);
      if (forAll && g && !(g.fichaFields ?? []).some((l) => l.toLowerCase() === label.trim().toLowerCase()))
        transact('Apartado de la ficha', (tx) => tx.patch('groups', g.id, { fichaFields: [...(g.fichaFields ?? []), label.trim()] }));
    } else if (what === 'profe') {
      if (!value.trim()) return;
      transact('Observación de otro profesor', (tx) => tx.patch('students', s.id, {
        history: [...(s.history ?? []), { text: value.trim(), date: today(), ...(author.trim() ? { author: author.trim() } : {}), ...(course.trim() ? { course: course.trim() } : {}) }],
      }));
    }
    onClose();
  };
  const OPTS: [AddWhat, string, string][] = [
    ['dato', '📋 Un dato', 'Nivel de lectura, apoyos, información inicial, comedor…'],
    ['profe', '💬 Lo que cuenta otro profesor', 'Observaciones de cursos anteriores o de especialistas'],
    ['anot', '👍 👎 Anotación del día', 'Positivo, negativo, familia o nota'],
    ['nota', '📒 Anotación en una carpeta', 'Con etiquetas; sale en Anotaciones y en su ficha'],
    ['tut', '📝 Tutoría', 'Resumen y fotos de la hoja hecha a mano'],
    ['familia', '👪 Contacto o datos de familia', 'Teléfonos, autorizados, salud…'],
  ];
  return (
    <Modal title={`Añadir a la ficha de ${s.firstName}`} onClose={onClose} actions={what === 'dato' || what === 'profe' ? <>
      <button onClick={() => setWhat(null)}>◀ Atrás</button><span className="spacer" />
      <button className="primary" onClick={save}>Guardar</button>
    </> : <><span className="spacer" /><button onClick={onClose}>Cancelar</button></>}>
      {!what && <div className="add-opts">{OPTS.map(([k, t, h]) => (
        <button key={k} onClick={() => (k === 'dato' || k === 'profe' ? setWhat(k) : go(k))}><b>{t}</b><small>{h}</small></button>
      ))}</div>}
      {what === 'dato' && <>
        <label className="field"><span>Apartado</span><input list="ficha-fields-add" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nivel de lectura" autoFocus /></label>
        <datalist id="ficha-fields-add">{[...(g?.fichaFields ?? []), ...FICHA_SUGGESTIONS].map((x) => <option key={x} value={x} />)}</datalist>
        <label className="field"><span>Qué apuntas</span><textarea rows={3} value={value} onChange={(e) => setValue(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={forAll} onChange={(e) => setForAll(e.target.checked)} /> Poner este apartado en la ficha de todos los alumnos de {g?.name}</label>
      </>}
      {what === 'profe' && <>
        <label className="field"><span>Lo que te han contado</span><textarea rows={4} value={value} onChange={(e) => setValue(e.target.value)} autoFocus /></label>
        <div className="row wrap">
          <label className="field"><span>Quién lo cuenta</span><input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Tutora de 2.º, PT, orientadora…" /></label>
          <label className="field"><span>Curso</span><input value={course} onChange={(e) => setCourse(e.target.value)} placeholder="2.º" /></label>
        </div>
      </>}
    </Modal>
  );
}
