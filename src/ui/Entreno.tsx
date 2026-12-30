import { useState } from 'react';
import {
  coachNote, coachText, dayLevel, dayText, links, liftText, running, setCoachNote, STREAK_DAYS, strength, sundaySummary, trainedDays, weekStreak, type Strength,
} from '../model/entreno';
import { actIcon, actLabel, actText, dec, healthDays, hm, lastVo2, sportOfAct, weekOf } from '../model/health';
import { copyWeek, monday, saveWorkout, sportInfo, startRoutine, workoutsOn, workoutText } from '../model/midia';
import { planTarget } from '../model/planSemana';
import { exSetText } from '../model/musculos';
import { addDays } from '../model/planner';
import { progress, routineFor, routines } from '../model/rutinas';
import type { Doc, HealthAct, Sport, Workout } from '../model/types';
import { addMark, parseRaceTime, raceTime, setGoal5k } from '../model/vida';
import { Fold } from './Fold';
import { Modal } from './Modal';
import { PasteOrdersButton } from './PasteOrders';
import { RoutineBox } from './Rutinas';

const at = (d: string) => new Date(`${d}T12:00:00`);
const dayName = (d: string) => at(d).toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '');
const num = (d: string) => Number(d.slice(8));
const short = (d: string) => `${num(d)}/${Number(d.slice(5, 7))}`;
export type EditWorkout = (w: Partial<Workout> & { date: string }) => void;

/** El entreno de hoy, con la hoja de la rutina para apuntar los pesos. Sale en «Hoy» y en «Yo». */
export function TrainToday({ doc, date, onEdit }: { doc: Doc; date: string; onEdit: EditWorkout }) {
  const list = workoutsOn(doc, date);
  const startable = list.some((w) => routineFor(doc, w)) ? [] : routines(doc);
  return (
    <Fold id="hoy" className="c-train" title="🎽 Entreno de hoy">
      {!list.length && <p className="hint">Nada apuntado.</p>}
      {list.map((w) => (
        <div key={w.id} className="midia-train">
          <b>{sportInfo(w.sport).icon} {[workoutText(w).label, workoutText(w).extra].filter(Boolean).join(' · ')}</b>
          {w.detail && <p>{w.detail}</p>}
          {routineFor(doc, w) && <RoutineBox doc={doc} routine={routineFor(doc, w)!} date={date} done={w.done} />}
          <div>
            {w.sport !== 'descanso' && <button className={w.done ? '' : 'primary'} onClick={() => saveWorkout({ ...w, done: !w.done })}>{w.done ? '✓ Hecho (deshacer)' : '✓ Hecho'}</button>}
            <button onClick={() => onEdit(w)}>Cambiar</button>
          </div>
        </div>
      ))}
      {startable.length > 0 && <>
        <p className="hint">Empezar ahora y apuntar los pesos:</p>
        <div className="midia-chips">{startable.map((r) => <button key={r.id} className="chip" onClick={() => startRoutine(r.name, date)}>▶ {r.name}</button>)}</div>
      </>}
      <button className="link" onClick={() => onEdit({ date, sport: 'gym' })}>+ Añadir entreno</button>
    </Fold>
  );
}

// ---------- Tu semana: lo previsto y lo hecho ----------

const family = (s: Sport) => (s === 'series' || s === 'larga' ? 'carrera' : s);
/** Reparte lo del reloj entre los entrenos apuntados ese día; lo que sobra va suelto. */
function pair(ws: Workout[], acts: HealthAct[]) {
  const left = [...acts];
  const rows = ws.map((w) => {
    const i = w.done ? left.findIndex((a) => w.id === `wo_g${a.id}` || family(w.sport) === family(sportOfAct(a.type))) : -1;
    return { w, a: i >= 0 ? left.splice(i, 1)[0] : undefined };
  });
  return { rows, left };
}
const actLine = (a: HealthAct) => [actText(a), a.hr ? `❤️ ${a.hr}` : '', a.km && sportOfAct(a.type) === 'carrera' ? `${raceTime(Math.round((a.min * 60) / a.km))} min/km` : ''].filter(Boolean).join(' · ');

