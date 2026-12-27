import { useMemo, useState } from 'react';
import { live } from '../model/grading';
import { longDate, termRanges } from '../model/planner';
import { DOC_KINDS, docStatus, hasSupport, type DocKind, type DocOpts } from '../model/practicas';
import { exportPracticasPdf } from '../model/practicasPdf';
import { profileOf, saveProfile } from '../model/profile';
import type { Doc } from '../model/types';
import type { EventData } from '../model/calendar';
import { today } from './Attendance';
import { EventEditor } from './Calendar';
import { notify } from './dialogs';
import { allNotebooks } from './Planner';

/** 📁 Documentación: programación, diario, asistencia, reuniones y progreso, hechos con lo que ya hay en la app. */
export function DocsView({ doc, onDay, onAttendance }: {
  doc: Doc; onDay: (date: string, mode: 'day' | 'diary') => void; onAttendance: (date: string, groupId?: string) => void;
}) {
  const t = today();
  const terms = termRanges(t);
  const cur = Math.max(0, terms.findIndex((x) => t <= x.to));
  const [per, setPer] = useState(String(cur));
  const [from, setFrom] = useState(terms[cur].from);
  const [to, setTo] = useState(terms[cur].to);
  const [who, setWho] = useState('');
  const [initials, setInitials] = useState(false);
  const [onlySupport, setOnlySupport] = useState(false);
  const [meet, setMeet] = useState<EventData | null>(null);
  const [busy, setBusy] = useState(false);
  const p = profileOf(doc);
  const [name, setName] = useState(p.name ?? '');
  const [school, setSchool] = useState(p.school ?? '');
  const pick = (v: string) => {
    setPer(v);
    if (v === 'curso') { setFrom(terms[0].from); setTo(terms[2].to); }
    else if (v !== 'otro') { setFrom(terms[Number(v)].from); setTo(terms[Number(v)].to); }
  };
  const o: DocOpts = { from, to, initials, onlySupport, ...(who.startsWith('g:') ? { groupId: who.slice(2) } : who ? { notebookId: who.slice(2) } : {}) };
  const st = useMemo(() => docStatus(doc, o, t), [doc, from, to, who, onlySupport, t]);
  const make = async (k: DocKind[]) => {
    if (to < from) return notify('La fecha final es anterior a la inicial.');
    setBusy(true);
    try { await exportPracticasPdf(doc, k, o); } catch (e) { notify('No se pudo hacer el PDF: ' + (e as Error).message); } finally { setBusy(false); }
  };
  const groups = live(doc.groups).sort((a, b) => a.order - b.order);
  const unit: Record<DocKind, string> = { programacion: 'clases planificadas', diario: 'clases con diario', asistencia: 'días con lista pasada', reuniones: 'reuniones con sus acuerdos', progreso: 'asignaturas con notas' };
  const go = (k: DocKind, id: string) => {
    if (k === 'reuniones') setMeet(doc.events[id]);
    else if (k === 'asistencia') onAttendance(id, who.startsWith('g:') ? who.slice(2) : who ? doc.notebooks[who.slice(2)]?.groupId : undefined);
    else onDay(id, k === 'diario' ? 'diary' : 'day');
  };
  return (
    <div className="panel">
      <div className="toolbar">
        <h2 style={{ margin: 0 }}>📁 Documentación</h2>
        <span className="spacer" />
        <button onClick={() => setMeet({ title: '', date: t, kind: 'reunion', remind: [] })}>+ Apuntar una reunión</button>
        <button className="primary" disabled={busy} onClick={() => void make(DOC_KINDS.map((x) => x.k))}>⬇ Todo en un PDF</button>
      </div>
      <p className="hint">Los documentos que pide el centro se hacen solos con lo que ya apuntas en la app: aquí ves qué falta y los descargas al día.</p>
      <div className="row wrap">
        <label className="field"><span>Fechas</span>
          <select value={per} onChange={(e) => pick(e.target.value)}>
            {terms.map((x, i) => <option key={i} value={i}>{x.name}</option>)}
            <option value="curso">Todo el curso</option><option value="otro">Entre dos fechas…</option>
          </select></label>
        {per === 'otro' && <>
          <label className="field"><span>Desde</span><input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
          <label className="field"><span>Hasta</span><input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        </>}
        <label className="field"><span>De</span>
          <select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Todos mis grupos</option>
            {groups.map((g) => <option key={g.id} value={`g:${g.id}`}>{g.name}</option>)}
            {allNotebooks(doc).map((n) => <option key={n.id} value={`n:${n.id}`}>{n.label}</option>)}
          </select></label>
      </div>
      <div className="row wrap">
        <label className="check"><input type="checkbox" checked={initials} onChange={(e) => setInitials(e.target.checked)} /> Alumnos con iniciales</label>
        {live(doc.students).some(hasSupport) && <label className="check"><input type="checkbox" checked={onlySupport} onChange={(e) => setOnlySupport(e.target.checked)} /> Solo alumnado con apoyos (compensatoria, refuerzo, ACNEE)</label>}
      </div>
      {(!p.name || !p.school) && <div className="info-box">
        <b>Para la portada:</b>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre y apellidos" aria-label="Tu nombre y apellidos" />
        <input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="Nombre del centro" aria-label="Nombre del centro" />
        <button className="primary" disabled={!name.trim() && !school.trim()} onClick={() => saveProfile({ name: name.trim() || undefined, school: school.trim() || undefined })}>Guardar</button>
      </div>}
      {DOC_KINDS.map((d) => {
        const s = st[d.k];
        const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
        return (
          <div key={d.k} className="card doc-card">
            <div className="row wrap">
              <b>{d.icon} {d.label}</b>
              <span className="spacer" />
              <button disabled={busy} onClick={() => void make([d.k])}>⬇ PDF</button>
            </div>
            <small className="hint">Sale {d.from}.</small>
            {s.total > 0 ? <>
              <div className="doc-bar" role="img" aria-label={`${pct} %`}><span style={{ width: `${pct}%` }} /></div>
              <small>{s.done} de {s.total} {unit[d.k]}{from <= t && to > t ? ' hasta hoy' : ''}</small>
            </> : <small>{from > t ? 'Todavía no ha empezado.' : 'Aún no hay nada en estas fechas.'}</small>}
            {s.missing.length > 0 && <details><summary>Qué falta ({s.missing.length})</summary>
              <div className="chips">{[...s.missing].reverse().slice(0, 60).map((id) => (
                <button key={id} className="chip" onClick={() => go(d.k, id)}>{d.k === 'reuniones' ? doc.events[id]?.title : longDate(id)}</button>))}</div>
            </details>}
          </div>
        );
      })}
      {meet && <EventEditor key={meet.id ?? 'new'} doc={doc} initial={meet} onClose={() => setMeet(null)} />}
    </div>
  );
}
