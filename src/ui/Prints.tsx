import { useState } from 'react';
import { isNativeApp, nativeError, nativeSave } from '../native';
import { live } from '../model/grading';
import { groupPeriods } from '../model/junta';
import { addStudentDoc, addUploadedDoc, docTemplates, removeTemplate, saveAsTemplate, DEFAULT_PRINTS, fillEmptyReports, markPrinted, prepareNow, printSettings, savePrintSettings, upcomingPrints } from '../model/prints';
import { getDoc, transact } from '../model/store';
import { STUDENT_DOCS, studentDocText, type StudentDocKind } from '../model/studentDocs';
import { prepareTutoria, prepText } from '../model/tutoriaPrep';
import { meetingText } from '../model/reunion';
import type { Doc, PrintItem } from '../model/types';
import { today } from './Attendance';
import { ask, notify } from './dialogs';
import { Modal } from './Modal';
import { fileUrl } from '../model/files';
import { bundlePdf, clampCopies, printHints, type BundlePart } from '../model/printBundle';
import { classReportPending, classReportText, dayClasses, saveClassNote } from '../model/classReport';

const when = (it: { date: string; time?: string }) =>
  `${new Date(it.date + 'T12:00:00Z').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}${it.time ? ` · ${it.time}` : ''}`;
const fail = (e: unknown) => notify('No se pudo hacer el PDF: ' + (e as Error).message);

/** 🖨 Imprimir: lo que la app deja preparado antes de cada tutoría y de cada junta. */
export function PrintsView({ doc, onOpenGroup }: { doc: Doc; onOpenGroup: (groupId: string) => void }) {
  const t = today();
  const items = live(doc.prints ?? {}).sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
  const isPending = (x: PrintItem) => !x.printed && ((!x.eventId && x.kind !== 'clases') || x.date >= t);
  const pending = items.filter(isPending);
  const done = items.filter((x) => !isPending(x)).reverse().slice(0, 15);
  const next = upcomingPrints(doc, t);
  const [settings, setSettings] = useState(false);
  const [newDoc, setNewDoc] = useState(false);
  const [open, setOpen] = useState<PrintItem | null>(null);
  const [upload, setUpload] = useState(false);
  const [bundle, setBundle] = useState(false);
  const p = printSettings(doc);
  return (
    <div className="panel">
      <div className="toolbar">
        <h2 style={{ margin: 0 }}>🖨 Imprimir</h2>
        <span className="spacer" />
        {pending.length > 0 && <button className="primary" onClick={() => setBundle(true)}>📥 Descargar todo junto</button>}
        <button className="primary" onClick={() => setNewDoc(true)}>+ Preparar un documento</button>
        <button className="primary" onClick={() => setUpload(true)}>📎 Subir documento</button>
        <button onClick={() => setSettings(true)}>⚙ Qué se prepara</button>
      </div>
      <p className="hint">
        {p.days} días antes de cada {[p.tutoria && 'tutoría con un alumno', p.junta && 'junta de evaluación'].filter(Boolean).join(' y de cada ')} del calendario,
        la app deja aquí lo que hay que llevar en papel y te pone la tarea «Revisar e imprimir» con aviso en el móvil la víspera a las {p.remindAt}.
        Se prepara al abrir la app (el aviso llega aunque esté cerrada). Para otros papeles (absentismo, lo que pasó un día, seguimiento),
        pulsa «+ Preparar un documento» o pídeselo a Claude. Si ya lo tienes hecho (un PDF, un Word o una foto), pulsa «📎 Subir documento».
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
      {open && doc.prints[open.id] && (doc.prints[open.id].kind === 'clases'
        ? <ClassReport doc={doc} it={doc.prints[open.id]} onClose={() => setOpen(null)} />
        : doc.prints[open.id].kind === 'tutoria'
        ? <TutoriaPrint doc={doc} it={doc.prints[open.id]} onClose={() => setOpen(null)} />
        : doc.prints[open.id].kind === 'reunion'
        ? <MeetingPrint doc={doc} it={doc.prints[open.id]} onClose={() => setOpen(null)} />
        : <TextPrint doc={doc} it={doc.prints[open.id]} onClose={() => setOpen(null)} />)}
      {newDoc && <NewDocModal doc={doc} onClose={() => setNewDoc(false)} onCreated={(id) => { setNewDoc(false); setOpen(getPrint(id)); }} />}
      {settings && <PrintSettingsModal doc={doc} onClose={() => setSettings(false)} />}
      {bundle && <BundleModal doc={doc} items={pending} onClose={() => setBundle(false)} />}
      {upload && <UploadModal doc={doc} onClose={() => setUpload(false)} />}
    </div>
  );
}