export function WeekCard({ doc, date, onEdit, onMsg, onPlan }: { doc: Doc; date: string; onEdit: EditWorkout; onMsg: (m: string) => void; onPlan: (from: string) => void }) {
  const [from, setFrom] = useState(() => monday(date));
  const w = weekOf(doc, from), prev = weekOf(doc, addDays(from, -7)), vo2 = lastVo2(doc), now = from === monday(date), note = coachNote(doc);
  const plan = w.days.flatMap((d) => workoutsOn(doc, d.date)).filter((x) => x.sport !== 'descanso');
  // Con la semana a medias se compara con los mismos días de la anterior.
  const upTo = now ? w.days.findIndex((d) => d.date === date) + 1 : 7, prevMin = prev.days.slice(0, upTo).reduce((n, d) => n + d.min, 0), diff = w.min - prevMin;
  const max = Math.max(60, ...w.days.map((d) => d.min)), watch = w.min > 0 || prevMin > 0;
  return (
    <Fold id="semana" className="yo-tile wide" color="#2f6f5e" title={`🏅 ${now ? 'Tu semana' : `Semana del ${dayText(from)}`}`}>
      {note && <blockquote className="yo-note">🧑‍🏫 {note.text}</blockquote>}
      <div className="yo-weekbar">
        <button aria-label="Semana anterior" onClick={() => setFrom(addDays(from, -7))}>◀</button>
        <b>{short(from)} – {short(addDays(from, 6))}</b>
        <button aria-label="Semana siguiente" onClick={() => setFrom(addDays(from, 7))}>▶</button>
        {!now && <button onClick={() => setFrom(monday(date))}>Esta semana</button>}
        <button className="primary" onClick={() => onPlan(planTarget(from, date))}>✨ Proponer mi semana</button>
        <button onClick={() => { const n = copyWeek(from); onMsg(n ? `Copiados ${n} entrenos de la semana anterior.` : 'No había nada que copiar en los días vacíos.'); }}>Repetir la anterior</button>
      </div>
      <div className="yo-stats">
        <div><b>{plan.filter((x) => x.done).length} de {plan.length}</b><small>entrenos hechos</small></div>
        {watch && <div><b>{hm(w.min)}</b><small>{diff === 0 ? 'igual que la anterior' : `${hm(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que la anterior`}</small></div>}
        {w.run > 0 && <div><b>{dec(w.run)} km</b><small>corriendo</small></div>}
        {vo2 && <div><b>{vo2}</b><small>VO₂ máx.</small></div>}
      </div>
      <div className="yo-week" aria-hidden="true">
        {w.days.map((d) => {
          const ws = workoutsOn(doc, d.date).filter((x) => x.sport !== 'descanso');
          return (
            <div key={d.date} className={d.date === date ? 'on' : ''}>
              <div className="col">
                {d.acts.map((a) => <i key={a.id} style={{ height: `${Math.max(26, (a.min / max) * 84)}px` }}>{actIcon(a.type)}</i>)}
                {!d.acts.length && ws.map((x) => <i key={x.id} className={x.done ? '' : 'plan'} style={x.done ? { height: 40 } : undefined}>{sportInfo(x.sport).icon}</i>)}
              </div>
              <small>{d.min ? `${d.min}′` : '\u00a0'}</small><b>{dayName(d.date)[0].toUpperCase()}</b>
            </div>);
        })}
      </div>
      <small className="yo-read">Lleno: hecho · Con borde: previsto. Toca un entreno para cambiarlo o pasarlo de día.</small>
      <div className="midia-week">
        {w.days.map((d) => {
          const { rows, left } = pair(workoutsOn(doc, d.date), d.acts);
          return (
            <div key={d.date} className={d.date === date ? 'midia-day hoy' : 'midia-day'}>
              <span className="dn">{dayName(d.date)} {num(d.date)}</span>
              <div className="grow">
                {rows.map(({ w: x, a }) => (
                  <div key={x.id} className="midia-row">
                    <button className="grow as-btn" onClick={() => onEdit(x)}>{sportInfo(x.sport).icon} <b>{workoutText(x).label}</b>{workoutText(x).extra ? ` · ${workoutText(x).extra}` : ''}
                      {a && <small className="yo-ex">{x.id === `wo_g${a.id}` ? [a.start, a.hr ? `❤️ ${a.hr}` : ''].filter(Boolean).join(' · ') : actLine(a)}{a.sets && <><br />{a.sets.map(exSetText).join(' — ')}</>}</small>}</button>
                    {x.sport !== 'descanso' && <button className={x.done ? 'tick on' : 'tick'} title="Hecho" aria-label={x.done ? 'Hecho' : 'Marcar como hecho'} onClick={() => saveWorkout({ ...x, done: !x.done })}>{x.done ? '✓' : ''}</button>}
                  </div>
                ))}
                {left.map((a) => <div key={a.id} className="midia-row"><span className="grow">{actIcon(a.type)} <b>{actLabel(a)}</b><small className="yo-ex">{actLine(a)}{a.sets && <><br />{a.sets.map(exSetText).join(' — ')}</>}</small></span></div>)}
              </div>
              <button className="midia-ico" aria-label={`Añadir entreno el ${dayText(d.date)}`} onClick={() => onEdit({ date: d.date, sport: 'gym' })}>+</button>
            </div>);
        })}
      </div>
    </Fold>
  );
}

