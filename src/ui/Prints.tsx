import { useState } from 'react';
import { live } from '../model/grading';
import { groupPeriods } from '../model/junta';
import { DEFAULT_PRINTS, fillEmptyReports, markPrinted, prepareNow, printSettings, savePrintSettings, upcomingPrints } from '../model/prints';
import { transact } from '../model/store';
import { prepareTutoria, prepText } from '../model/tutoriaPrep';
import type { Doc, PrintItem } from '../model/types';
import { today } from './Attendance';
import { ask, notify } from './dialogs';
import { Modal } from './Modal';

const when = (it: { date: string; time?: string }) =>
  `${new Date(it.date + 'T12:00:00Z').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}${it.time ? ` · ${it.time}` : ''}`;
const fail = (e: unknown) => notify('No se pudo hacer el PDF: ' + (e as Error).message);

/** 🖨 Imprimir: lo que la app deja preparado antes de cada tutoría y de cada junta. */
export function PrintsView({ doc, onOpenGroup }: { doc: Doc; onOpenGroup: (groupId: string) => void }) {
  const t = today();
  const items = live(doc.prints ?? {}).sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
  const pending = items.filter((x) => !x.printed && x.date >= t);
  const done = items.filter((x) => x.printed || x.date < t).reverse().slice(0, 15);
  const next = upcomingPrints(doc, t);
  const [settings, setSettings] = useState(false);
  const [open, setOpen] = useState<PrintItem | null>(null);
  const p = printSettings(doc);
  return (
    <div className="panel">
      <div className="toolbar">
        <h2 style={{ margin: 0 }}>🖨 Imprimir</h2>
        <span className="spacer" />
        <button onClick={() => setSettings(true)}>⚙ Qué se prepara</button>
      </div>
      <p className="hint">
        {p.days} días antes de cada {[p.tutoria && 'tutoría con un alumno', p.junta && 'junta de evaluación'].filter(Boolean).join(' y de cada ')} del calendario,
        la app deja aquí lo que hay que llevar en papel y te pone la tarea «Revisar e imprimir» con aviso en el móvil la víspera a las {p.remindAt}.
        Se prepara al abrir la app (el aviso llega aunque esté cerrada).
      </p>
      {pending.length === 0 && <p className="hint">Ahora no hay nada pendiente de imprimir.</p>}
      <ul className="plain">
        {pending.map((it) => <PrintRow key={it.id} doc={doc} it={it} onOpen={() => setOpen(it)} onOpenGroup={onOpenGroup} />)}
      </ul>
      {next.length > 0 && <>
        <h3>Se prepararán más adelante</h3>
        <ul className="plain">
          {next.map(({ e, title }) => (
            <li key={e.id} className="row wrap">
              <span>{title}</span><span className="hint">{when({ date: e.date, time: e.start })}</span>
              <span className="spacer" /><button className="small" onClick={() => prepareNow(e, t)}>Preparar ya</button>
            </li>
          ))}
        </ul>
      </>}
      {done.length > 0 && <>
        <h3>Impresos o pasados</h3>
        <ul className="plain">{done.map((it) => <PrintRow key={it.id} doc={doc} it={it} onOpen={() => setOpen(it)} onOpenGroup={onOpenGroup} />)}</ul>
      </>}
      {open && doc.prints[open.id] && <TutoriaPrint doc={doc} it={doc.prints[open.id]} onClose={() => setOpen(null)} />}
      {settings && <PrintSettingsModal doc={doc} onClose={() => setSettings(false)} />}
    </div>
  );
}

function PrintRow({ doc, it, onOpen, onOpenGroup }: { doc: Doc; it: PrintItem; onOpen: () => void; onOpenGroup: (g: string) => void }) {
  const t = today();
  const remove = async () => { if (await ask(`¿Quitar «${it.title}» de Imprimir? No vuelve a prepararse.`)) transact('Quitar de Imprimir', (tx) => tx.remove('prints', it.id)); };
  return (
    <li className="card">
      <div className="row wrap">
        <b>{it.kind === 'tutoria' ? '👪' : '📋'} {it.title}</b>
        <span className="hint">{when(it)}</span>
        {it.printed && <span className="tag green">✓ Impreso</span>}
        <span className="spacer" />
        {it.kind === 'tutoria'
          ? <button className="primary" onClick={onOpen}>Ver e imprimir</button>
          : <JuntaButtons doc={doc} it={it} onOpenGroup={onOpenGroup} />}
        <button className="small" onClick={() => markPrinted(it.id, t, !it.printed)}>{it.printed ? 'Desmarcar' : '✓ Ya impreso'}</button>
        <button className="small" onClick={remove}>Quitar</button>
      </div>
    </li>
  );
}

