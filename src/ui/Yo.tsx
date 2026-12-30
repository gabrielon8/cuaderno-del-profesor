import { useState, type PointerEvent, type ReactNode } from 'react';
import {
  GARMIN_KEYS_URL, healthDays, hm, reading, usual, type Metric,
} from '../model/health';
import { addDays } from '../model/planner';
import type { Doc, Health } from '../model/types';
import { garminLast, garminOff, garminOn, garminReady, garminUpdate } from '../sync/garmin';
import { today } from './Attendance';
import { Coach, Links, Records, SundayCard, TrainToday, WeekCard, YearGrid, type EditWorkout } from './Entreno';
import { Fold, foldAll } from './Fold';
import { Musculos } from './Musculos';
import { Rutinas } from './Rutinas';
import { ask } from './dialogs';
import { usePrivacy } from './privacyState';

const C = { sleep: '#4b57c4', hrv: '#1f8a70', rhr: '#c8406b', stress: '#b8770f', steps: '#2a78b8' };
const STAGES: ['deep' | 'light' | 'rem' | 'awake', string, string][] = [['deep', 'Profundo', '#4b57c4'], ['light', 'Ligero', '#4f9fdc'], ['rem', 'REM', '#a04fc4'], ['awake', 'Despierto', '#c97a12']];
const M: Record<Metric, { label: string; show: (n: number) => string }> = {
  sleep: { label: 'Sueño', show: hm }, hrv: { label: 'VFC', show: (n) => `${Math.round(n)} ms` }, rhr: { label: 'Pulso en reposo', show: (n) => `${Math.round(n)} ppm` },
  stress: { label: 'Estrés', show: (n) => String(Math.round(n)) }, steps: { label: 'Pasos', show: (n) => Math.round(n).toLocaleString('es-ES') },
};
const at = (d: string) => new Date(`${d}T12:00:00`);
const shortDay = (d: string) => at(d).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const letter = (d: string) => ['D', 'L', 'M', 'X', 'J', 'V', 'S'][at(d).getDay()];