// ---------- Resumen del domingo ----------

export function SundayCard({ doc, date, onPlan }: { doc: Doc; date: string; onPlan: (from: string) => void }) {
  const s = sundaySummary(doc, date);
  if (!s || (!s.done && !s.planned)) return null;
  const diff = s.min - s.prevMin;
  return (
    <Fold id="domingo" className="yo-tile wide yo-sunday" title={`🗓️ ${date === addDays(s.from, 6) ? 'Así ha ido tu semana' : 'Así fue la semana pasada'}`}>
      <p><b>{s.done} {s.done === 1 ? 'día' : 'días'} de entreno, {hm(s.min)}</b>{s.prevMin > 0 && diff !== 0 && ` · ${hm(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que la anterior`}</p>
      {s.best.length > 0 && <ul>{s.best.slice(0, 6).map((b) => <li key={b}>{b}</li>)}</ul>}
      <h4>{date === addDays(s.from, 6) ? 'La que viene' : 'Esta semana'}</h4>
      {s.planned
        ? <p>{s.next.filter((d) => d.items.length).map((d) => `${dayName(d.date)}: ${d.items.map((x) => `${sportInfo(x.sport).icon} ${workoutText(x).extra || workoutText(x).label}`).join(' y ')}`).join(' · ')}</p>
        : <p>Aún sin plan.</p>}
      <button className={s.planned ? '' : 'primary'} onClick={() => onPlan(monday(s.next[0].date))}>✨ {s.planned ? 'Completar la semana' : 'Proponer mi semana'}</button>
    </Fold>
  );
}

// ---------- Mi entrenador ----------

/** El chat del entrenador: copiar los datos, pegar su plan y ver su último mensaje. Sirve con Claude gratis. */
export function Coach({ doc, date }: { doc: Doc; date: string }) {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState(() => localStorage.getItem('entrenador-salud') !== '0');
  const [msg, setMsg] = useState('');
  const note = coachNote(doc), text = open ? coachText(doc, date, health) : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg('✓ Copiado. Pégalo en el chat de tu entrenador.'); }
    catch { setMsg('No se ha podido copiar solo: selecciona el texto de abajo y cópialo.'); }
  };
  return (
    <Fold id="entrenador" closed className="yo-tile wide yo-coach" color="#1f4e79" title="🧑‍🏫 Preguntar a un entrenador (Claude)">
      {note ? <blockquote>{note.text}<small>{dayText(note.date)} · <button className="link" onClick={() => setCoachNote('', date)}>Quitar</button></small></blockquote>
        : <p className="hint">Habla con Claude como con un entrenador: copia tus datos, pídele el plan y pega aquí lo que te dé.</p>}
      <div className="midia-chips"><button className="primary" onClick={() => { setMsg(''); setOpen(true); }}>📋 Mis datos para el entrenador</button><PasteOrdersButton label="✦ Pegar su plan" /></div>
      {open && (
        <Modal wide title="📋 Mis datos para el entrenador" onClose={() => setOpen(false)} actions={<>
          <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Abrir Claude ↗</a><span className="spacer" />
          <button onClick={() => setOpen(false)}>Cerrar</button><button className="primary" onClick={copy}>Copiar</button></>}>
          <p><b>1.</b> Copia y pégalo en el chat de tu entrenador (uno nuevo o el de siempre). <b>2.</b> Pídele lo que quieras: «prepárame enero», «hoy estoy cansado, ¿qué hago?». <b>3.</b> Copia el bloque que te dé y pégalo en «✦ Pegar su plan».</p>
          <label><input type="checkbox" checked={health} onChange={(e) => { setHealth(e.target.checked); localStorage.setItem('entrenador-salud', e.target.checked ? '1' : '0'); }} /> Incluir cómo me recupero (sueño, VFC, pulso y estrés)</label>
          {msg && <p className="midia-msg" role="status">{msg}</p>}
          <textarea readOnly rows={12} value={text} style={{ width: '100%', fontSize: 12 }} aria-label="Texto para el entrenador" />
          <p className="hint">Lleva tus datos de entreno.</p>
        </Modal>)}
    </Fold>
  );
}

