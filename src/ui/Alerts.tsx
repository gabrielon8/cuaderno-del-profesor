import { useState } from 'react';
import { usePrivacy } from './privacyState';
import { ALERT_ICONS, alertsOverview, DEFAULT_RULES, markAlertsSeen, rulesOf, setAlertRules, type AlertRules } from '../model/alerts';
import { live } from '../model/grading';
import type { Doc, WatchRule } from '../model/types';
import { describeRule, removeWatchRule, saveWatchRule, WHAT_LABEL } from '../model/watch';
import { today } from './Attendance';
import { fullName } from './Grid';
import { Modal } from './Modal';
import { openStudent } from './StudentFile';

/** «🔔 Alumnos a vigilar»: lo que la app detecta sola en lo apuntado. En Inicio (todos los grupos) y en cada grupo. */
export function AlertsCard({ doc, groupId, compact, onOpenGroup }: { doc: Doc; groupId?: string; compact?: boolean; onOpenGroup?: (groupId: string) => void }) {
  const [all, setAll] = useState(false);
  const [rules, setRules] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const blur = usePrivacy() === 'blur';
  const all0 = alertsOverview(doc, today(), groupId);
  // Con las notas borrosas no se dice quién lleva suspensos.
  const list = blur ? all0.map((x) => ({ ...x, alerts: x.alerts.filter((a) => a.kind !== 'notas') })).filter((x) => x.alerts.length) : all0;
  if (compact && !list.length) return null;
  const shown = compact && !all ? list.slice(0, 5) : list;
  return (
    <div className="card alerts">
      <div className="row wrap">
        <h3 style={{ margin: 0 }}>🔔 Alumnos a vigilar {list.length > 0 && <span className="alert-count">{list.length}</span>}</h3>
        <span className="spacer" />
        {groupId && <button className="small" onClick={() => setRules(true)}>⚙ Ajustar avisos</button>}
      </div>
      {!list.length && <p className="muted">Nada que vigilar ahora mismo. Aquí saldrán solos los alumnos que acumulen faltas, retrasos, negativos, notas que bajan, castigos sin cumplir o autorizaciones pendientes.</p>}
      {shown.map(({ student: s, alerts, tutoria, groupId: gid }) => (
        <div key={s.id} className="alert-row">
          <div className="row wrap">
            <button className="link strong" onClick={() => openStudent(s.id)}>{fullName(s)}</button>
            {!groupId && <small className="muted">{doc.groups[gid]?.name}</small>}
            <span className="spacer" />
            <button className="small" title="Ocultar estos avisos hasta que haya algo nuevo" onClick={() => markAlertsSeen(s.id, alerts.map((a) => a.key))}>✓ Visto</button>
          </div>
          <div className="row wrap">
            {alerts.map((a) => (
              <button key={a.key} className={`alert-chip k-${a.kind}`} title={a.detail} onClick={() => setOpen(open === a.key ? null : a.key)}>{ALERT_ICONS[a.kind]} {a.text}</button>
            ))}
          </div>
          {alerts.filter((a) => a.key === open && a.detail).map((a) => <div key={a.key} className="alert-detail">{a.detail}</div>)}
          {tutoria && <div className="alert-tut">👪 {tutoria} <button className="small" onClick={() => openStudent(s.id, undefined, 'tut')}>Ir a tutorías</button></div>}
        </div>
      ))}
      {compact && list.length > 5 && <button className="small" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver los ${list.length}`}</button>}
      {compact && onOpenGroup && list.length > 0 && <p className="muted small-note">Toca un aviso para ver las fechas. «✓ Visto» lo oculta hasta que pase algo nuevo.</p>}
      {rules && groupId && <RulesModal doc={doc} groupId={groupId} onClose={() => setRules(false)} />}
    </div>
  );
}

const FIELDS: { k: keyof AlertRules; label: string; help: string }[] = [
  { k: 'dias', label: 'Días que se miran', help: 'Ventana para faltas, retrasos y negativos.' },
  { k: 'faltas', label: 'Faltas', help: 'Avisar a partir de estas faltas (justificadas incluidas).' },
  { k: 'retrasos', label: 'Retrasos', help: 'Avisar a partir de estos retrasos.' },
  { k: 'negativos', label: 'Negativos 👎', help: 'Anotaciones negativas (los castigos también cuentan).' },
  { k: 'suspensos', label: 'Notas seguidas por debajo de 5', help: 'En una misma asignatura. NP cuenta como suspenso.' },
  { k: 'entregas', label: 'Días antes de una fecha de lista', help: 'Autorizaciones, excursiones…: avisar de quien no la ha devuelto.' },
];

function RulesModal({ doc, groupId, onClose }: { doc: Doc; groupId: string; onClose: () => void }) {
  const [r, setR] = useState<AlertRules>(rulesOf(doc, groupId));
  return (
    <Modal title={`Avisos · ${doc.groups[groupId]?.name}`} onClose={onClose} actions={<>
      <button onClick={() => setR({ ...DEFAULT_RULES })}>Valores por defecto</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={() => { setAlertRules(groupId, r); onClose(); }}>Guardar</button>
    </>}>
      <p className="muted">Pon 0 para no avisar de algo.</p>
      {FIELDS.map((f) => (
        <label key={f.k} className="field">
          <span>{f.label}</span>
          <input type="number" min={0} max={f.k === 'dias' ? 365 : 50} value={r[f.k]} onChange={(e) => setR({ ...r, [f.k]: Math.max(0, Number(e.target.value) || 0) })} />
          <small className="muted">{f.help}</small>
        </label>
      ))}
    </Modal>
  );
}

const WHATS: WatchRule['what'][] = ['injustificadas', 'faltas', 'justificadas', 'retrasos', 'negativos'];

/** Reglas de vigilancia del maestro (también se crean desde el chat con Claude). */
export function WatchRules({ doc, groupId }: { doc: Doc; groupId: string }) {
  const [edit, setEdit] = useState<Partial<WatchRule> | null>(null);
  const rules = live(doc.watchRules ?? {}).filter((r) => !r.groupId || r.groupId === groupId)
    .filter((r) => !r.studentId || doc.students[r.studentId]?.groupId === groupId);
  const who = (r: WatchRule) => r.studentId ? fullName(doc.students[r.studentId]) : r.groupId ? 'Todo el grupo' : 'Todos mis grupos';
  return (
    <div className="card">
      <div className="row wrap">
        <h3 style={{ margin: 0 }}>🚨 Mis reglas de vigilancia</h3>
        <span className="spacer" />
        <button className="small primary" onClick={() => setEdit({ name: 'Absentismo', what: 'injustificadas', count: 5, period: 'mes', task: 'Llamar a la familia', important: true, groupId })}>+ Regla</button>
      </div>
      <p className="muted">Cuando una regla salta, el alumno sale arriba en rojo y se crea sola la tarea (importante, en tu lista y en el widget). También me las puedes pedir en el chat: «cuidado absentismo: más de 5 faltas injustificadas en un mes, avísame y llamar a los padres».</p>
      {!rules.length && <p className="muted">Aún no tienes reglas.</p>}
      {rules.map((r) => (
        <div key={r.id} className="alert-row row wrap">
          <input type="checkbox" checked={!r.off} title="Activa" onChange={(e) => saveWatchRule({ ...r, off: !e.target.checked })} />
          <div style={{ flex: 1, minWidth: 200 }}>
            <b>{r.name}</b> <small className="muted">· {who(r)}</small><br />
            <small>{describeRule(r)}{r.phone ? ' · 📱 aviso 9:00' : ''}</small>
          </div>
          <button className="small" onClick={() => setEdit(r)}>Editar</button>
        </div>
      ))}
      {edit && <RuleModal doc={doc} groupId={groupId} rule={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function RuleModal({ doc, groupId, rule, onClose }: { doc: Doc; groupId: string; rule: Partial<WatchRule>; onClose: () => void }) {
  const [r, setR] = useState<Partial<WatchRule>>(rule);
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const scope = r.studentId ? r.studentId : r.groupId ? 'grupo' : 'todos';
  const ok = () => {
    if (!r.name?.trim() || !r.count || r.count < 1) return;
    saveWatchRule({ ...(r as WatchRule), name: r.name.trim(), task: r.task?.trim() || undefined });
    onClose();
  };
  return (
    <Modal title={r.id ? 'Editar regla' : 'Nueva regla de vigilancia'} onClose={onClose} actions={<>
      {r.id && <button onClick={() => { removeWatchRule(r.id!); onClose(); }}>Borrar</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={ok}>Guardar</button>
    </>}>
      <label className="field"><span>Nombre</span><input value={r.name ?? ''} onChange={(e) => setR({ ...r, name: e.target.value })} /></label>
      <label className="field"><span>Para</span>
        <select value={scope} onChange={(e) => { const v = e.target.value; setR({ ...r, groupId: v === 'todos' ? undefined : groupId, studentId: v === 'todos' || v === 'grupo' ? undefined : v }); }}>
          <option value="grupo">Todo el grupo ({doc.groups[groupId]?.name})</option>
          <option value="todos">Todos mis grupos</option>
          {students.map((s) => <option key={s.id} value={s.id}>Solo {fullName(s)}</option>)}
        </select>
      </label>
      <div className="row wrap">
        <label className="field"><span>Cuántas</span><input type="number" min={1} max={50} value={r.count ?? 1} onChange={(e) => setR({ ...r, count: Math.max(1, Number(e.target.value) || 1) })} style={{ width: 70 }} /></label>
        <label className="field"><span>De qué</span>
          <select value={r.what} onChange={(e) => setR({ ...r, what: e.target.value as WatchRule['what'] })}>{WHATS.map((w) => <option key={w} value={w}>{WHAT_LABEL[w]}</option>)}</select>
        </label>
        <label className="field"><span>Cuándo</span>
          <select value={r.period} onChange={(e) => setR({ ...r, period: e.target.value as WatchRule['period'], days: r.days ?? 30 })}>
            <option value="mes">en un mes</option>
            <option value="seguidas">seguidas</option>
            <option value="dias">en los últimos … días</option>
          </select>
        </label>
        {r.period === 'dias' && <label className="field"><span>Días</span><input type="number" min={1} max={365} value={r.days ?? 30} onChange={(e) => setR({ ...r, days: Math.max(1, Number(e.target.value) || 30) })} style={{ width: 70 }} /></label>}
      </div>
      <label className="field"><span>Tarea que se crea sola (vacío = solo aviso)</span><input value={r.task ?? ''} placeholder="Llamar a la familia" onChange={(e) => setR({ ...r, task: e.target.value })} /></label>
      <label className="check"><input type="checkbox" checked={r.important !== false} onChange={(e) => setR({ ...r, important: e.target.checked })} /> Tarea importante ⭐</label>
      <label className="check"><input type="checkbox" checked={!!r.phone} onChange={(e) => setR({ ...r, phone: e.target.checked })} /> Aviso en el móvil a las 9:00 (Google Calendar)</label>
      {r.what && r.count && r.period && <p className="muted">{describeRule(r as WatchRule)}</p>}
    </Modal>
  );
}
