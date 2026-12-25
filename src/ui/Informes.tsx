import { useEffect, useRef, useState } from 'react';
import { profileOf } from '../model/profile';
import { assignGameCodes, DEFAULT_GAME_URL, fetchGame, gameConn, gamePanelUrl, parseCodeList, setGameConn } from '../model/game';
import { todayISO } from '../model/familyLog';
import {
  actaOf, addMeasure, compose, DEFAULT_TPLS, factsOf, MARKERS, noteOf, patchReport, reviewMeasure, saveTemplates, setActa,
  suggestProfiles, templatesOf, type Facts,
} from '../model/informe';
import { groupPeriods, groupSheet, studentsOfGroup } from '../model/junta';
import { downloadBlob, exportActaPdf, exportReportsPdf } from '../model/export';
import { AREAS, CARACT, COUNT_LABELS, caractOf, countsFromCuaderno, fillActaDocx, parseRaices, type Counts } from '../model/actaCentro';
import { saveFile } from '../model/files';
import { newResourceId, saveResource } from '../model/resources';
import type { Doc, Measure, ReportTpl } from '../model/types';
import { ask, notify } from './dialogs';
import { fullName } from './Grid';
import { GroupSheet, PeriodSelect } from './Junta';
import { Modal } from './Modal';

/** Pestaña «Junta» del grupo: hoja de notas, informes por alumno y acta. */
export function GroupJunta({ doc, groupId }: { doc: Doc; groupId: string }) {
  const [sub, setSub] = useState<'hoja' | 'informes' | 'acta'>('hoja');
  return (
    <div>
      <div className="seg">
        <button className={sub === 'hoja' ? 'on' : ''} onClick={() => setSub('hoja')}>📊 Hoja de notas</button>
        <button className={sub === 'informes' ? 'on' : ''} onClick={() => setSub('informes')}>📝 Informes por alumno</button>
        <button className={sub === 'acta' ? 'on' : ''} onClick={() => setSub('acta')}>📄 Acta</button>
      </div>
      {sub === 'hoja' ? <GroupSheet doc={doc} groupId={groupId} /> : sub === 'informes' ? <Reports doc={doc} groupId={groupId} /> : <Acta doc={doc} groupId={groupId} />}
    </div>
  );
}

function defaultPeriod(doc: Doc, groupId: string) {
  const ps = groupPeriods(doc, groupId);
  const m = Number(todayISO().slice(5, 7));
  const k = m >= 9 ? 'T1' : m <= 3 ? 'T2' : 'T3';
  return ps.find((p) => p.key === k)?.key ?? ps[0]?.key ?? 'F';
}