/** Mi día › «Yo»: cómo está hoy, qué le toca, su semana, sus récords y cómo se recupera. Los entrenos funcionan también sin reloj. */
export function Yo({ doc, onEdit, onMsg, onPlan }: { doc: Doc; onEdit: EditWorkout; onMsg: (m: string) => void; onPlan: (from: string) => void }) {
  const hidden = usePrivacy();
  const t = today();
  const [conf, setConf] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (hidden) return <section className="card yo-off"><p>🔒 Tu panel personal no se enseña con el modo privacidad puesto.</p></section>;
  const days = healthDays(doc);
  const update = async (key?: string) => {
    setBusy(true); setMsg(key ? 'Trayendo tus últimas semanas y los entrenos del año…' : 'Actualizando…');
    try { setMsg(await garminUpdate(t, key)); setConf(false); } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const last = garminLast() ?? Math.max(0, ...days.slice(-3).map((d) => d.at ?? 0));
  const setup = <Setup busy={busy} onKey={update} onOff={async () => { if (await ask('¿Desconectar Garmin de este móvil? Lo que ya se ha traído se queda en tu cuaderno.')) { garminOff(); setConf(false); setMsg('Garmin desconectado.'); } }} />;
  const training = <>
    <SundayCard doc={doc} date={t} onPlan={onPlan} />
    <div className="wide"><TrainToday doc={doc} date={t} onEdit={onEdit} /></div>
    <WeekCard doc={doc} date={t} onEdit={onEdit} onMsg={onMsg} onPlan={onPlan} />
    <Musculos doc={doc} date={t} />
    <Records doc={doc} date={t} />
  </>;
  if (!days.length) return <div className="yo">{msg && <p className="midia-msg" role="status">{msg}</p>}<Jump /><div className="yo-grid">{training}<YearGrid doc={doc} date={t} /><Rutinas doc={doc} /><Coach doc={doc} date={t} /><div className="wide">{setup}</div></div></div>;
  return (
    <div className="yo">
      <Hero doc={doc} days={days} date={t} />
      <div className="yo-bar">
        <span role="status">{msg || (last ? `Leído ${new Date(last).toLocaleString('es-ES', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : '')}</span>
        {garminReady() && garminOn() && <button disabled={busy} onClick={() => update()}>↻ Actualizar</button>}
        {garminReady() && <button className="link" onClick={() => setConf(!conf)}>⌚ {garminOn() ? 'Garmin' : 'Conectar Garmin'}</button>}
        {!garminReady() && <small className="hint">Se actualiza desde la app del móvil.</small>}
      </div>
      {conf && setup}
      <Jump />
      <div className="yo-grid">
        {training}
        <Sleep days={days} date={t} />
        <Recovery days={days} date={t} />
        <YearGrid doc={doc} date={t} />
        <Links doc={doc} date={t} />
        <Trend days={days} date={t} />
        <Rutinas doc={doc} />
        <Coach doc={doc} date={t} />
      </div>
      <p className="hint">Orientativo, sacado de tu reloj con reglas sencillas. No es un consejo médico.</p>
    </div>
  );
}

/** Atajos a cada apartado: en el móvil la pestaña es larga. */
const JUMPS: [string, string][] = [['🏅 Semana', 'semana'], ['💪 Músculos', 'musculos'], ['🏆 Récords', 'records'], ['😴 Sueño', 'sueno'], ['📅 Año', 'ano']];
function Jump() {
  const go = (id: string) => { foldAll(false, id); setTimeout(() => document.querySelector(`.yo [data-fold="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  return <nav className="yo-jump" aria-label="Ir a un apartado">
    <button className="chip" onClick={() => foldAll(true)}>▸ Plegar todo</button><button className="chip" onClick={() => foldAll(false)}>▾ Abrir todo</button>
    {JUMPS.map(([label, id]) => <button key={id} className="chip" onClick={() => go(id)}>{label}</button>)}</nav>;
}

function Setup({ busy, onKey, onOff }: { busy: boolean; onKey: (k: string) => void; onOff: () => void }) {
  const [key, setKey] = useState('');
  if (!garminReady()) return (
    <section className="card"><h3>⌚ Conecta tu reloj</h3>
      <p>Abre <b>Mi día › Yo</b> en la app del móvil y conecta Garmin allí. Después verás aquí tu panel, al sincronizar con Drive.</p></section>
  );
  return (
    <section className="card yo-setup"><h3>⌚ {garminOn() ? 'Cambiar la clave de Garmin' : 'Conecta tu reloj'}</h3>
      <ol>
        <li><a href={GARMIN_KEYS_URL} target="_blank" rel="noopener noreferrer">Abre la página de claves de Garmin</a> y entra con tu cuenta.</li>
        <li>Crea una clave personal. Elige que dure <b>un año</b> y cópiala: solo se enseña una vez.</li>
        <li>Pégala aquí:</li>
      </ol>
      <form className="midia-form" onSubmit={(e) => { e.preventDefault(); if (key.trim()) onKey(key); }}>
        <input type="password" autoComplete="off" value={key} placeholder="Clave de Garmin" aria-label="Clave de Garmin" onChange={(e) => setKey(e.target.value)} />
        <button className="primary" disabled={busy || !key.trim()}>{busy ? 'Conectando…' : 'Conectar'}</button>
      </form>
      <p className="hint">La clave se queda en este móvil: no va a Drive ni a las copias. Solo sirve para leer.</p>
      {garminOn() && <button className="link" onClick={onOff}>Desconectar Garmin</button>}
    </section>
  );
}

const LEVEL = { bien: '💪', normal: '🙂', suave: '🌙', sin: '⌚' };
function Hero({ doc, days, date }: { doc: Doc; days: Health[]; date: string }) {
  const r = reading(doc, date), d = days.find((x) => x.date === date), bb = d?.bb;
  const arc = Math.PI * 50;
  return (
    <section className={`yo-hero ${r.level}`}>
      <svg viewBox="0 0 128 82" role="img" aria-label={bb ? `Energía: ${bb} de 100` : 'Energía sin datos'}>
        <path d="M14 68 A50 50 0 0 1 114 68" className="track" />
        {!!bb && <path d="M14 68 A50 50 0 0 1 114 68" className="fill" strokeDasharray={`${(bb / 100) * arc} ${arc + 20}`} />}
        <text x="64" y="60" className="big">{bb ?? '–'}</text><text x="64" y="77" className="sub">Body Battery</text>
      </svg>
      <div>
        <h2>{LEVEL[r.level]} {r.title}</h2>
        <p>{r.text}</p>
        <ul>{r.signs.map((s) => <li key={s.text}>{s.ok ? '✓' : '⚠'} {s.text}</li>)}{d?.bbHigh && <li>🔋 Máximo de hoy: {d.bbHigh}</li>}</ul>
      </div>
    </section>
  );
}

function Tile({ title, color, wide, fold, closed, children }: { title: string; color: string; wide?: boolean; fold?: string; closed?: boolean; children: ReactNode }) {
  const cls = `yo-tile${wide ? ' wide' : ''}`;
  if (fold) return <Fold id={fold} className={cls} color={color} title={title} closed={closed}>{children}</Fold>;
  return <section className={`card ${cls}`}><h3><i style={{ background: color }} />{title}</h3>{children}</section>;
}
const lastOf = (days: Health[], date: string, k: keyof Health) => days.filter((d) => d.date >= addDays(date, -2) && d.date <= date && d[k] !== undefined).at(-1);
const when = (d: string, date: string) => (d === date ? '' : d === addDays(date, -1) ? ' · ayer' : ` · ${shortDay(d)}`);

/** Siete columnas (los últimos 7 días), con la de hoy marcada y una línea de meta. */
function Bars({ days, date, k, color, goal, goalText }: { days: Health[]; date: string; k: Metric; color: string; goal?: number; goalText?: string }) {
  const [pick, setPick] = useState<string | null>(null);
  const seven = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6)), val = (d: string) => days.find((x) => x.date === d)?.[k];
  const max = Math.max(goal ?? 0, ...seven.map((d) => val(d) ?? 0)) || 1, H = 62, y = (n: number) => H - (n / max) * (H - 6);
  const p = pick && val(pick) !== undefined ? pick : null;
  return <>
    <svg className="yo-bars" viewBox="0 0 224 80" role="img" aria-label={`${M[k].label}, últimos 7 días: ${seven.map((d) => (val(d) === undefined ? 'sin dato' : M[k].show(val(d)!))).join(', ')}`}>
      {seven.map((d, i) => { const v = val(d), top = v === undefined ? H : Math.min(H - 2, y(v)); return (
        <g key={d} onClick={() => setPick(d === pick ? null : d)} onPointerEnter={(e) => e.pointerType === 'mouse' && setPick(d)}>
          <rect x={i * 32} y="0" width="32" height="80" fill="transparent" />
          {v !== undefined && <path d={`M${i * 32 + 6} ${H}V${top + 4}q0-4 4-4h12q4 0 4 4V${H}z`} fill={color} opacity={(p ?? date) === d ? 1 : 0.42} />}
          <text x={i * 32 + 16} y="76" className={d === date ? 'on' : ''}>{letter(d)}</text>
        </g>); })}
      {!!goal && <line x1="0" x2="224" y1={y(goal)} y2={y(goal)} className="ref" />}
    </svg>
    <small className="yo-read">{p ? `${shortDay(p)}: ${M[k].show(val(p)!)}` : goalText ?? 'Últimos 7 días'}</small>
  </>;
}

function Sleep({ days, date }: { days: Health[]; date: string }) {
  const d = lastOf(days, date, 'sleep');
  if (!d) return null;
  const total = STAGES.reduce((n, [k]) => n + (d[k] ?? 0), 0);
  return (
    <Tile title={`😴 Sueño${when(d.date, date)}`} color={C.sleep} wide fold="sueno">
      <div className="yo-two"><div>
        <p className="yo-num">{hm(d.sleep!)}{d.score && <span className="yo-pill">Nota {d.score}</span>}</p>
        <small>{d.bed && d.wake ? `De ${d.bed} a ${d.wake}` : ''}{d.need ? ` · Necesitabas ${hm(d.need)}` : ''}</small>
        {total > 0 && <>
          <div className="yo-stack" role="img" aria-label={STAGES.map(([k, l]) => `${l} ${hm(d[k] ?? 0)}`).join(', ')}>{STAGES.map(([k, , c]) => (d[k] ? <i key={k} style={{ flexGrow: d[k], background: c }} /> : null))}</div>
          <ul className="yo-legend">{STAGES.map(([k, l, c]) => <li key={k}><i style={{ background: c }} />{l} <b>{hm(d[k] ?? 0)}</b></li>)}</ul>
        </>}
      </div><div><Bars days={days} date={date} k="sleep" color={C.sleep} goal={d.need ?? 480} goalText={`Línea: ${hm(d.need ?? 480)}${d.need ? ', lo que necesitabas' : ''}`} /></div></div>
    </Tile>
  );
}

/** Línea con los huecos sin unir; `band` es el rango normal. */
function Line({ pts, color, band, w = 240, h = 70, sel }: { pts: (number | undefined)[]; color: string; band?: [number, number]; w?: number; h?: number; sel?: number }) {
  const all = [...pts.filter((x): x is number => x !== undefined), ...(band ?? [])];
  if (!all.length) return null;
  const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.12 || 1;
  const x = (i: number) => 6 + (i / Math.max(1, pts.length - 1)) * (w - 12), y = (n: number) => h - 5 - ((n - lo + pad) / (hi - lo + 2 * pad)) * (h - 10);
  let path = ''; pts.forEach((v, i) => { if (v !== undefined) path += `${i && pts[i - 1] !== undefined ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; });
  const end = sel ?? pts.reduce<number>((n, v, i) => (v === undefined ? n : i), 0);
  return <>
    {band && <rect x="0" width={w} y={y(band[1])} height={y(band[0]) - y(band[1])} fill={color} opacity=".13" rx="4" />}
    <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    {pts.map((v, i) => (v !== undefined && pts[i - 1] === undefined && pts[i + 1] === undefined ? <circle key={i} cx={x(i)} cy={y(v)} r="2" fill={color} /> : null))}
    {pts[end] !== undefined && <circle cx={x(end)} cy={y(pts[end]!)} r="5" fill={color} stroke="#fff" strokeWidth="2" />}
  </>;
}
const seriesOf = (days: Health[], date: string, k: Metric, n: number) => { const by = new Map(days.map((d) => [d.date, d[k]])); return Array.from({ length: n }, (_, i) => { const d = addDays(date, i - n + 1); return { d, v: by.get(d) }; }); };

function Hrv({ days, date }: { days: Health[]; date: string }) {
  const d = lastOf(days, date, 'hrv');
  if (!d) return null;
  const inside = !d.hrvLow || !d.hrvHigh ? '' : d.hrv! < d.hrvLow ? 'Por debajo de tu rango' : d.hrv! > d.hrvHigh ? 'Por encima de tu rango' : 'En tu rango';
  return (
    <Tile title={`💓 VFC${when(d.date, date)}`} color={C.hrv}>
      <p className="yo-num">{d.hrv} <small>ms</small></p>
      <small>{inside}{inside && ` (${d.hrvLow}–${d.hrvHigh})`}</small>
      <svg viewBox="0 0 240 70" role="img" aria-label="VFC de las últimas dos semanas"><Line pts={seriesOf(days, date, 'hrv', 14).map((x) => x.v)} color={C.hrv} band={d.hrvLow && d.hrvHigh ? [d.hrvLow, d.hrvHigh] : undefined} /></svg>
      <small className="yo-read">14 días{d.hrvLow ? ' · la franja es tu rango normal' : ''}</small>
    </Tile>
  );
}

function Small({ days, date, k, icon, up, down }: { days: Health[]; date: string; k: 'rhr' | 'stress'; icon: string; up: string; down: string }) {
  const d = lastOf(days, date, k);
  if (!d) return null;
  const base = usual(days, k, d.date), diff = base === undefined ? 0 : Math.round(d[k]! - base);
  return (
    <Tile title={`${icon} ${M[k].label}${when(d.date, date)}`} color={C[k]}>
      <p className="yo-num">{d[k]} <small>{k === 'rhr' ? 'ppm' : 'de 100'}</small></p>
      <small>{base === undefined ? 'Aún aprendiendo lo tuyo' : !diff ? 'Como siempre' : `${Math.abs(diff)} ${diff > 0 ? up : down}`}</small>
      <svg viewBox="0 0 240 70" role="img" aria-label={`${M[k].label} de las últimas dos semanas`}><Line pts={seriesOf(days, date, k, 14).map((x) => x.v)} color={C[k]} /></svg>
      <small className="yo-read">14 días</small>
    </Tile>
  );
}

/** VFC, pulso, estrés y pasos en una sola tarjeta: de un vistazo, y con las gráficas al tocarla. */
function Recovery({ days, date }: { days: Health[]; date: string }) {
  const cell = (k: 'hrv' | 'rhr' | 'stress' | 'steps', icon: string) => {
    const d = lastOf(days, date, k);
    if (!d) return null;
    const v = d[k]!, base = usual(days, k, d.date), diff = base === undefined ? 0 : Math.round(v - base);
    const text = k === 'hrv' && d.hrvLow && d.hrvHigh ? (v < d.hrvLow ? 'por debajo de tu rango' : v > d.hrvHigh ? 'por encima de tu rango' : 'en tu rango')
      : k === 'steps' ? (d.stepGoal ? (v >= d.stepGoal ? 'meta cumplida' : `de ${M.steps.show(d.stepGoal)}`) : '') : base === undefined ? '' : !diff ? 'como siempre' : `${Math.abs(diff)} ${diff > 0 ? 'más' : 'menos'} que lo tuyo`;
    return <span key={k}><small>{icon} {M[k].label}{when(d.date, date)}</small><b>{M[k].show(v)}</b><small>{text}</small></span>;
  };
  const cells = [cell('hrv', '💓'), cell('rhr', '❤️'), cell('stress', '🌊'), cell('steps', '👟')].filter(Boolean);
  if (!cells.length) return null;
  return (
    <Tile title="🔋 Recuperación" color={C.hrv} wide fold="recuperacion"><div className="yo-recov">{cells}</div>
      <details className="yo-fold"><summary>Ver las gráficas</summary>
      <div className="yo-grid">
        <Hrv days={days} date={date} />
        <Small days={days} date={date} k="rhr" icon="❤️" up="más alto que lo tuyo" down="más bajo que lo tuyo" />
        <Small days={days} date={date} k="stress" icon="🌊" up="más que lo tuyo" down="menos que lo tuyo" />
        <Steps days={days} date={date} />
      </div>
    </details></Tile>
  );
}

function Steps({ days, date }: { days: Health[]; date: string }) {
  const d = lastOf(days, date, 'steps');
  if (!d) return null;
  const goal = d.stepGoal, left = goal ? goal - d.steps! : 0;
  return (
    <Tile title={`👟 Pasos${when(d.date, date)}`} color={C.steps}>
      <p className="yo-num">{M.steps.show(d.steps!)}</p>
      <small>{!goal ? '' : left > 0 ? `Te faltan ${M.steps.show(left)}` : '🎉 Meta cumplida'}</small>
      <Bars days={days} date={date} k="steps" color={C.steps} goal={goal} goalText={goal ? `Línea: tu meta, ${M.steps.show(goal)}` : undefined} />
    </Tile>
  );
}

function Trend({ days, date }: { days: Health[]; date: string }) {
  const [k, setK] = useState<Metric>('sleep');
  const [n, setN] = useState(30);
  const [sel, setSel] = useState<number | null>(null);
  const s = seriesOf(days, date, k, n), v = s.map((x) => x.v), ok = v.filter((x): x is number => x !== undefined);
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  const half = Math.floor(n / 2), a = v.slice(0, half).filter((x): x is number => x !== undefined), b = v.slice(half).filter((x): x is number => x !== undefined);
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), i = Math.round(((e.clientX - r.left) / r.width * 600 - 6) / 588 * (n - 1));
    setSel(Math.max(0, Math.min(n - 1, i)));
  };
  const p = sel !== null ? s[sel] : null;
  return (
    <Tile title="📈 Tendencias" color={C[k]} wide fold="tendencias" closed>
      <div className="midia-chips">
        {(Object.keys(M) as Metric[]).map((x) => <button key={x} className={x === k ? 'chip on' : 'chip'} aria-pressed={x === k} onClick={() => { setK(x); setSel(null); }}>{M[x].label}</button>)}
        <select aria-label="Cuántos días" value={n} onChange={(e) => { setN(Number(e.target.value)); setSel(null); }}><option value={14}>14 días</option><option value={30}>30 días</option><option value={56}>8 semanas</option></select>
      </div>
      {ok.length < 2 ? <p className="hint">Todavía hay pocos días.</p> : <>
        <p className="yo-trend"><b>{p ? (p.v === undefined ? 'Sin dato' : M[k].show(p.v)) : M[k].show(mean(ok))}</b> <small>{p ? shortDay(p.d) : `de media${a.length > 2 && b.length > 2 ? ` · la segunda mitad, ${M[k].show(mean(b))}; la primera, ${M[k].show(mean(a))}` : ''}`}</small></p>
        <svg className="yo-line" viewBox="0 0 600 150" onPointerDown={move} onPointerMove={move} onPointerLeave={() => setSel(null)} role="img" aria-label={`${M[k].label}, ${n} días. Media ${M[k].show(mean(ok))}`}>
          {sel !== null && <line x1={6 + (sel / (n - 1)) * 588} x2={6 + (sel / (n - 1)) * 588} y1="0" y2="150" stroke="#c3cad2" />}
          <Line pts={v} color={C[k]} w={600} h={150} sel={sel ?? undefined} />
        </svg>
        <div className="yo-axis"><small>{shortDay(s[0].d)}</small><small>entre {M[k].show(Math.min(...ok))} y {M[k].show(Math.max(...ok))}</small><small>hoy</small></div>
        <details><summary>Ver los números</summary><table className="yo-table"><tbody>{[...s].reverse().filter((x) => x.v !== undefined).map((x) => <tr key={x.d}><td>{shortDay(x.d)}</td><td>{M[k].show(x.v!)}</td></tr>)}</tbody></table></details>
      </>}
    </Tile>
  );
}