const WORD = /\.(docx?|odt|rtf|txt)$/i;

/** Los PDF (o la foto) de un documento de Imprimir, tal como saldrían al pulsar su botón. */
async function blobsOf(doc: Doc, it: PrintItem): Promise<Blob[]> {
  if (it.kind === 'archivo') {
    const url = it.fileId ? await fileUrl(it.fileId) : null;
    if (!url) return [];
    const b = await (await fetch(url)).blob();
    const name = it.fileName ?? it.fileId ?? '';
    return [b.type ? b : new Blob([b], { type: /\.pdf$/i.test(name) ? 'application/pdf' : /\.png$/i.test(name) ? 'image/png' : 'image/jpeg' })];
  }
  const ex = await import('../model/export');
  return ex.capturing(async () => {
    if (it.kind === 'junta') {
      if (!it.groupId) return;
      const period = it.period ?? 'T1';
      const label = groupPeriods(doc, it.groupId).find((x) => x.key === period)?.label ?? period;
      await ex.exportReportsPdf(doc, it.groupId, period, label, 'junta');
      await ex.exportReportsPdf(doc, it.groupId, period, label, 'family');
      await ex.exportActaPdf(doc, it.groupId, period, label);
    } else if (it.kind === 'tutoria') {
      if (!it.studentId || !doc.students[it.studentId]) return;
      await ex.exportTutoriaPdf(doc, it.studentId, it.date, it.time, it.text ?? prepText(prepareTutoria(doc, it.studentId, today())), { guion: true, acta: true });
    } else if (it.kind === 'clases') await ex.exportTextPdf(classReportText(doc, it.date), `informe_clases_${it.date}`);
    else {
      const e = it.eventId ? doc.events[it.eventId] : undefined;
      await ex.exportTextPdf(it.text ?? (it.kind === 'reunion' && e && !e._del ? meetingText(doc, e, today()) : ''), it.title);
    }
  });
}

