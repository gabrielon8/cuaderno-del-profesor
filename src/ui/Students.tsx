import { ClaudeGuideButton, PasteOrdersButton } from './PasteOrders';
import { FichaInicial } from './FichaInicial';
import { useRef, useState } from 'react';
import { addStudents, renumberGroup, sortGroupAlpha } from '../model/actions';
import { live } from '../model/grading';
import { parseStudentFile, splitFull, type ParsedStudent } from '../model/importStudents';
import { transact } from '../model/store';
import { NAME_STYLES } from './Grid';
import type { Doc, Student } from '../model/types';
import { Modal } from './Modal';
import { ask } from './dialogs';
import { openStudent } from './StudentFile';
import { annotationCounts } from '../model/student';
import { applyFamily, familyPrompt, FAMILY_COLUMNS, parseFamilyTable } from '../model/family';
import { claudeLink } from '../model/rubricAI';
import { notify } from './dialogs';
import { GameDialog } from './Informes';
import { exportStudentsPdf, exportStudentsXlsx, STUDENT_EXPORT_PARTS, type StudentPart } from '../model/export';

export function Students({ doc, groupId }: { doc: Doc; groupId: string }) {
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const notebooks = live(doc.notebooks).filter((n) => n.groupId === groupId);
  const [pending, setPending] = useState<ParsedStudent[] | null>(null);
  const [editing, setEditing] = useState<Student | null>(null);
  const [paste, setPaste] = useState('');
  const [fichaOpen, setFichaOpen] = useState(false);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [gameOpen, setGameOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const counts = annotationCounts(doc, groupId);

  const sortAlpha = () => transact('Ordenar alfabéticamente', (tx) => {
    [...students].sort((a, b) => a.lastName.localeCompare(b.lastName, 'es') || a.firstName.localeCompare(b.firstName, 'es'))
      .forEach((s, i) => tx.patch('students', s.id, { order: i }));
  });

  return (
    <div className="panel">
      <div className="toolbar">
        <button onClick={() => fileRef.current?.click()}>Importar Excel / CSV…</button>
        <input ref={fileRef} type="file" accept=".csv,.xlsx,.txt" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setPending(await parseStudentFile(f));
          e.target.value = '';
        }} />
        <button onClick={sortAlpha}>Ordenar A-Z</button>
        <label title="Cómo salen los alumnos en el cuaderno, la asistencia y las listas (aquí y en la ficha siempre se ve el nombre completo)">Nombres en las listas{' '}
          <select value={doc.settings?.nombres && !doc.settings.nombres._del ? doc.settings.nombres.style ?? 'completo' : 'completo'}
            onChange={(e) => transact('Nombres en las listas', (tx) => tx.put('settings', { id: 'nombres', style: e.target.value }))}>
            {NAME_STYLES.map(([k, ex]) => <option key={k} value={k}>{ex}</option>)}
          </select></label>
        <button title="Ordena por apellidos y nombre y numera 1, 2, 3…" onClick={() => ask('¿Ordenar la lista por apellidos (como en Raíces) y numerarla 1, 2, 3…?').then((ok) => ok && sortGroupAlpha(groupId))}>Ordenar A-Z</button>
        <button title="Pone 1, 2, 3… siguiendo el orden de la lista" onClick={() => ask('¿Volver a numerar la lista 1, 2, 3… en el orden en que se ve ahora?').then((ok) => ok && renumberGroup(groupId))}>Renumerar</button>
        <button onClick={() => setFamilyOpen(true)}>👪 Datos de familias…</button>
        <button onClick={() => setFichaOpen(true)}>📋 Ficha inicial de la clase…</button>
        <button onClick={() => setExportOpen(true)}>⬇ Exportar datos…</button>
        <button onClick={() => setGameOpen(true)}>🎮 Juego…</button>
        <PasteOrdersButton />
        <ClaudeGuideButton doc={doc} />
      </div>
      {gameOpen && <GameDialog doc={doc} groupId={groupId} onClose={() => setGameOpen(false)} />}
      {exportOpen && <ExportStudents doc={doc} groupId={groupId} onClose={() => setExportOpen(false)} />}
      <label className="field">
        <span>Añadir alumnos: uno por línea («Apellidos, Nombre» o «Nombre Apellidos»)</span>
        <textarea rows={3} value={paste} onChange={(e) => setPaste(e.target.value)} />
        <button disabled={!paste.trim()} onClick={() => {
          addStudents(groupId, paste.split('\n').map((l) => l.trim()).filter(Boolean).map(splitFull));
          setPaste('');
        }}>Añadir</button>
      </label>

      <table className="list">
        <thead><tr><th>#</th><th>Foto</th><th>Apellidos</th><th>Nombre</th><th>DEA</th><th>Apoyos</th><th>Usuario juego</th><th>Familia</th><th>👍 / 👎</th><th /></tr></thead>
        <tbody>
          {students.map((s, i) => (
            <tr key={s.id}>
              <td>{s.num ?? i + 1}</td>
              <td>{s.photo ? <img className="avatar" src={s.photo} alt="" /> : ''}</td>
              <td><a className="link" onClick={() => openStudent(s.id)}>{s.lastName}</a></td>
              <td><a className="link" onClick={() => openStudent(s.id)}>{s.firstName}</a></td>
              <td>{s.dea ? 'Sí' : ''}</td>
              <td>{[s.apoyos?.acnee && 'ACNEE', (s.apoyos?.comp || s.compensatoria?.length) && 'Compensatoria', s.apoyos?.refLengua && 'Ref. Lengua', s.apoyos?.refMate && 'Ref. Mates', s.apoyos?.absentismo && 'Absentismo'].filter(Boolean).join(', ')}</td>
              <td>{s.gameUser ?? ''}</td>
              <td>{s.contacts?.length ? `📞 ${s.contacts.length}` : ''}{s.health ? <span className="tag health" title={s.health}> ⚠</span> : ''}</td>
              <td>{counts[s.id] ? `${counts[s.id].pos} / ${counts[s.id].neg}` : ''}</td>
              <td><button onClick={() => openStudent(s.id)}>Ficha</button> <button onClick={() => setEditing(s)}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {pending && (
        <Modal title={`Importar ${pending.length} alumnos`} onClose={() => setPending(null)} actions={<>
          <button onClick={() => setPending(null)}>Cancelar</button>
          <button className="primary" onClick={() => { addStudents(groupId, pending); setPending(null); }}>Importar</button>
        </>}>
          <ol className="preview">{pending.map((p, i) => <li key={i}>{p.lastName}, {p.firstName}</li>)}</ol>
          {!pending.length && <p>No se han encontrado alumnos. La primera fila debe tener «Nombre» y «Apellidos», o una columna «Alumno».</p>}
        </Modal>
      )}
      {fichaOpen && <FichaInicial doc={doc} groupId={groupId} students={students} onClose={() => setFichaOpen(false)} />}
      {familyOpen && <FamilyImport doc={doc} groupId={groupId} students={students} onClose={() => setFamilyOpen(false)} />}
      {editing && <StudentEditor s={editing} notebooks={notebooks} onClose={() => setEditing(null)} />}
    </div>
  );
}

function StudentEditor({ s, notebooks, onClose }: { s: Student; notebooks: Doc['notebooks'][string][]; onClose: () => void }) {
  const [f, setF] = useState({ ...s });
  const photoRef = useRef<HTMLInputElement>(null);
  const toggleComp = (id: string) => setF((x) => {
    const cur = x.compensatoria ?? [];
    return { ...x, compensatoria: cur.includes(id) ? cur.filter((c) => c !== id) : [...cur, id] };
  });
  const save = () => {
    transact('Editar alumno', (tx) => tx.patch('students', s.id, {
      firstName: f.firstName.trim(), lastName: f.lastName.trim(), dea: f.dea || undefined, num: Number(f.num) > 0 ? Number(f.num) : undefined,
      compensatoria: f.compensatoria?.length ? f.compensatoria : undefined,
      apoyos: f.apoyos && Object.values(f.apoyos).some(Boolean) ? Object.fromEntries(Object.entries(f.apoyos).filter(([, v]) => v)) : undefined,
      gameUser: f.gameUser?.trim() || undefined, photo: f.photo, notes: f.notes?.trim() || undefined,
    }));
    onClose();
  };
  return (
    <Modal title="Alumno" onClose={onClose} actions={<>
      <button className="danger" onClick={() => {
        ask(`¿Dar de baja a ${s.firstName} ${s.lastName}? Sus notas se conservan y se puede deshacer.`).then((ok) => {
          if (ok) { transact('Borrar alumno', (tx) => tx.remove('students', s.id)); onClose(); }
        });
      }}>Dar de baja</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save}>Guardar</button>
    </>}>
      <label className="field"><span>Número de lista</span><input type="number" min={1} style={{ width: 80 }} value={f.num ?? ''} onChange={(e) => setF({ ...f, num: e.target.value ? Number(e.target.value) : undefined })} /></label>
      <label className="field"><span>Nombre</span><input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></label>
      <label className="field"><span>Apellidos</span><input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></label>
      <label className="check"><input type="checkbox" checked={!!f.dea} onChange={(e) => setF({ ...f, dea: e.target.checked })} /> DEA</label>
      <fieldset className="field"><legend>Apoyos (salen en el acta de la junta y en los informes)</legend>
        {([['acnee', 'ACNEE'], ['comp', 'Va a compensatoria'], ['refLengua', 'Refuerzo de Lengua'], ['refMate', 'Refuerzo de Matemáticas'], ['absentismo', 'Absentismo (protocolo abierto)']] as const).map(([k, label]) => (
          <label key={k} className="check"><input type="checkbox" checked={!!f.apoyos?.[k]} onChange={(e) => setF({ ...f, apoyos: { ...(f.apoyos ?? {}), [k]: e.target.checked || undefined } })} /> {label}</label>
        ))}
      </fieldset>
      <fieldset className="field"><legend>Nota de compensatoria en la junta (un {4} en estas asignaturas)</legend>
        {notebooks.map((n) => (
          <label key={n.id} className="check"><input type="checkbox" checked={!!f.compensatoria?.includes(n.id)} onChange={() => toggleComp(n.id)} /> {n.subject}</label>
        ))}
        {!notebooks.length && <small>Crea primero los cuadernos del grupo.</small>}
      </fieldset>
      <label className="field"><span>Usuario en «Aventura en el Cole»</span><input value={f.gameUser ?? ''} onChange={(e) => setF({ ...f, gameUser: e.target.value })} /></label>
      <label className="field"><span>Observaciones</span><textarea rows={2} value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
      <div className="row">
        {f.photo && <img className="avatar big" src={f.photo} alt="" />}
        <button onClick={() => photoRef.current?.click()}>{f.photo ? 'Cambiar foto' : 'Añadir foto'}</button>
        {f.photo && <button onClick={() => setF({ ...f, photo: undefined })}>Quitar foto</button>}
        <input ref={photoRef} type="file" accept="image/*" capture="user" hidden onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) setF({ ...f, photo: await shrinkPhoto(file) });
        }} />
      </div>
    </Modal>
  );
}