// ---------- Récords ----------

function Spark({ pts, goal, down, label, big }: { pts: { date: string; v: number; text: string }[]; goal?: number; down?: boolean; label: string; big?: boolean }) {
  const [sel, setSel] = useState<number | null>(null);
  const W = big ? 600 : 120, H = big ? 150 : 36, all = [...pts.map((p) => p.v), ...(goal ? [goal] : [])];
  const lo = Math.min(...all), hi = Math.max(...all), r = big ? 5 : 3.5, t0 = at(pts[0].date).getTime(), t1 = at(pts.at(-1)!.date).getTime();
  const x = (d: string) => (t1 === t0 ? W / 2 : 8 + ((at(d).getTime() - t0) / (t1 - t0)) * (W - 16));
  const y = (v: number) => { const f = hi === lo ? 0.5 : (v - lo) / (hi - lo); return 8 + (down ? f : 1 - f) * (H - 16); };
  const i = sel ?? pts.length - 1;
  return <>
    <svg className={big ? 'yo-line' : 'yo-spark'} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}
      onPointerMove={big ? (e) => { const b = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - b.left) / b.width) * W; setSel(pts.reduce((m, p, n) => (Math.abs(x(p.date) - px) < Math.abs(x(pts[m].date) - px) ? n : m), 0)); } : undefined}
      onPointerLeave={big ? () => setSel(null) : undefined}>
      {!!goal && <line x1="0" x2={W} y1={y(goal)} y2={y(goal)} stroke="#5b6773" strokeWidth="1.5" strokeDasharray="6 4" />}
      <polyline fill="none" stroke="#2f6f5e" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={pts.map((p) => `${x(p.date).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} />
      {big && pts.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.v)} r="2.5" fill="#2f6f5e" />)}
      <circle cx={x(pts[i].date)} cy={y(pts[i].v)} r={r} fill="#2f6f5e" stroke="#fff" strokeWidth="2" />
    </svg>
    {big && <p className="yo-trend"><b>{pts[i].text}</b> <small>{dayText(pts[i].date)}</small></p>}
  </>;
}

export function Records({ doc, date }: { doc: Doc; date: string }) {
  const [all, setAll] = useState(false);
  const [pick, setPick] = useState<Strength | null>(null);
  const [form, setForm] = useState<{ kind: 'marca' | 'objetivo'; text: string } | null>(null);
  const lifts = strength(doc), r = running(doc), shown = all ? lifts : lifts.slice(0, 6);
  const save = () => { const s = parseRaceTime(form!.text); if (!s) return; if (form!.kind === 'marca') addMark(date, s); else setGoal5k(s); setForm(null); };
  const left = r.goal && r.best5 ? r.best5.secs - r.goal : undefined;
  return (
    <Fold id="records" className="yo-tile wide yo-records" color="#2f6f5e" title="🏆 Récords">
      <div className="yo-two"><div>
        <h4>🏃 Corriendo</h4>
        <div className="yo-stats">
          <div><b>{r.best5 ? raceTime(r.best5.secs) : '–'}</b><small>5 km{r.best5 ? ` · ${short(r.best5.date)}` : ''}</small></div>
          {r.best1 && <div><b>{raceTime(r.best1.secs)}</b><small>1 km · {short(r.best1.date)}</small></div>}
          {r.longest && <div><b>{dec(r.longest.km)} km</b><small>la más larga · {short(r.longest.date)}</small></div>}
        </div>
        {r.k5.length > 1 && <Spark big down pts={r.k5.map((p) => ({ date: p.date, v: p.secs, text: `5 km en ${raceTime(p.secs)}` }))} goal={r.goal} label={`Tus 5 km: ${r.k5.map((p) => `${short(p.date)}, ${raceTime(p.secs)}`).join('; ')}`} />}
        <small className="yo-read">{!r.goal ? 'Pon tu objetivo de 5 km.' : `${r.k5.length > 1 ? 'Línea de puntos: tu' : 'Tu'} objetivo, ${raceTime(r.goal)} (a ${raceTime(Math.round(r.goal / 5))} min/km)${left === undefined ? '' : left > 0 ? `. Te faltan ${raceTime(left)}` : '. ¡Conseguido! 🎉'}`}</small>
        <div className="midia-chips"><button className="link" onClick={() => setForm({ kind: 'marca', text: '' })}>+ Apuntar un 5 km</button><button className="link" onClick={() => setForm({ kind: 'objetivo', text: r.goal ? raceTime(r.goal) : '' })}>🎯 {r.goal ? 'Cambiar objetivo' : 'Objetivo'}</button></div>
        {form && <form className="midia-form" onSubmit={(e) => { e.preventDefault(); save(); }}><input autoFocus value={form.text} placeholder="28:30" aria-label={form.kind === 'marca' ? 'Tiempo de hoy en 5 km' : 'Tiempo que quieres en 5 km'} onChange={(e) => setForm({ ...form, text: e.target.value })} /><button className="primary" disabled={!parseRaceTime(form.text)}>Guardar</button></form>}
      </div><div>
        <h4>🏋️ Fuerza</h4>
        {!lifts.length && <p className="hint">Apunta los kilos en la hoja de la rutina y aquí verás tus récords.</p>}
        {shown.map((s) => (
          <button key={s.name} className="yo-lift" onClick={() => setPick(s)}>
            <span><b>{s.name}</b><small>{s.record && s.record >= addDays(date, -7) ? '🏆 ' : ''}{liftText(s.best)}{s.best.kg > s.first.kg ? ` · +${dec(s.best.kg - s.first.kg)} kg desde el ${short(s.first.date)}` : ''}</small></span>
            {s.days.length > 1 && <Spark pts={s.days.slice(-20).map((d) => ({ date: d.date, v: d.kg, text: '' }))} label={`${s.name}: progreso`} />}
          </button>))}
        {lifts.length > 6 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver los ${lifts.length}`}</button>}
      </div></div>
      {pick && (
        <Modal title={pick.name} onClose={() => setPick(null)} actions={<button onClick={() => setPick(null)}>Cerrar</button>}>
          <p><b>Tu récord: {liftText(pick.best)}</b> ({dayText(pick.best.date)})</p>
          {pick.days.length > 1 ? <Spark big pts={pick.days.map((d) => ({ date: d.date, v: d.kg, text: liftText(d) }))} label={`Kilos en ${pick.name}`} /> : <p className="hint">Con otro día apuntado verás aquí la línea.</p>}
          {progress(doc, pick.name).reverse().slice(0, 10).map((p) => <div key={p.date} className="midia-row"><span className="when">{short(p.date)}</span><span className="grow">{p.text}</span></div>)}
        </Modal>)}
    </Fold>
  );
}