/** 📥 Todo lo pendiente en un solo PDF, con las copias de cada documento ya repetidas. */
function BundleModal({ doc, items, onClose }: { doc: Doc; items: PrintItem[]; onClose: () => void }) {
  const [rows, setRows] = useState(() => items.map((it) => {
    const no = it.kind === 'archivo' && WORD.test(it.fileName ?? '') ? 'Es un Word o un texto: imprímelo aparte.' : it.kind === 'junta' && !it.groupId ? 'Falta decir de qué grupo es.' : '';
    return { it, no, on: !no && !(it.kind === 'clases' && classReportPending(doc, it.date) > 0), ...printHints(it.title) };
  }));
  const [duplex, setDuplex] = useState(true);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<{ ids: string[]; pages: number; sheets: number; failed: string[] } | null>(null);
  const patch = (id: string, x: Partial<(typeof rows)[number]>) => { setResult(null); setRows((rs) => rs.map((r) => (r.it.id === id ? { ...r, ...x } : r))); };
  const chosen = rows.filter((r) => r.on);
  const run = async () => {
    setResult(null);
    try {
      const parts: BundlePart[] = [], failed: string[] = [];
      for (const r of chosen) {
        setBusy(`Preparando «${r.it.title}»…`);
        const blobs = await blobsOf(doc, r.it).catch(() => []);
        if (!blobs.length) failed.push(r.it.title);
        for (const blob of blobs) parts.push({ title: r.it.title, blob, copies: r.copies, oneSided: r.oneSided });
      }
      setBusy('Uniendo todo…');
      const b = await bundlePdf(parts, duplex);
      const bad = [...new Set([...failed, ...b.failed])];
      if (b.pages) (await import('../model/export')).downloadBlob(b.blob, `Imprimir_todo_${today()}.pdf`);
      setResult({ ids: chosen.filter((r) => !bad.includes(r.it.title)).map((r) => r.it.id), pages: b.pages, sheets: b.sheets, failed: bad });
    } catch (e) { fail(e); } finally { setBusy(''); }
  };
  return (
    <Modal wide title="📥 Descargar todo junto" onClose={onClose} actions={<>
      {!!result?.ids.length && <button onClick={() => { result.ids.forEach((id) => markPrinted(id, today())); onClose(); }}>✓ Ya está todo impreso</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cerrar</button>
      <button className="primary" disabled={!chosen.length || !!busy} onClick={run}>⬇ Descargar un PDF</button>
    </>}>
      <p className="hint">Sale un solo PDF con todo seguido y las copias ya repetidas: en la impresora, pide <b>1 copia</b>. Revisa cuántas necesitas de cada uno.</p>
      {busy && <p className="hint">{busy}</p>}
      {result && result.pages > 0 && <p><b>Descargado: {result.sheets} folios.</b> Cuando lo hayas impreso, pulsa «✓ Ya está todo impreso».</p>}
      {!!result?.failed.length && <p className="error">No he podido incluir: {result.failed.join(', ')}. Imprímelo aparte desde su botón.</p>}
      <label className="check"><input type="checkbox" checked={duplex} onChange={(e) => { setResult(null); setDuplex(e.target.checked); }} /> Voy a imprimir a doble cara (cada copia empieza en un folio nuevo, y lo que va a una cara lleva el reverso en blanco)</label>
      <ul className="plain">
        {rows.map((r) => (
          <li key={r.it.id} className="card">
            <label className="check"><input type="checkbox" checked={r.on} disabled={!!r.no} onChange={(e) => patch(r.it.id, { on: e.target.checked })} /> <b>{r.it.title}</b></label>
            {r.no ? <p className="hint">{r.no}</p> : r.on && <div className="row wrap">
              <label className="field"><span>Copias</span><input type="number" min={1} max={200} style={{ width: 80 }} value={r.copies || ''} onChange={(e) => patch(r.it.id, { copies: Number(e.target.value) })} onBlur={() => patch(r.it.id, { copies: clampCopies(r.copies) })} /></label>
              {duplex && <label className="check"><input type="checkbox" checked={r.oneSided} onChange={(e) => patch(r.it.id, { oneSided: e.target.checked })} /> A una cara</label>}
            </div>}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function PrintRow({ doc, it, onOpen, onOpenGroup }: { doc: Doc; it: PrintItem; onOpen: () => void; onOpenGroup: (g: string) => void }) {
  const t = today();
  const remove = async () => { if (await ask(`¿Quitar «${it.title}» de Imprimir? No vuelve a prepararse.`)) transact('Quitar de Imprimir', (tx) => tx.remove('prints', it.id)); };
  return (
    <li className="card">
      <div className="row wrap">
        <b>{it.kind === 'tutoria' ? '👪' : it.kind === 'reunion' ? '🤝' : it.kind === 'junta' ? '📋' : it.kind === 'archivo' ? '📎' : it.kind === 'clases' ? '📝' : STUDENT_DOCS.find((d) => d.kind === it.kind)?.icon} {it.title}</b>
        {(it.eventId || it.kind === 'archivo' || it.kind === 'clases') && <span className="hint">{it.kind === 'archivo' ? `para el ${when({ date: it.date })}` : it.kind === 'clases' ? when({ date: it.date }) : when(it)}</span>}
        {it.kind === 'clases' && (classReportPending(doc, it.date) ? <span className="tag">faltan {classReportPending(doc, it.date)} por rellenar</span> : <span className="tag green">✓ Rellenado</span>)}
        {it.kind === 'archivo' && (it.studentId && doc.students[it.studentId]
          ? <span className="tag">{doc.students[it.studentId].firstName} {doc.students[it.studentId].lastName}</span>
          : it.groupId && doc.groups[it.groupId] && <span className="tag">{doc.groups[it.groupId].name}</span>)}
        {it.printed && <span className="tag green">✓ Impreso</span>}
        <span className="spacer" />
        {it.kind === 'junta'
          ? <JuntaButtons doc={doc} it={it} onOpenGroup={onOpenGroup} />
          : it.kind === 'archivo' ? <button className="primary" onClick={() => openFile(it)}>🖨 Imprimir</button>
          : <button className="primary" onClick={onOpen}>{it.kind === 'clases' ? 'Rellenar e imprimir' : 'Revisar e imprimir'}</button>}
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
  const pdf = async (f: (ex: typeof import('../model/export')) => Promise<void>) => {
    const ex = await import('../model/export');
    await ex.printing(() => f(ex)).catch(fail);
  };
  return <>
    <select value={period} onChange={(e) => transact('Periodo de la junta', (tx) => tx.patch('prints', it.id, { period: e.target.value }))}>
      {periods.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
    </select>
    <button onClick={() => onOpenGroup(it.groupId!)}>Revisar informes</button>
    <button onClick={() => pdf((ex) => ex.exportReportsPdf(doc, it.groupId!, period, label, 'junta'))}>🖨 Junta</button>
    <button onClick={() => pdf((ex) => ex.exportReportsPdf(doc, it.groupId!, period, label, 'family'))}>🖨 Familias</button>
    <button onClick={() => pdf((ex) => ex.exportActaPdf(doc, it.groupId!, period, label))}>🖨 Acta</button>
  </>;
}

/** Borrador de una reunión sobre alumnos: se rehace solo con lo último apuntado hasta que lo cambies a mano. */
export function MeetingPrint({ doc, it, onClose }: { doc: Doc; it: PrintItem; onClose: () => void }) {
  const e = it.eventId ? doc.events[it.eventId] : undefined;
  const auto = e && !e._del ? meetingText(doc, e, today()) : '';
  const [text, setText] = useState(it.text ?? auto);
  const save = () => { if (text !== (it.text ?? auto)) transact('Borrador de la reunión', (tx) => tx.patch('prints', it.id, { text: text === auto ? undefined : text })); };
  const pdf = async (toPrinter = true) => {
    save();
    const ex = await import('../model/export');
    await (toPrinter ? ex.printing(run) : run()).catch(fail);
    function run() { return ex.exportTextPdf(text, it.title); }
  };
  return (
    <Modal wide title={`🤝 ${it.title}`} onClose={() => { save(); onClose(); }} actions={<>
      {it.text && <button onClick={() => { setText(auto); transact('Borrador de la reunión', (tx) => tx.patch('prints', it.id, { text: undefined })); }}>Volver a generarlo</button>}
      <span className="spacer" />
      <button onClick={() => { save(); onClose(); }}>Cerrar</button>
      <button onClick={() => pdf(false)}>⬇ PDF</button>
      <button className="primary" onClick={() => pdf()}>🖨 Imprimir</button>
    </>}>
      <p className="hint">{when(it)}. Sale de las fichas de los alumnos nombrados en el evento. Puedes añadir o quitar lo que quieras; tus cambios se guardan.</p>
      <textarea rows={18} value={text} onChange={(x) => setText(x.target.value)} style={{ width: '100%' }} />
    </Modal>
  );
}

/** Guion de la tutoría (editable) y hoja de acta para firmar. */
function TutoriaPrint({ doc, it, onClose }: { doc: Doc; it: PrintItem; onClose: () => void }) {
  const auto = it.studentId && doc.students[it.studentId] ? prepText(prepareTutoria(doc, it.studentId, today())) : '';
  const [text, setText] = useState(it.text ?? auto);
  const [guion, setGuion] = useState(true);
  const [acta, setActa] = useState(true);
  const save = () => { if (text !== (it.text ?? auto)) transact('Guion de la tutoría', (tx) => tx.patch('prints', it.id, { text: text === auto ? undefined : text })); };
  const pdf = async (toPrinter = true) => {
    save();
    if (!it.studentId) return;
    const ex = await import('../model/export');
    await (toPrinter ? ex.printing(run) : run()).catch(fail);
    function run() { return ex.exportTutoriaPdf(doc, it.studentId!, it.date, it.time, text, { guion, acta }); }
  };
  return (
    <Modal wide title={`🖨 ${it.title}`} onClose={() => { save(); onClose(); }} actions={<>
      {it.text && <button onClick={() => { setText(auto); transact('Guion de la tutoría', (tx) => tx.patch('prints', it.id, { text: undefined })); }}>Volver a generarlo</button>}
      <span className="spacer" />
      <button onClick={() => { save(); onClose(); }}>Cerrar</button>
      <button disabled={!guion && !acta} onClick={() => pdf(false)}>⬇ PDF</button>
      <button className="primary" disabled={!guion && !acta} onClick={() => pdf()}>🖨 Imprimir</button>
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
      <label className="check"><input type="checkbox" checked={p.clases !== false} onChange={(e) => setP({ ...p, clases: e.target.checked })} /> 📝 Informe de clases de cada día (lo que se trabaja y cómo ha ido)</label>
      {p.clases !== false && <label className="field"><span>Recordatorio para rellenarlo a las</span><input type="time" value={p.clasesAt || '14:00'} onChange={(e) => setP({ ...p, clasesAt: e.target.value || '14:00' })} /></label>}
      <p className="hint">Para que una tutoría cuente, el evento del calendario tiene que ser de tipo «Tutoría» y llevar el alumno.</p>
    </Modal>
  );
}

const getPrint = (id: string) => getDoc().prints[id];

/** Documento de texto (absentismo, un día, seguimiento): se revisa, se cambia y se imprime. */
function TextPrint({ doc, it, onClose }: { doc: Doc; it: PrintItem; onClose: () => void }) {
  const [text, setText] = useState(it.text ?? '');
  const save = () => { if (text !== (it.text ?? '')) transact('Texto del documento', (tx) => tx.patch('prints', it.id, { text })); };
  const regen = async () => {
    if (!it.studentId || !it.from) return;
    if (!(await ask('¿Volver a generarlo con los datos de ahora? Se pierde lo que hayas cambiado a mano.'))) return;
    const t = studentDocText(getDoc(), it.kind as StudentDocKind, it.studentId, it.from, it.to ?? it.from);
    setText(t); transact('Texto del documento', (tx) => tx.patch('prints', it.id, { text: t }));
  };
  const pdf = async (toPrinter = true) => {
    save();
    const ex = await import('../model/export');
    const run = () => ex.exportTextPdf(text, it.title);
    await (toPrinter ? ex.printing(run) : run()).catch(fail);
  };
  const [tplName, setTplName] = useState<string | null>(null);
  return (
    <Modal wide title={`🖨 ${it.title}`} onClose={() => { save(); onClose(); }} actions={<>
      {!it.tplId && <button onClick={regen}>Volver a generarlo</button>}
      <button onClick={() => setTplName(it.title.split(' · ')[0])}>💾 Guardar como plantilla</button>
      <span className="spacer" />
      <button onClick={() => { save(); onClose(); }}>Cerrar</button>
      <button onClick={() => pdf(false)}>⬇ PDF</button>
      <button className="primary" onClick={() => pdf()}>🖨 Imprimir</button>
    </>}>
      <p className="hint">Sale de lo apuntado en la app. Revísalo y completa lo que falta (donde pone «…»). Tus cambios se guardan.</p>
      {tplName !== null && (
        <div className="card">
          <p className="hint">La próxima vez que te pidan esto, en «+ Preparar un documento» sale ya hecho con los datos del alumno que elijas. El nombre, el grupo y las fechas de este documento pasan a ser huecos que se rellenan solos.</p>
          <div className="row wrap">
            <label className="field"><span>Nombre de la plantilla</span><input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Informe para Servicios Sociales" /></label>
            <button className="primary" disabled={!tplName.trim()} onClick={() => { saveAsTemplate(it, text, tplName); setTplName(null); notify(`Guardada la plantilla «${tplName.trim()}».`); }}>Guardar</button>
            <button onClick={() => setTplName(null)}>Cancelar</button>
          </div>
        </div>
      )}
      <textarea rows={22} value={text} onChange={(e) => setText(e.target.value)} style={{ width: '100%', fontFamily: 'inherit' }} />
      <p className="hint">Huecos que se rellenan solos en las plantillas: {'{alumno} {nombre} {grupo} {desde} {hasta} {hoy} {faltas} {faltas_justificadas} {retrasos} {porcentaje_ausencia} {dias_lectivos} {anotaciones} {positivas} {negativas} {notas} {castigos} {familia} {areas} {fuertes} {trabajar} {se_repite}'}.</p>
    </Modal>
  );
}

function NewDocModal({ doc, onClose, onCreated }: { doc: Doc; onClose: () => void; onCreated: (id: string) => void }) {
  const t = today();
  const groups = live(doc.groups).sort((a, b) => a.order - b.order);
  const tpls = docTemplates(doc);
  const [kind, setKind] = useState<StudentDocKind>('libre');
  const [tplId, setTplId] = useState('');
  const [title, setTitle] = useState('');
  const [groupId, setGroupId] = useState(groups[0]?.id ?? '');
  const [studentId, setStudentId] = useState('');
  const term = (() => { const m = Number(t.slice(5, 7)), y = Number(t.slice(0, 4)); return m >= 9 ? `${y}-09-01` : m <= 3 ? `${y}-01-01` : `${y}-04-01`; })();
  const [from, setFrom] = useState(term);
  const [to, setTo] = useState(t);
  const [day, setDay] = useState(t);
  const info = tplId ? { range: true } : STUDENT_DOCS.find((d) => d.kind === kind)!;
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const ok = studentId && (info.range ? from && to && from <= to : !!day);
  return (
    <Modal title="+ Preparar un documento" onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!ok} onClick={() => onCreated(addStudentDoc(tplId ? 'libre' : kind, studentId, info.range ? from : day, info.range ? to : day, t, undefined, { title, tplId: tplId || undefined }))}>Preparar</button>
    </>}>
      <div className="seg wrap">{STUDENT_DOCS.map((d) => <button key={d.kind} className={!tplId && d.kind === kind ? 'on' : ''} onClick={() => { setKind(d.kind); setTplId(''); }}>{d.icon} {d.name}</button>)}</div>
      {tpls.length > 0 && <div className="seg wrap">{tpls.map((x) => (
        <span key={x.id}><button className={tplId === x.id ? 'on' : ''} onClick={() => setTplId(x.id)}>💾 {x.name}</button>
          <button className="small" title="Quitar plantilla" onClick={async () => { if (await ask(`¿Quitar la plantilla «${x.name}»?`)) { removeTemplate(x.id); if (tplId === x.id) setTplId(''); } }}>×</button></span>))}</div>}
      {!tplId && kind === 'libre' && <label className="field"><span>¿Qué te piden? (será el título)</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Informe para Servicios Sociales, para orientación, para inspección…" /></label>}
      <div className="row wrap">
        <label className="field"><span>Grupo</span><select value={groupId} onChange={(e) => { setGroupId(e.target.value); setStudentId(''); }}>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        <label className="field"><span>Alumno/a</span><select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
          <option value="">Elige…</option>{students.map((s) => <option key={s.id} value={s.id}>{s.lastName}, {s.firstName}</option>)}</select></label>
      </div>
      {info.range
        ? <div className="row wrap">
            <label className="field"><span>Desde</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field"><span>Hasta</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
        : <label className="field"><span>Día</span><input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>}
      <p className="hint">{tplId ? 'Tu plantilla, rellena con los datos de este alumno en esas fechas.' : kind === 'libre' ? 'Para cualquier cosa que te pidan: un borrador con todo lo apuntado del alumno en esas fechas (asistencia, áreas, anotaciones, notas, castigos, familia, lo que se repite). Dejas lo que te piden y borras el resto. Si lo vas a necesitar más veces, guárdalo como plantilla.' : kind === 'absentismo' ? 'Faltas y retrasos con sus fechas, días lectivos, porcentaje y contactos con la familia.'
        : kind === 'dia' ? 'Asistencia, las clases de ese día y lo que se hizo, lo apuntado del alumno (anotaciones, notas, castigos), contacto con la familia y un hueco para describir lo que pasó.'
        : 'Cómo va en cada área, puntos fuertes, lo que hay que trabajar, lo que se repite, asistencia y conducta.'}</p>
    </Modal>
  );
}

/** Documento subido: abre directamente la ventana de imprimir. Un Word se descarga (el navegador no sabe imprimirlo). */
async function openFile(it: PrintItem) {
  if (!it.fileId) return;
  const url = await fileUrl(it.fileId);
  if (!url) {
    notify('Este documento se subió en otro dispositivo y aún no está en Drive. Abre la app en ese dispositivo para que se sincronice y vuelve a probar.');
    return;
  }
  const name = it.fileName ?? it.fileId;
  const blob = await (await fetch(url)).blob();
  if (/\.(docx?|odt|rtf)$/i.test(name)) {
    if (isNativeApp()) { void nativeSave(blob, name).catch(nativeError); return; }
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    notify('Los Word no se pueden imprimir desde el navegador: se ha descargado. Ábrelo con Word (o Google Docs) e imprímelo desde ahí.');
    return;
  }
  const type = blob.type || (/\.pdf$/i.test(name) ? 'application/pdf' : /\.png$/i.test(name) ? 'image/png' : 'image/jpeg');
  (await import('../model/export')).printBlob(blob.type ? blob : new Blob([blob], { type }), name);
}

function UploadModal({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const t = today();
  const groups = live(doc.groups).sort((a, b) => a.order - b.order);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(t);
  const [groupId, setGroupId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [busy, setBusy] = useState(false);
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const tooBig = !!file && file.size > 25 * 1024 * 1024;
  const save = async () => {
    if (!file) return;
    setBusy(true);
    try {
      await addUploadedDoc(file, t, { title, date, studentId: studentId || undefined, groupId: groupId || undefined });
      onClose();
    } catch (e) { notify('No se pudo guardar el documento: ' + (e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Modal title="📎 Subir documento" onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!file || tooBig || busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar en Imprimir'}</button>
    </>}>
      <label className="field"><span>Documento (PDF, Word o foto)</span>
        <input type="file" accept=".pdf,.doc,.docx,.odt,.rtf,.txt,image/*,application/pdf" onChange={(e) => {
          const f = e.target.files?.[0] ?? null; setFile(f);
          if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, ''));
        }} /></label>
      {tooBig && <p className="error">Es demasiado grande (más de 25 MB).</p>}
      <label className="field"><span>Título</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Autorización de la excursión, circular para las familias…" /></label>
      <label className="field"><span>¿Para cuándo lo necesitas?</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <div className="row wrap">
        <label className="field"><span>Grupo (opcional)</span><select value={groupId} onChange={(e) => { setGroupId(e.target.value); setStudentId(''); }}>
          <option value="">—</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        {groupId && <label className="field"><span>Alumno/a (opcional)</span><select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
          <option value="">— Todo el grupo —</option>{students.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName}</option>)}</select></label>}
      </div>
      <p className="hint">Se queda en «🖨 Imprimir» hasta que pulses «✓ Ya impreso». Con Drive conectado se sube a tu carpeta del cuaderno, así que también lo puedes abrir desde el móvil o el ordenador del cole.</p>
    </Modal>
  );
}

/** 📝 Informe de clases del día: lo que se trabaja en cada clase (de la planificación) y cómo ha ido. */
function ClassReport({ doc, it, onClose }: { doc: Doc; it: PrintItem; onClose: () => void }) {
  const t = today();
  const classes = dayClasses(doc, it.date);
  const pdf = async (toPrinter = true) => {
    const ex = await import('../model/export');
    const run = () => ex.exportTextPdf(classReportText(getDoc(), it.date), `informe_clases_${it.date}`);
    await (toPrinter ? ex.printing(run) : run()).catch(fail);
  };
  return (
    <Modal wide title={`📝 Informe de clases · ${when({ date: it.date })}`} onClose={onClose} actions={<>
      <span className="spacer" />
      <button onClick={onClose}>Cerrar</button>
      <button onClick={() => pdf(false)}>⬇ PDF</button>
      <button className="primary" onClick={() => pdf()}>🖨 Imprimir</button>
    </>}>
      <p className="hint">«Contenidos» sale de lo que pusiste en la planificación de cada clase; si lo cambias aquí, se cambia también allí. Escribe en «Cómo ha ido» al acabar el día. Se guarda solo.</p>
      {classes.length === 0 && <p className="hint">Hoy no hay clases en tu horario.</p>}
      {classes.map((c) => (
        <div key={c.periodId} className="card">
          <b>{c.time && `${c.time} · `}{c.label}{c.session?.title ? ` · ${c.session.title}` : ''}</b>
          <ClassField label="Contenidos que se trabajan" value={c.session?.plan ?? ''} onSave={(v) => saveClassNote(it.date, c.periodId, c.notebookId, { plan: v }, t)} />
          <ClassField label="Cómo ha ido" value={c.session?.diary ?? ''} placeholder="Si se ha podido dar todo, cómo han respondido, qué ha costado, incidencias…" onSave={(v) => saveClassNote(it.date, c.periodId, c.notebookId, { diary: v }, t)} />
        </div>
      ))}
    </Modal>
  );
}

function ClassField({ label, value, placeholder, onSave }: { label: string; value: string; placeholder?: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <label className="field" style={{ display: 'block' }}><span>{label}</span>
      <textarea rows={2} style={{ width: '100%' }} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== value) onSave(v); }} />
    </label>
  );
}
