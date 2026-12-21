// Pantalla de bienvenida para un maestro nuevo (otros coles) y «Mis datos y curso» para cambiarlo después.
import { useState } from 'react';
import { addStudents, createGroup, createNotebook } from '../model/actions';
import { splitFull } from '../model/importStudents';
import { addDays, createDefaultPeriods, periodsOf, saveHoliday, schoolYear, termRanges } from '../model/planner';
import { profileOf, saveProfile, type Profile } from '../model/profile';
import { getDoc } from '../model/store';
import type { Doc } from '../model/types';
import { Modal } from './Modal';

export const SUBJECTS = [
  'Lengua Castellana', 'Matemáticas', 'Inglés', 'Ciencias de la Naturaleza', 'Ciencias Sociales',
  'Educación Física', 'Música', 'Plástica', 'Religión', 'Atención educativa',
];

const today = () => new Date().toISOString().slice(0, 10);

/** Fechas de los trimestres del curso en el que estamos (las guardadas o las de serie). */
function currentTerms(): { from: string; to: string }[] {
  return termRanges(today()).map(({ from, to }) => ({ from, to }));
}

/** Datos del maestro: nombre, centro y localidad. */
function DatosFields({ p, set }: { p: Profile; set: (p: Profile) => void }) {
  return <>
    <label className="field"><span>Tu nombre (para las firmas de los documentos)</span>
      <input value={p.name ?? ''} onChange={(e) => set({ ...p, name: e.target.value })} placeholder="p. ej. María López" /></label>
    <label className="field"><span>Centro</span>
      <input value={p.school ?? ''} onChange={(e) => set({ ...p, school: e.target.value })} placeholder="p. ej. CEIP …" /></label>
    <label className="field"><span>Localidad</span>
      <input value={p.town ?? ''} onChange={(e) => set({ ...p, town: e.target.value })} /></label>
    <p className="hint">Solo se guarda en tu cuaderno (en este dispositivo y en tu Google Drive). Todo es opcional.</p>
  </>;
}

/** Fechas de los tres trimestres. */
function TermFields({ terms, set }: { terms: { from: string; to: string }[]; set: (t: { from: string; to: string }[]) => void }) {
  const ch = (i: number, k: 'from' | 'to', v: string) => set(terms.map((t, j) => (j === i ? { ...t, [k]: v } : t)));
  return <table className="grid-mini">
    <thead><tr><th></th><th>Empieza</th><th>Acaba</th></tr></thead>
    <tbody>{terms.map((t, i) => (
      <tr key={i}><td>{i + 1}.º trimestre</td>
        <td><input type="date" value={t.from} onChange={(e) => ch(i, 'from', e.target.value)} /></td>
        <td><input type="date" value={t.to} onChange={(e) => ch(i, 'to', e.target.value)} /></td></tr>
    ))}</tbody>
  </table>;
}

const termsOk = (t: { from: string; to: string }[]) =>
  t.length === 3 && t.every((x) => x.from && x.to && x.from <= x.to) && t[0].to < t[1].from && t[1].to < t[2].from
  && schoolYear(t[0].from).start === schoolYear(t[2].to).start;

interface Hol { name: string; from: string; to: string }

/** Vacaciones propuestas a partir de los trimestres: Navidad entre el 1.º y el 2.º; Semana Santa la rellena el maestro. */
function suggestHolidays(t: { from: string; to: string }[]): Hol[] {
  return [
    { name: 'Vacaciones de Navidad', from: addDays(t[0].to, 1), to: addDays(t[1].from, -1) },
    { name: 'Semana Santa', from: '', to: '' },
    { name: '', from: '', to: '' },
  ];
}

/**
 * Pantalla de bienvenida: sale en un dispositivo sin grupos, la primera vez.
 * Si el maestro ya usa el cuaderno en otro dispositivo, le lleva a conectar Google Drive.
 */