// ---------- Calendario del año ----------

const LEVELS = ['#e9edf1', '#bfe0d3', '#7fbda6', '#3f8f76', '#1b5747'];
const LEVEL_TEXT = ['nada', 'menos de 30 min', '30 a 59 min', '1 h a 1 h 29', '1 h 30 o más'];
export function YearGrid({ doc, date }: { doc: Doc; date: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const days = trainedDays(doc), st = weekStreak(doc, date), start = addDays(monday(date), -51 * 7);
  const n = [...days.keys()].filter((d) => d >= start && d <= date).length;
  const half = (first: number) => {
    const weeks = Array.from({ length: 26 }, (_, i) => addDays(start, (first + i) * 7));
    return (
      <svg key={first} viewBox="0 0 312 98" role="img" aria-label="Días de entreno">
        {weeks.map((m, i) => (i === 0 || m.slice(5, 7) !== weeks[i - 1].slice(5, 7)) && (i < 24) && !(i === 0 && weeks[1].slice(5, 7) !== m.slice(5, 7)) ? <text key={m} x={i * 12} y="9">{at(m).toLocaleDateString('es-ES', { month: 'short' })}</text> : null)}
        {weeks.flatMap((m, i) => Array.from({ length: 7 }, (_, j) => addDays(m, j)).map((d, j) => (d > date ? null
          : <rect key={d} x={i * 12} y={14 + j * 12} width="10" height="10" rx="2" fill={LEVELS[dayLevel(days.get(d) ?? 0)]} className={d === sel ? 'on' : d === date ? 'today' : ''} onClick={() => setSel(d === sel ? null : d)}><title>{dayText(d)}: {days.has(d) ? hm(days.get(d)!) : 'sin entreno'}</title></rect>)))}
      </svg>);
  };
  const acts = sel ? (healthDays(doc).find((d) => d.date === sel)?.acts ?? []).filter((a) => a.type !== 'walking') : [];
  const ws = sel ? workoutsOn(doc, sel).filter((w) => w.done) : [];
  return (
    <Fold id="ano" className="yo-tile wide yo-year" color="#2f6f5e" title="📅 Tu año">
      <div className="yo-stats">
        <div><b>{n}</b><small>días de entreno en 12 meses</small></div>
        <div><b>🔥 {st.now}</b><small>{st.now === 1 ? 'semana seguida' : 'semanas seguidas'}</small></div>
        <div><b>{st.best}</b><small>tu mejor racha</small></div>
      </div>
      <div className="yo-halves">{half(0)}{half(26)}</div>
      <p className="yo-read">{sel ? <><b>{dayText(sel)}</b>: {acts.length ? acts.map((a) => `${actIcon(a.type)} ${actLabel(a)} ${actText(a)}`).join(' · ') : ws.length ? ws.map((w) => `${sportInfo(w.sport).icon} ${workoutText(w).extra || workoutText(w).label}`).join(' · ') : 'sin entreno'}</> : 'Toca un día para ver qué hiciste.'}</p>
      <ul className="yo-legend">{LEVELS.map((c, i) => <li key={c}><i style={{ background: c }} />{LEVEL_TEXT[i]}</li>)}</ul>
      <small className="yo-read">La racha cuenta semanas con {STREAK_DAYS} días o más de entreno.</small>
    </Fold>
  );
}

// ---------- Qué te sienta bien ----------

export function Links({ doc, date }: { doc: Doc; date: string }) {
  const r = links(doc, date);
  return (
    <Fold id="sienta" className="yo-tile wide yo-links" color="#1f8a70" title="💡 Qué te sienta bien">
      {!r.found.length && <p className="hint">{!r.ready ? 'Todavía hay pocos días para comparar. En unas semanas saldrá solo.' : 'De momento no se ve ninguna diferencia clara entre unos días y otros.'}</p>}
      <div className="yo-linkgrid">{r.found.slice(0, 4).map((l) => {
        const max = Math.max(l.a.v, l.b.v);
        return <div key={l.id}><p><b>{l.good ? '👍' : '👀'} {l.text}</b></p>
          {[l.a, l.b].map((x, i) => <div key={x.label} className="yo-cmp"><span>{x.label}</span><i><u style={{ width: `${(x.v / max) * 100}%`, background: i ? '#b9c3cc' : '#1f8a70' }} /></i><b>{x.value}</b></div>)}
          <small>{l.a.n} días frente a {l.b.n}</small></div>;
      })}</div>
      {r.found.length > 0 && <small className="yo-read">Es lo que coincide en tus últimos 3 meses. No prueba que una cosa cause la otra.</small>}
    </Fold>
  );
}