function JuntaButtons({ doc, it, onOpenGroup }: { doc: Doc; it: PrintItem; onOpenGroup: (g: string) => void }) {
  const groups = live(doc.groups).sort((a, b) => a.order - b.order);
  if (!it.groupId) {
    return (
      <select value="" onChange={(e) => {
        const g = e.target.value; if (!g) return;
        transact('Grupo de la junta', (tx) => tx.patch('prints', it.id, { groupId: g }));
        const n = fillEmptyReports(doc, g, it.period ?? 'T1');
        notify(n ? `He preparado ${n} informes vacíos con las plantillas. Revísalos en la junta del grupo.` : 'Todos los alumnos tenían ya su informe.');
      }}>
        <option value="">¿De qué grupo?</option>
        {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    );
  }
  const periods = groupPeriods(doc, it.groupId);
  const period = it.period ?? 'T1';
  const label = periods.find((x) => x.key === period)?.label ?? period;
  const pdf = (f: () => Promise<void>) => f().catch(fail);
  return <>
    <select value={period} onChange={(e) => transact('Periodo de la junta', (tx) => tx.patch('prints', it.id, { period: e.target.value }))}>
      {periods.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
    </select>
    <button onClick={() => onOpenGroup(it.groupId!)}>Revisar informes</button>
    <button onClick={() => pdf(async () => (await import('../model/export')).exportReportsPdf(doc, it.groupId!, period, label, 'junta'))}>PDF junta</button>
    <button onClick={() => pdf(async () => (await import('../model/export')).exportReportsPdf(doc, it.groupId!, period, label, 'family'))}>PDF familias</button>
    <button onClick={() => pdf(async () => (await import('../model/export')).exportActaPdf(doc, it.groupId!, period, label))}>PDF acta</button>
  </>;
}

/** Guion de la tutoría (editable) y hoja de acta para firmar. */
function TutoriaPrint({ doc, it, onClose }: { doc: Doc; it: PrintItem; onClose: () => void }) {
  const auto = it.studentId && doc.students[it.studentId] ? prepText(prepareTutoria(doc, it.studentId, today())) : '';
  const [text, setText] = useState(it.text ?? auto);
  const [guion, setGuion] = useState(true);
  const [acta, setActa] = useState(true);
  const save = () => { if (text !== (it.text ?? auto)) transact('Guion de la tutoría', (tx) => tx.patch('prints', it.id, { text: text === auto ? undefined : text })); };
  const pdf = async () => {
    save();
    if (!it.studentId) return;
    (await import('../model/export')).exportTutoriaPdf(doc, it.studentId, it.date, it.time, text, { guion, acta }).catch(fail);
  };
  return (
    <Modal wide title={`🖨 ${it.title}`} onClose={() => { save(); onClose(); }} actions={<>
      {it.text && <button onClick={() => { setText(auto); transact('Guion de la tutoría', (tx) => tx.patch('prints', it.id, { text: undefined })); }}>Volver a generarlo</button>}
      <span className="spacer" />
      <button onClick={() => { save(); onClose(); }}>Cerrar</button>
      <button className="primary" disabled={!guion && !acta} onClick={pdf}>PDF para imprimir</button>
    </>}>
      <p className="hint">{when(it)}. El guion sale de la ficha del alumno (lo que va bien, cómo va en cada área, lo que se repite, el juego, acuerdos anteriores…). Puedes cambiarlo aquí; tus cambios se guardan.</p>
      <textarea rows={16} value={text} onChange={(e) => setText(e.target.value)} style={{ width: '100%' }} />
      <label className="check"><input type="checkbox" checked={guion} onChange={(e) => setGuion(e.target.checked)} /> Guion para ti</label>
      <label className="check"><input type="checkbox" checked={acta} onChange={(e) => setActa(e.target.checked)} /> Hoja de acta para rellenar y firmar con la familia</label>
    </Modal>
  );
}

function PrintSettingsModal({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const [p, setP] = useState(printSettings(doc));
  return (
    <Modal title="⚙ Qué se prepara para imprimir" onClose={onClose} actions={<>
      <button onClick={() => setP(DEFAULT_PRINTS)}>Por defecto</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => { savePrintSettings(p); onClose(); }}>Guardar</button>
    </>}>
      <label className="check"><input type="checkbox" checked={p.tutoria} onChange={(e) => setP({ ...p, tutoria: e.target.checked })} /> 👪 Tutorías con un alumno (guion y hoja de acta)</label>
      <label className="check"><input type="checkbox" checked={p.junta} onChange={(e) => setP({ ...p, junta: e.target.checked })} /> 📋 Juntas de evaluación (informes de los alumnos, de las familias y acta). Cuenta un evento del calendario cuyo título diga «junta» o «evaluación».</label>
      <div className="row wrap">
        <label className="field"><span>Días antes</span><input type="number" min={1} max={14} value={p.days} onChange={(e) => setP({ ...p, days: Math.max(1, Math.min(14, Number(e.target.value) || 2)) })} /></label>
        <label className="field"><span>Aviso en el móvil la víspera a las</span><input type="time" value={p.remindAt} onChange={(e) => setP({ ...p, remindAt: e.target.value || '20:00' })} /></label>
      </div>
      <p className="hint">Para que una tutoría cuente, el evento del calendario tiene que ser de tipo «Tutoría» y llevar el alumno.</p>
    </Modal>
  );
}