function Reports({ doc, groupId }: { doc: Doc; groupId: string }) {
  const periods = groupPeriods(doc, groupId);
  const [key, setKey] = useState(() => defaultPeriod(doc, groupId));
  const [open, setOpen] = useState<string | null>(null);
  const [tpls, setTpls] = useState(false);
  const [game, setGame] = useState(false);
  // Con el juego conectado en este dispositivo, los datos se traen solos (como mucho, cada 6 horas).
  useEffect(() => {
    const c = gameConn();
    if (c && (!c.last || Date.now() - c.last > 6 * 3600e3)) fetchGame(doc, c).catch(() => { /* se ve al pulsar 🎮 */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const label = periods.find((p) => p.key === key)?.label ?? key;
  const students = studentsOfGroup(doc, groupId);
  const all = templatesOf(doc);
  const facts = students.map((s) => factsOf(doc, groupId, key, s.id));

  const fillEmpty = async () => {
    const todo = facts.filter((f) => !f.note?.report && !f.note?.family);
    if (!todo.length) return notify('Todos los alumnos tienen ya su informe. Ábrelos para cambiarlos.');
    if (!(await ask(`Se van a rellenar ${todo.length} informes vacíos con las plantillas sugeridas. Los que ya tienen texto no se tocan. ¿Seguir?`))) return;
    for (const f of todo) {
      const profiles = f.note?.profiles ?? suggestProfiles(f);
      const t = compose(doc, f, profiles);
      patchReport(groupId, key, f.s.id, { profiles, report: t.junta, family: t.family }, 'Rellenar informes');
    }
  };

  return (
    <div className="junta">
      <div className="toolbar small">
        <PeriodSelect periods={periods} value={key} onChange={setKey} />
        <span className="spacer" />
        <button onClick={() => setGame(true)}>🎮 Juego</button>
        <button onClick={() => setTpls(true)}>🧩 Plantillas</button>
        <button onClick={fillEmpty}>✦ Rellenar los vacíos</button>
        <button onClick={() => exportReportsPdf(doc, groupId, key, label, 'junta').catch((e) => notify('No se pudo exportar: ' + (e as Error).message))}>PDF para la junta</button>
        <button onClick={() => exportReportsPdf(doc, groupId, key, label, 'family').catch((e) => notify('No se pudo exportar: ' + (e as Error).message))}>PDF para las familias</button>
      </div>
      <p className="hint">La app sugiere una plantilla para cada alumno con sus notas, los fallos que se repiten, las faltas y la convivencia. Puedes usar una, varias o ninguna y escribirlo a tu manera. Lo que haya de cada alumno sale en el PDF; el de las familias, una hoja por alumno y sin notas.</p>
      <div className="grid-wrap jtable">
        <table className="list">
          <thead><tr><th>Nº</th><th>Alumno</th><th>Perfil</th><th>Se repite</th><th>Medidas</th><th>Informe</th><th /></tr></thead>
          <tbody>
            {facts.map((f, i) => {
              const chosen = f.note?.profiles;
              const shown = chosen ?? suggestProfiles(f);
              return (
                <tr key={f.s.id}>
                  <td>{i + 1}</td>
                  <td>{fullName(f.s)}</td>
                  <td>{shown.map((id) => { const t = all.find((x) => x.id === id); return t ? <span key={id} className={chosen ? 'tag blue' : 'tag'} title={chosen ? 'Elegida' : 'Sugerida'}>{t.icon} {t.name}</span> : null; })}</td>
                  <td className="hint">{f.difficulties.slice(0, 2).map((c) => `${c.text} (×${c.times})`).join(' · ')}</td>
                  <td className="num">{f.note?.measures?.length || ''}</td>
                  <td>{f.note?.report || f.note?.family ? <span className="tag ok">✔ hecho</span> : <span className="hint">—</span>}</td>
                  <td><button onClick={() => setOpen(f.s.id)}>Abrir</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {open && <ReportEditor doc={doc} groupId={groupId} period={key} label={label} studentId={open} onClose={() => setOpen(null)}
        onNext={(dir) => { const i = students.findIndex((s) => s.id === open); const n = students[i + dir]; if (n) setOpen(n.id); }} />}
      {tpls && <TemplatesEditor doc={doc} onClose={() => setTpls(false)} />}
      {game && <GameDialog doc={doc} groupId={groupId} onClose={() => setGame(false)} />}
    </div>
  );
}

function FactsCard({ f }: { f: Facts }) {
  const L = (t: string, xs: string[]) => (xs.length ? <li><b>{t}:</b> {xs.join(', ')}</li> : null);
  return (
    <div className="card">
      <h3>Lo que ha encontrado la app</h3>
      <ul className="small-note">
        {L('No supera', f.fails)}
        {L('Notable o más', f.high)}
        {L('Aprueba justo', f.just)}
        {L('Baja', f.down)}
        {L('Sube', f.up)}
        {L('Compensatoria', f.comp)}
        {f.s.dea && <li><b>DEA</b> marcado en la ficha</li>}
        {f.difficulties.length > 0 && <li><b>🎯 Se repite:</b> {f.difficulties.map((c) => <span key={c.text} title={c.all.join(' · ')}>{c.text}{c.subject ? ` (${c.subject})` : ''} <b>×{c.times}</b>; </span>)}</li>}
        {L('🎯 Una vez', f.otherDiff.map((c) => c.text))}
        {L('💪 Puntos fuertes', f.strengths.map((c) => `${c.text}${c.times > 1 ? ` ×${c.times}` : ''}`))}
        {(f.F + f.FJ + f.R > 0) && <li><b>Asistencia:</b> {f.F} F · {f.FJ} FJ · {f.R} R</li>}
        {(f.neg > 0 || f.sanctions.length > 0) && <li><b>Convivencia:</b> {f.neg} 👎{f.sanctions.length ? ` · ${f.sanctions.join(', ')}` : ''}</li>}
        {L('Familia', f.familyContacts)}
        {L('🎮 Juego, le cuesta', f.game)}
        {L('🎮 Juego, se le da bien', f.gameStrong)}
      </ul>
      {!f.graded && <p className="hint">Todavía no hay notas en este periodo.</p>}
    </div>
  );
}

function ReportEditor({ doc, groupId, period, label, studentId, onClose, onNext }: {
  doc: Doc; groupId: string; period: string; label: string; studentId: string; onClose: () => void; onNext: (dir: 1 | -1) => void;
}) {
  const f = factsOf(doc, groupId, period, studentId);
  const n = noteOf(doc, groupId, period, studentId);
  const all = templatesOf(doc).filter((t) => !t.off);
  const profiles = n?.profiles ?? suggestProfiles(f);
  const [mText, setMText] = useState('');
  const [mWho, setMWho] = useState('');
  const save = (p: Parameters<typeof patchReport>[3]) => patchReport(groupId, period, studentId, p);
  const toggle = (id: string) => save({ profiles: profiles.includes(id) ? profiles.filter((x) => x !== id) : [...profiles, id] });
  const fillNow = async () => {
    if ((n?.report || n?.family) && !(await ask('¿Sustituir los dos textos por los de las plantillas elegidas?'))) return;
    const t = compose(doc, f, profiles, n?.measures);
    save({ profiles, report: t.junta, family: t.family });
  };
  const prevKey = groupPeriods(doc, groupId).map((p) => p.key);
  const pk = prevKey[prevKey.indexOf(period) - 1];
  return (
    <Modal wide title={`Informe de ${fullName(f.s)} · ${label}`} onClose={onClose} actions={<>
      <button onClick={() => onNext(-1)}>← Anterior</button>
      <button onClick={() => onNext(1)}>Siguiente →</button>
      <span className="spacer" />
      <button className="primary" onClick={onClose}>Hecho</button>
    </>}>
      <FactsCard f={f} />
      <div className="field">
        <span>Plantillas (pulsa para elegir o quitar; sin ninguna, lo escribes tú)</span>
        <div className="chips">
          {all.map((t) => <button key={t.id} className={profiles.includes(t.id) ? 'chip on' : 'chip'} aria-pressed={profiles.includes(t.id)} title={t.when} onClick={() => toggle(t.id)}>{t.icon} {t.name}</button>)}
          <button onClick={fillNow}>✦ Rellenar con las plantillas</button>
        </div>
      </div>
      <label className="field"><span>Para la junta (lo ven los maestros)</span>
        <textarea key={`r${n?.report ?? ''}`} rows={6} defaultValue={n?.report ?? ''} onBlur={(e) => e.target.value !== (n?.report ?? '') && save({ report: e.target.value })} />
      </label>
      <label className="field"><span>Para la familia (boletín: sin notas, en positivo)</span>
        <textarea key={`f${n?.family ?? ''}`} rows={4} defaultValue={n?.family ?? ''} onBlur={(e) => e.target.value !== (n?.family ?? '') && save({ family: e.target.value })} />
      </label>
      <div className="card">
        <h3>Medidas para el próximo trimestre</h3>
        {(n?.measures ?? []).map((m) => (
          <div key={m.id} className="row">
            <span className="grow">• {m.text}{m.who ? <small> ({m.who})</small> : null}</span>
            <button onClick={() => save({ measures: (n?.measures ?? []).filter((x) => x.id !== m.id) })} aria-label="Quitar">✕</button>
          </div>
        ))}
        <div className="row wrap">
          <input className="grow" value={mText} onChange={(e) => setMText(e.target.value)} placeholder="Refuerzo de divisiones en clase, lectura diaria en casa…" />
          <input list="who-list" value={mWho} onChange={(e) => setMWho(e.target.value)} placeholder="Responsable" style={{ width: 130 }} />
          <datalist id="who-list">{['Tutor', 'Maestro de área', 'PT', 'AL', 'Compensatoria', 'Orientación', 'Familia'].map((w) => <option key={w} value={w} />)}</datalist>
          <button disabled={!mText.trim()} onClick={() => { addMeasure(groupId, period, studentId, { text: mText.trim(), who: mWho.trim() || undefined }, doc); setMText(''); }}>＋ Añadir</button>
        </div>
        <small className="hint">En la junta siguiente te preguntará si han funcionado.</small>
      </div>
      {f.prevMeasures.length > 0 && pk && (
        <div className="card">
          <h3>¿Han funcionado las medidas del trimestre anterior?</h3>
          {f.prevMeasures.map((m) => (
            <div key={m.id} className="row wrap">
              <span className="grow">• {m.text}{m.who ? ` (${m.who})` : ''}</span>
              {([['si', 'Sí'], ['parte', 'En parte'], ['no', 'No']] as [Measure['result'], string][]).map(([k, l]) =>
                <button key={k} className={m.result === k ? 'chip on' : 'chip'} onClick={() => reviewMeasure(doc, groupId, pk, studentId, m.id, m.result === k ? undefined : k)}>{l}</button>)}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function TemplatesEditor({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const [list, setList] = useState<ReportTpl[]>(() => templatesOf(doc));
  const [sel, setSel] = useState(list[0]?.id);
  const t = list.find((x) => x.id === sel);
  const upd = (p: Partial<ReportTpl>) => setList(list.map((x) => (x.id === sel ? { ...x, ...p } : x)));
  const isDefault = !!DEFAULT_TPLS.find((d) => d.id === sel);
  return (
    <Modal wide title="Plantillas de informe" onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => { saveTemplates(list); onClose(); }}>Guardar</button>
    </>}>
      <div className="chips">
        {list.map((x) => <button key={x.id} className={x.id === sel ? 'chip on' : 'chip'} onClick={() => setSel(x.id)} style={x.off ? { opacity: 0.5 } : undefined}>{x.icon} {x.name}</button>)}
        <button onClick={() => { const id = `t${Date.now().toString(36)}`; setList([...list, { id, icon: '📘', name: 'Nueva plantilla', when: 'Lo eliges tú.', junta: '', family: '' }]); setSel(id); }}>＋ Nueva</button>
      </div>
      {t && <>
        <div className="row wrap">
          <label className="field" style={{ width: 70 }}><span>Icono</span><input value={t.icon} onChange={(e) => upd({ icon: e.target.value })} /></label>
          <label className="field grow"><span>Nombre</span><input value={t.name} onChange={(e) => upd({ name: e.target.value })} /></label>
        </div>
        <label className="field"><span>Cuándo usarla</span><input value={t.when} onChange={(e) => upd({ when: e.target.value })} /></label>
        <label className="field"><span>Texto para la junta</span><textarea rows={6} value={t.junta} onChange={(e) => upd({ junta: e.target.value })} /></label>
        <label className="field"><span>Texto para la familia</span><textarea rows={4} value={t.family} onChange={(e) => upd({ family: e.target.value })} /></label>
        <div className="row wrap">
          {isDefault
            ? <>
              <label className="field-inline"><input type="checkbox" checked={!t.off} onChange={(e) => upd({ off: e.target.checked ? undefined : true })} /> En uso</label>
              <button onClick={() => upd({ ...DEFAULT_TPLS.find((d) => d.id === sel)!, off: t.off })}>Volver a la de serie</button>
            </>
            : <button onClick={() => { setList(list.filter((x) => x.id !== sel)); setSel(list[0]?.id); }}>Borrar esta plantilla</button>}
        </div>
      </>}
      <details>
        <summary>Marcadores que puedes usar</summary>
        <p className="hint">Cada línea con un marcador vacío (por ejemplo, si no hay fallos que se repitan) no sale.</p>
        <ul className="small-note">{MARKERS.map(([m, d]) => <li key={m}><code>{m}</code>: {d}</li>)}</ul>
      </details>
    </Modal>
  );
}

function Acta({ doc, groupId }: { doc: Doc; groupId: string }) {
  const periods = groupPeriods(doc, groupId);
  const [key, setKey] = useState(() => defaultPeriod(doc, groupId));
  const label = periods.find((p) => p.key === key)?.label ?? key;
  const a = actaOf(doc, groupId, key);
  const sh = groupSheet(doc, groupId, key);
  const reports = studentsOfGroup(doc, groupId).map((s) => ({ s, n: noteOf(doc, groupId, key, s.id) })).filter((x) => x.n?.report || x.n?.measures?.length);
  const field = (k: 'date' | 'who' | 'agreements', v: string) => v !== (a?.acta?.[k] ?? '') && setActa(groupId, key, { [k]: v });
  return (
    <div className="junta">
      <div className="toolbar small">
        <PeriodSelect periods={periods} value={key} onChange={setKey} />
        <span className="spacer" />
        <button onClick={() => exportActaPdf(doc, groupId, key, label).catch((e) => notify('No se pudo exportar: ' + (e as Error).message))}>PDF del acta</button>
      </div>
      <div className="row wrap">
        <label className="field"><span>Fecha</span><input type="date" key={`d${a?.acta?.date}`} defaultValue={a?.acta?.date ?? ''} onBlur={(e) => field('date', e.target.value)} /></label>
        <label className="field grow"><span>Asistentes</span><input key={`w${a?.acta?.who}`} defaultValue={a?.acta?.who ?? ''} placeholder="Tutor, especialistas, PT, AL, jefatura…" onBlur={(e) => field('who', e.target.value)} /></label>
      </div>
      <label className="field"><span>Valoración general del grupo (clima, puntos fuertes y débiles)</span>
        <textarea key={`t${a?.text}`} rows={4} defaultValue={a?.text ?? ''} onBlur={(e) => e.target.value !== (a?.text ?? '') && setActa(groupId, key, { text: e.target.value })} />
      </label>
      <label className="field"><span>Acuerdos de la junta</span>
        <textarea key={`g${a?.acta?.agreements}`} rows={4} defaultValue={a?.acta?.agreements ?? ''} onBlur={(e) => field('agreements', e.target.value)} />
      </label>
      <ActaCentro doc={doc} groupId={groupId} period={key} label={label} />
      <div className="card">
        <h3>Lo que llevará el acta</h3>
        <p className="hint">Resultados del grupo ({sh.byFails[0]} aprueban todo, {sh.byFails[1]} suspenden 1, {sh.byFails[2]} suspenden 2, {sh.byFails[3]} suspenden 3 o más), la valoración, los acuerdos y, de cada alumno con informe, lo que pusiste para la junta y sus medidas ({reports.length} alumnos).</p>
      </div>
    </div>
  );
}

/** Acta en el Word del centro: recuentos por área y características del alumnado, y rellenar el Word que manda el centro. */
function ActaCentro({ doc, groupId, period, label }: { doc: Doc; groupId: string; period: string; label: string }) {
  const a = actaOf(doc, groupId, period);
  const group = doc.groups[groupId];
  const auto = countsFromCuaderno(doc, groupId, period);
  const saved = a?.acta?.areas ?? {};
  const areas: Record<string, Counts> = { ...auto, ...saved };
  const caract = { ...caractOf(doc, groupId), ...(a?.acta?.caract ?? {}) };
  const students = studentsOfGroup(doc, groupId).length;
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [keep, setKeep] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  // En el orden del acta de Primaria.
  const ORDER = ['cn', 'cs', 'art', 'mus', 'plas', 'ef', 'lc', 'in', 'ma', 'rel', 'val'];
  const shown = ORDER.map((k) => AREAS.find((x) => x.k === k)!).filter((x) => areas[x.k] || ['cn', 'cs', 'mus', 'plas', 'ef', 'lc', 'in', 'ma'].includes(x.k));
  const setArea = (k: string, i: number, v: string) => {
    const cur = [...(areas[k] ?? [0, 0, 0, 0, 0, 0])];
    cur[i] = v === '' ? null : Math.max(0, Math.round(Number(v)) || 0);
    setActa(groupId, period, { areas: { ...saved, [k]: cur } });
  };
  const fromRaices = () => {
    const r = parseRaices(paste);
    if (!r.students) { notify('No he encontrado la tabla de notas. Copia en Raíces la tabla entera, con la fila de las áreas (CNA, CSO, LC, MA…), y pégala aquí.'); return; }
    setActa(groupId, period, { areas: { ...saved, ...r.counts } });
    setPaste('');
    notify(`Leídas las notas de ${r.students} alumnos en ${Object.keys(r.counts).length} áreas.`);
  };
  const fill = async (file: File) => {
    setBusy(true);
    try {
      const date = a?.acta?.date ? a.acta.date.split('-').reverse().join('/') : '';
      const r = fillActaDocx(new Uint8Array(await file.arrayBuffer()), { group: a?.acta?.group ?? group?.name, date, students, caract, areas });
      const blob = new Blob([r.bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      const name = `Acta ${label} ${group?.name ?? ''}.docx`.replace(/\s+/g, ' ');
      downloadBlob(blob, name);
      if (keep) {
        const fileId = await saveFile(blob, 'docx');
        saveResource({ id: newResourceId(), folder: 'Juntas de evaluación', title: `Acta ${label} ${group?.name ?? ''}`.trim(), fileId, fileName: name, size: blob.size, tags: ['acta'] });
      }
      notify(`Hecho: ${r.areas.length} áreas y ${r.caract.length} datos del alumnado rellenados${keep ? '. También está guardada en 📎 Recursos › Juntas de evaluación' : ''}.${r.areas.length ? '' : ' No he encontrado la tabla de resultados: ¿es el Word del acta?'}`);
    } catch (e) { notify('No se pudo rellenar: ' + (e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="card">
      <h3>📄 Acta del centro (Word)</h3>
      <p className="hint">Sube el Word del acta que os manda el centro y la app lo rellena: grupo, fecha, n.º de alumnos, características del alumnado y resultados por área. Lo demás (asistentes, acuerdos, firmas) se queda como venga en el Word.</p>
      <div className="row wrap">
        <label className="field"><span>Grupo (como sale en el acta)</span><input key={`gr${a?.acta?.group}`} defaultValue={a?.acta?.group ?? group?.name ?? ''} onBlur={(e) => e.target.value !== (a?.acta?.group ?? group?.name) && setActa(groupId, period, { group: e.target.value })} /></label>
      </div>
      <h4>Características del alumnado</h4>
      <p className="hint">Salen solas de los apoyos de cada alumno (Alumnos › Editar). Puedes cambiar el número aquí.</p>
      <div className="row wrap">
        {CARACT.filter((c) => c.k !== 'dea').map((c) => (
          <label key={c.k} className="field"><span>{c.label}</span>
            <input type="number" min={0} style={{ width: 70 }} key={`${c.k}${caract[c.k]}`} defaultValue={caract[c.k] ?? 0}
              onBlur={(e) => Number(e.target.value) !== caract[c.k] && setActa(groupId, period, { caract: { ...(a?.acta?.caract ?? {}), [c.k]: Number(e.target.value) || 0 } })} /></label>
        ))}
      </div>
      <h4>Resultados por área</h4>
      <p className="hint">Tus asignaturas salen del cuaderno. Las de otros maestros: pega abajo la tabla de notas de Raíces, o escribe los números.</p>
      <table className="grid compact">
        <thead><tr><th>Área</th>{COUNT_LABELS.map((l) => <th key={l}>{l}</th>)}<th>Total</th><th /></tr></thead>
        <tbody>
          {shown.map((x) => {
            const c = areas[x.k];
            const src = saved[x.k] ? 'a mano / Raíces' : auto[x.k] ? 'cuaderno' : '';
            return (
              <tr key={x.k}>
                <td>{x.label}</td>
                {COUNT_LABELS.map((_, i) => (
                  <td key={i}><input type="number" min={0} style={{ width: 52 }} key={`${x.k}${i}${c?.[i]}`} defaultValue={c?.[i] ?? ''}
                    onBlur={(e) => e.target.value !== String(c?.[i] ?? '') && setArea(x.k, i, e.target.value)} /></td>
                ))}
                <td>{c ? c.reduce<number>((s, v) => s + (v ?? 0), 0) : ''}</td>
                <td><small>{src}</small></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <label className="field" style={{ marginTop: 12 }}><span>Pegar la tabla de notas de Raíces (opcional)</span>
        <textarea rows={3} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="En Raíces, selecciona la tabla de calificaciones del grupo (con la fila CNA, CSO, LC, MA…), cópiala y pégala aquí." />
      </label>
      <div className="row wrap">
        <button disabled={!paste.trim()} onClick={fromRaices}>Contar las notas de Raíces</button>
        {Object.keys(saved).length > 0 && <button onClick={() => ask('¿Quitar los números puestos a mano o de Raíces y volver a los del cuaderno?').then((ok) => ok && setActa(groupId, period, { areas: {} }))}>Volver a los del cuaderno</button>}
        <span className="spacer" />
        <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Guardarla también en Recursos</label>
        <button className="primary" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? 'Rellenando…' : '📄 Rellenar el Word del centro…'}</button>
        <input ref={fileRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void fill(f); }} />
      </div>
    </div>
  );
}

/** Conexión con «Aventura en el Cole»: dirección y clave del profe (solo en este dispositivo). */
export function GameDialog({ doc, groupId, onClose }: { doc: Doc; groupId: string; onClose: () => void }) {
  const c = gameConn();
  const [url, setUrl] = useState(c?.url ?? (profileOf(doc).fresh ? '' : DEFAULT_GAME_URL));
  const [key, setKey] = useState(c?.key ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [codes, setCodes] = useState('');
  const [codesMsg, setCodesMsg] = useState('');
  const [rename, setRename] = useState(false);
  const parsed = parseCodeList(codes);
  const students = studentsOfGroup(doc, groupId);
  const noUser = students.filter((s) => !s.gameUser?.trim());
  const withData = students.filter((s) => s.gameStats);
  const bring = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await fetchGame(doc, { url, key });
      setMsg(`✓ Datos de ${r.matched.length} alumno(s).${r.unknown.length ? ` Códigos sin alumno en el cuaderno: ${r.unknown.join(', ')} (ponlos en Alumnos › «Usuario juego»).` : ''}`);
    } catch (e) { setMsg('No se pudo: ' + (e as Error).message + '.'); }
    setBusy(false);
  };
  return (
    <Modal title="🎮 Aventura en el Cole" onClose={onClose} actions={<>
      {c && <button onClick={() => { setGameConn(null); setKey(''); setMsg('Desconectado en este dispositivo.'); }}>Desconectar</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cerrar</button>
      <button className="primary" disabled={busy || !url.trim() || !key.trim()} onClick={bring}>{busy ? 'Trayendo…' : 'Traer los datos ahora'}</button>
    </>}>
      {url.trim() && <p><a className="btn" href={gamePanelUrl(url)} target="_blank" rel="noopener noreferrer">🎮 Abrir el panel del juego ↗</a></p>}
      <div className="card">
        <h3>1. Códigos de los alumnos</h3>
        <p className="hint">Pega la lista de la hoja de códigos del juego (del PDF o del CSV): en cada línea, el alumno y su código. La app pone cada código en el «Usuario juego» de su ficha.</p>
        <textarea rows={4} value={codes} onChange={(e) => { setCodes(e.target.value); setCodesMsg(''); }} placeholder={'Almagro Ruiz, Dario  HADA-1001\nBenito El Amrani, Malik Tomas  MIEL-1008'} />
        <label className="check"><input type="checkbox" checked={rename} onChange={(e) => setRename(e.target.checked)} /> Cambiar también los <b>nombres y apellidos</b> para que queden como en la lista (escribe «Apellidos, Nombre»)</label>
        <div className="row">
          <button disabled={!parsed.length} onClick={() => {
            const r = assignGameCodes(doc, parsed, groupId, rename);
            setCodesMsg(`✓ ${r.set.length} códigos puestos${rename ? `, ${r.renamed.length} nombres cambiados` : ''}${r.same.length ? `, ${r.same.length} ya estaban bien` : ''}.${r.renamed.length ? ` Cambiados: ${r.renamed.join('; ')}.` : ''}${r.missing.length ? ` No encuentro a: ${r.missing.join(', ')}.` : ''}`);
            if (!r.missing.length) setCodes('');
          }}>Poner {parsed.length || ''} códigos</button>
        </div>
        {codesMsg && <p className="msg">{codesMsg}</p>}
      </div>
      <h3>2. Traer los datos del juego</h3>
      <p className="hint">La app pide al juego los aciertos de tus alumnos y los une con el <b>«Usuario juego»</b> de cada ficha (el código del juego, p. ej. LUNA-4827). Los nombres no salen del cuaderno. Con el juego conectado, al abrir los informes se actualiza solo. Los temas flojos (menos del 60 % con 10 preguntas o más) salen en el informe y en «Preparar tutoría».</p>
      <label className="field"><span>Dirección del juego</span><input value={url} onChange={(e) => setUrl(e.target.value)} /></label>
      <label className="field"><span>Tu clave de profe del juego (la del panel del profe; se guarda solo en este dispositivo)</span><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
      {msg && <p className="msg">{msg}</p>}
      <p className="hint">En este grupo: {withData.length} de {students.length} alumnos con datos del juego{c?.last ? ` (última vez: ${new Date(c.last).toLocaleString('es-ES')})` : ''}.{noUser.length ? ` Sin «Usuario juego»: ${noUser.map((s) => s.firstName).join(', ')}.` : ''}</p>
      <p className="hint">Sin conexión directa: en el panel del profe del juego, «📋 Para el cuaderno», y aquí, en Alumnos o en Copias y datos, «✦ Pegar lo que te dé Claude».</p>
    </Modal>
  );
}