export function Welcome({ onDrive, onDemo, onDone }: { onDrive: () => void; onDemo: () => void; onDone: (notebookId?: string) => void }) {
  const [step, setStep] = useState(0);
  const [p, setP] = useState<Profile>(profileOf());
  const [terms, setTerms] = useState(currentTerms());
  const [hols, setHols] = useState<Hol[]>(() => suggestHolidays(currentTerms()));
  const [timetable, setTimetable] = useState(!periodsOf(getDoc()).length);
  const [group, setGroup] = useState('');
  const [names, setNames] = useState('');
  const [subjects, setSubjects] = useState<string[]>([]);
  const [other, setOther] = useState('');
  const students = names.split('\n').map((l) => l.replace(/^\s*\d+[.)\-\s]+/, '').replace(/\t/g, ' ').trim()).filter(Boolean).map(splitFull);
  const allSubjects = [...subjects, ...other.split(',').map((x) => x.trim()).filter(Boolean)];

  const finish = () => {
    saveProfile({ ...p, terms: termsOk(terms) ? terms : undefined, setupDone: true, fresh: true }, 'Bienvenida');
    for (const h of hols) if (h.name.trim() && h.from) saveHoliday({ name: h.name.trim(), from: h.from, to: h.to || h.from });
    if (timetable && !periodsOf(getDoc()).length) createDefaultPeriods();
    let first: string | undefined;
    if (group.trim()) {
      const gid = createGroup(group.trim());
      if (students.length) addStudents(gid, students);
      for (const s of allSubjects) { const id = createNotebook(gid, s); first ??= id; }
    }
    onDone(first);
  };

  const steps = ['Bienvenida', 'Tus datos', 'El curso', 'Tu primer grupo', 'Listo'];
  const nav = (next?: () => void, nextLabel = 'Siguiente', disabled = false) => (
    <div className="row" style={{ marginTop: 14 }}>
      {step > 0 && <button onClick={() => setStep(step - 1)}>◀ Atrás</button>}
      <span className="spacer" />
      {next && <button className="primary" disabled={disabled} onClick={next}>{nextLabel}</button>}
    </div>
  );

  return (
    <div className="panel welcome">
      <p className="hint">Paso {step + 1} de {steps.length} · {steps[step]}</p>

      {step === 0 && <>
        <h2>¡Bienvenido/a al Cuaderno del profesor!</h2>
        <p>Aquí llevarás las notas, la asistencia, las tutorías, la planificación y los informes de tus grupos.
          Tus datos se quedan en este dispositivo y, si quieres, en <b>tu</b> Google Drive. Nadie más los ve.</p>
        <div className="card">
          <h3>¿Es la primera vez?</h3>
          <p>Te ayudo a prepararlo en 2 minutos: tus datos, las fechas del curso y tu primer grupo.</p>
          <button className="primary" onClick={() => setStep(1)}>Empezar</button>
        </div>
        <div className="card">
          <h3>¿Ya lo usas en otro dispositivo?</h3>
          <p>Conecta tu Google Drive con la misma cuenta y se descarga todo solo.</p>
          <button onClick={onDrive}>☁ Conectar Google Drive</button>
        </div>
        <div className="card">
          <h3>¿Solo quieres verlo?</h3>
          <p>Carga un grupo de ejemplo con alumnos inventados. Lo puedes borrar después.</p>
          <button onClick={onDemo}>Cargar ejemplo</button>
        </div>
      </>}

      {step === 1 && <>
        <h2>Tus datos</h2>
        <DatosFields p={p} set={setP} />
        {nav(() => setStep(2))}
      </>}

      {step === 2 && <>
        <h2>El curso</h2>
        <p>Fechas de los trimestres. Vienen las habituales: cámbialas si en tu comunidad o en tu centro son otras.</p>
        <TermFields terms={terms} set={(t) => { setTerms(t); setHols((h) => (h[0].from && h[0].to ? h : suggestHolidays(t))); }} />
        {!termsOk(terms) && <p className="warn">Revisa las fechas: cada trimestre tiene que empezar después de que acabe el anterior.</p>}
        <h3>Vacaciones y festivos</h3>
        <p className="hint">Esos días no cuentan para la asistencia ni salen en la planificación. Puedes añadir más después en el Planificador.</p>
        <table className="grid-mini">
          <thead><tr><th>Nombre</th><th>Desde</th><th>Hasta</th></tr></thead>
          <tbody>{hols.map((h, i) => (
            <tr key={i}>
              <td><input value={h.name} placeholder="p. ej. Fiesta local" onChange={(e) => setHols(hols.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></td>
              <td><input type="date" value={h.from} onChange={(e) => setHols(hols.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} /></td>
              <td><input type="date" value={h.to} onChange={(e) => setHols(hols.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} /></td>
            </tr>
          ))}</tbody>
        </table>
        <button onClick={() => setHols([...hols, { name: '', from: '', to: '' }])}>+ Otro día o periodo</button>
        <h3>Horario</h3>
        <label className="check"><input type="checkbox" checked={timetable} onChange={(e) => setTimetable(e.target.checked)} />
          Crear las franjas de un horario típico (9:00 a 14:00). Luego colocas tus clases en el Planificador.</label>
        {nav(() => setStep(3), 'Siguiente', !termsOk(terms))}
      </>}

      {step === 3 && <>
        <h2>Tu primer grupo</h2>
        <p className="hint">Puedes saltarte este paso y crear los grupos después.</p>
        <label className="field"><span>Nombre del grupo</span>
          <input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="p. ej. 3.º A" /></label>
        <label className="field"><span>Alumnos: uno por línea, «Apellidos, Nombre» o «Nombre Apellidos» (puedes pegar la lista de Raíces)</span>
          <textarea rows={8} value={names} onChange={(e) => setNames(e.target.value)} placeholder={'García López, Ana\nPérez Ruiz, Juan'} /></label>
        {students.length > 0 && <p className="hint">{students.length} alumno(s). Ejemplo: {students[0].lastName}, {students[0].firstName}</p>}
        <p><b>Asignaturas que das a este grupo</b> (se crea un cuaderno de notas por cada una):</p>
        <div className="row wrap">
          {SUBJECTS.map((s) => (
            <label key={s} className="check"><input type="checkbox" checked={subjects.includes(s)}
              onChange={(e) => setSubjects(e.target.checked ? [...subjects, s] : subjects.filter((x) => x !== s))} /> {s}</label>
          ))}
        </div>
        <label className="field"><span>Otras (separadas por comas)</span>
          <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="p. ej. Valores, Francés" /></label>
        {nav(() => setStep(4), 'Siguiente', !!group.trim() && !allSubjects.length && !students.length)}
      </>}

      {step === 4 && <>
        <h2>¡Listo!</h2>
        <ul>
          {p.name && <li>Firmarás los documentos como <b>{p.name}</b>{p.school ? <>, de <b>{p.school}</b></> : null}.</li>}
          <li>Curso: del <b>{terms[0].from.split('-').reverse().join('/')}</b> al <b>{terms[2].to.split('-').reverse().join('/')}</b>.</li>
          {group.trim() && <li>Grupo <b>{group.trim()}</b> con {students.length} alumno(s) y {allSubjects.length} cuaderno(s).</li>}
        </ul>
        <div className="card">
          <h3>Muy recomendable después</h3>
          <ol>
            <li><b>💾 Copias y datos › Google Drive:</b> guarda una copia en tu Drive y te deja usarlo en el móvil y en el ordenador.</li>
            <li><b>Instalar la app:</b> en el menú del navegador, «Instalar aplicación» o «Añadir a pantalla de inicio».</li>
            <li><b>Planificador:</b> coloca tus clases en el horario.</li>
            <li><b>Con Claude:</b> «📋 Instrucciones para Claude» (en Alumnos) te deja apuntar cosas contándoselas en un chat.</li>
          </ol>
        </div>
        <p className="hint">Todo esto lo puedes cambiar cuando quieras en 💾 Copias y datos › «🏫 Mis datos y curso».</p>
        {nav(finish, '✓ Empezar a usarlo')}
      </>}
    </div>
  );
}

/** «🏫 Mis datos y curso»: cambiar después lo que se puso en la bienvenida. */
export function ProfileModal({ onClose }: { onClose: () => void }) {
  const [p, setP] = useState<Profile>(profileOf());
  const [terms, setTerms] = useState(currentTerms());
  return (
    <Modal title="🏫 Mis datos y curso" onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <span className="spacer" />
      <button className="primary" disabled={!termsOk(terms)} onClick={() => { saveProfile({ ...p, terms }); onClose(); }}>Guardar</button>
    </>}>
      <DatosFields p={p} set={setP} />
      <h3>Fechas de los trimestres de este curso</h3>
      <TermFields terms={terms} set={setTerms} />
      {!termsOk(terms) && <p className="warn">Revisa las fechas: cada trimestre tiene que empezar después de que acabe el anterior.</p>}
      <p className="hint">Las vacaciones y los festivos se cambian en el Planificador.</p>
    </Modal>
  );
}

export const needsWelcome = (doc: Doc, groupsCount: number) => !groupsCount && !profileOf(doc).setupDone;