/** Reduce la foto a 160 px para que el archivo de datos no crezca. */
async function shrinkPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const size = 160;
  const scale = size / Math.min(img.width, img.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const w = img.width * scale, h = img.height * scale;
  ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** Pegar de una vez los datos de familia de toda la clase (de Excel o de lo que devuelve Claude con una foto). */
function FamilyImport({ doc, groupId, students, onClose }: { doc: Doc; groupId: string; students: Student[]; onClose: () => void }) {
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const prompt = familyPrompt(doc.groups[groupId]?.name ?? '', students);
  const parsed = text.trim() ? parseFamilyTable(text, students) : null;
  const ok = parsed?.rows.filter((r) => r.studentId) ?? [];
  const bad = parsed?.rows.filter((r) => !r.studentId) ?? [];
  const apply = () => {
    const n = applyFamily(ok, doc.students);
    onClose();
    notify(`Datos de familia guardados en la ficha de ${n} alumno${n === 1 ? '' : 's'}.`);
  };
  return (
    <Modal wide title="👪 Datos de familias de la clase" onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!ok.length} onClick={apply}>Guardar en {ok.length} ficha{ok.length === 1 ? '' : 's'}</button>
    </>}>
      <h4>1. Con una foto o un documento (con Claude)</h4>
      <p className="hint">Se abre un chat nuevo de Claude con la petición escrita. Adjunta allí la foto de las hojas de datos, envía y copia la tabla que te devuelva.</p>
      <div className="row wrap">
        <a className="btn primary" href={claudeLink(prompt)} target="_blank" rel="noreferrer">✦ Abrir Claude con la petición</a>
        <button onClick={() => navigator.clipboard?.writeText(prompt).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); })}>{copied ? '✓ Copiada' : 'Copiar la petición'}</button>
      </div>
      <h4>2. Pega aquí la tabla</h4>
      <p className="hint">Sirve la tabla de Claude o lo que copies de Excel con estos títulos en la primera fila (no hace falta que estén todos ni en este orden):
        <br /><small>{FAMILY_COLUMNS.join(' · ')}</small></p>
      <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="| Alumno | Contacto | Parentesco | Teléfono | …" />
      {parsed?.error && <p className="err">{parsed.error}</p>}
      {!!parsed?.rows.length && (
        <table className="list">
          <thead><tr><th>Alumno</th><th>Contactos</th><th>Recogen</th><th>Salud</th><th>Situación</th></tr></thead>
          <tbody>
            {parsed.rows.map((r, i) => {
              const s = r.studentId ? doc.students[r.studentId] : undefined;
              return (
                <tr key={i} className={s ? '' : 'err'}>
                  <td>{s ? `${s.firstName} ${s.lastName}` : <>❌ «{r.name}» no está en la clase</>}</td>
                  <td>{r.contacts.map((c) => `${c.name}${c.relation ? ` (${c.relation})` : ''}${c.phone ? ` ${c.phone}` : ''}`).join(' · ')}</td>
                  <td>{r.contacts.filter((c) => c.canPickUp).map((c) => c.name).join(', ')}</td>
                  <td>{r.health ?? ''}</td>
                  <td>{r.family ?? ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {!!bad.length && <p className="hint">Las filas con ❌ no se guardan: corrige el nombre en el texto pegado o añade antes al alumno.</p>}
      <p className="hint">Si un contacto ya estaba (mismo nombre y parentesco), se actualiza; si no, se añade. Se puede deshacer con ↶.</p>
    </Modal>
  );
}

const EXPORT_LS = 'cuaderno.exportarAlumnos';

/** Exportar los datos del alumnado (Excel o PDF), eligiendo qué sale. */
function ExportStudents({ doc, groupId, onClose }: { doc: Doc; groupId: string; onClose: () => void }) {
  const [parts, setParts] = useState<Partial<Record<StudentPart, boolean>>>(() => {
    try { return JSON.parse(localStorage.getItem(EXPORT_LS) ?? '') ?? {}; } catch { return { nacimiento: true, apoyos: true }; }
  });
  const [all, setAll] = useState(false);
  const groups = live(doc.groups).sort((a, b) => a.order - b.order).map((g) => g.id);
  const sensitive = STUDENT_EXPORT_PARTS.some((p) => 'sensitive' in p && p.sensitive && parts[p.k]);
  const run = (f: typeof exportStudentsXlsx) => {
    try { localStorage.setItem(EXPORT_LS, JSON.stringify(parts)); } catch { /* sin almacenamiento */ }
    f(doc, all ? groups : [groupId], parts).then(onClose).catch((e) => notify('No se pudo exportar: ' + (e as Error).message));
  };
  return (
    <Modal title="⬇ Exportar datos del alumnado" onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <span className="spacer" />
      <button onClick={() => run(exportStudentsPdf)}>PDF</button>
      <button className="primary" onClick={() => run(exportStudentsXlsx)}>Excel</button>
    </>}>
      <p className="hint">Siempre salen los apellidos y el nombre. Elige qué más:</p>
      {STUDENT_EXPORT_PARTS.map((p) => (
        <label key={p.k} className="field-inline">
          <input type="checkbox" checked={!!parts[p.k]} onChange={(e) => setParts({ ...parts, [p.k]: e.target.checked })} />
          {p.label}{'sensitive' in p && p.sensitive ? ' 🔒' : ''}
        </label>
      ))}
      <label className="field-inline"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Todos mis grupos (si no, solo este)</label>
      {parts.familia && <p className="hint">En Excel, los contactos salen además en una hoja aparte, una fila por persona.</p>}
      {sensitive && <p className="warn-box">🔒 Lleva datos personales o de salud de menores: guárdalo solo donde lo permita el centro y no lo envíes por correo personal.</p>}
    </Modal>
  );
}
