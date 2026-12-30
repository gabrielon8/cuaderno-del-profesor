import { useState } from 'react';
import { dec } from '../model/health';
import { MUSCLES, muscleLevel, muscleMap, type Muscle } from '../model/musculos';
import type { Doc } from '../model/types';
import { Fold } from './Fold';

// Medio cuerpo (el lado izquierdo del dibujo); el otro es el mismo, en espejo.
const BODY = 'M50 27L44.500 27C44.500 32 44 35 42 37C37 40 30 41 25.500 44C19.500 47 17 54 17 62C16.500 72 13.500 81 11.500 91C9.500 101 7 109 5.500 116C4.500 123 9 126 12 121C15.500 112 20 103 23 94C25.500 86 27 78 28 71C28.500 81 31 90 31.500 98C29 107 27.500 116 27.500 126C27.500 142 30 153 31.500 163C30 176 32.500 192 34.500 205L30.500 212C31 215 43 215 44 212L43.500 204C46 190 47 176 45.500 163C48 150 49.500 138 50 125Z';
const DELT = 'M26.500 45.500C20.500 48 18 54.500 18.300 62C23 61.500 27.500 57 30.200 50C30.800 46.500 29.500 44.600 26.500 45.500Z';
const ARM = 'M18.600 64.500C22.500 63.500 26 61 27.800 57.500C28 66 26.500 75 24 82.500C21.500 84.500 17.500 83.500 16.200 81.500C16.800 75.500 18 70 18.600 64.500Z';
const FORE = 'M15.700 84C17.500 86 21 86.800 23.300 85C21.500 94 17 104 13.200 112.500L9 110.500C10.500 102 13 92 15.700 84Z';
const FRONT: [Muscle, string][] = [
  ['trapecio', 'M44 36.500C41 39.500 36 41.500 31.500 43.200C37 45 43 45.800 48.800 46L48.800 39Z'], ['hombro', DELT],
  ['pecho', 'M49.200 48C42.500 46.300 35.500 46.300 32.300 48.800C30.200 53.500 29 59 29.300 63.500C34 69 44 69 49.200 65Z'], ['biceps', ARM], ['antebrazo', FORE],
  ['abdomen', 'M49.200 68C46 70 42.500 71 40.500 71.500C39.800 84 40.300 96 42.300 106C44.300 112 47 116.500 49.200 118.500Z'],
  ['oblicuos', 'M38.600 71.500C34.500 71 31.500 69.500 29.500 67.500C30.300 78 32.800 88 33.200 96C34.800 101 37.800 105 40.500 107C38.300 96 38 84 38.600 71.500Z'],
  ['cuadriceps', 'M31.300 104C35 109 43 113 46.800 123C47.800 136 45 150 41.800 157.500C39 160.500 35.500 160.500 33.500 157.500C30.300 146 27.800 122 31.300 104Z'],
  ['gemelo', 'M33 166C36 168.500 40.500 168.500 44 166C45.200 178 44 190 41.500 200L36.500 200C33.800 190 31.800 178 33 166Z'],
];
const BACK: [Muscle, string][] = [
  ['trapecio', 'M49.200 32L45.500 33C44 38.500 37 41.300 31.500 43.200C37 48 44 57 49.200 74Z'], ['hombro', DELT],
  ['espalda', 'M31.500 49.500C36 52 43 62 48.300 77.500L49.200 91C43 91.500 36.500 88.500 33 82C30 74 28.800 60 31.500 49.500Z'], ['triceps', ARM], ['antebrazo', FORE],
  ['lumbar', 'M49.200 93.500C43 94 37 91.300 33.300 86.500C33.800 92 33.700 96 33.200 99.500C39 102 45 105.500 49.200 109Z'],
  ['gluteo', 'M32.300 101.500C28.800 110 28.500 119.500 30.500 126.500C37 131.500 45 131 49.200 126L49.200 111.500C44 107.500 38 104 32.300 101.500Z'],
  ['isquios', 'M30.800 129.500C37 134.500 44 134 48.300 130C47.300 142 45 152 42.500 159.500C39.500 162.500 36 162.500 34 159.500C31.500 150 30 140 30.800 129.500Z'],
  ['gemelo', 'M33.300 165C36.500 167.500 41 167 44.300 164.500C46.500 174 45 184 41.800 192L36.300 192C32.300 184 31 174 33.300 165Z'],
];

function Body({ title, parts, level, pick, onPick }: { title: string; parts: [Muscle, string][]; level: (m: Muscle) => number; pick: Muscle | null; onPick: (m: Muscle) => void }) {
  const half = <><path d={BODY} className="skin" />{parts.map(([m, d]) => <path key={m} d={d} className={`mu l${level(m)}${pick === m ? ' on' : ''}`} onClick={() => onPick(m)}><title>{MUSCLES[m]}</title></path>)}</>;
  return (
    <figure>
      <svg viewBox="0 0 100 218" role="img" aria-label={`${title}. ${parts.filter(([m]) => level(m) > 1).map(([m]) => MUSCLES[m]).join(', ') || 'Nada trabajado'}`}>
        <ellipse cx="50" cy="15" rx="10" ry="13" className="skin" />
        <g>{half}</g><g transform="translate(100 0) scale(-1 1)">{half}</g>
      </svg>
      <figcaption>{title}</figcaption>
    </figure>
  );
}

const sets = (n: number) => `${dec(n)} ${n === 1 ? 'serie' : 'series'}`;
/** Mi día › «Yo»: el cuerpo, de frente y de espalda, con lo trabajado. */
export function Musculos({ doc, date }: { doc: Doc; date: string }) {
  const [n, setN] = useState(7);
  const [pick, setPick] = useState<Muscle | null>(null);
  const map = muscleMap(doc, date, n), all = Object.keys(MUSCLES) as Muscle[];
  if (!muscleMap(doc, date, 28).gym && !all.some((m) => map.by[m].cardio.length)) return null;
  const level = (m: Muscle) => muscleLevel(map.by[m], n);
  const top = all.filter((m) => map.by[m].sets).sort((a, b) => map.by[b].sets - map.by[a].sets), max = top.length ? map.by[top[0]].sets : 1;
  const on = (m: Muscle) => setPick(pick === m ? null : m), p = pick && map.by[pick];
  return (
    <Fold id="musculos" className="yo-tile wide yo-mus" color="#b5402a" title="💪 Músculos"
      extra={<select aria-label="Cuántos días" value={n} onChange={(e) => setN(Number(e.target.value))}><option value={7}>7 días</option><option value={28}>4 semanas</option></select>}>
      {map.forgotten && <p className="yo-forgot">👀 {map.forgotten}</p>}
      <div className="yo-body">
        <div className="figs"><Body title="Delante" parts={FRONT} level={level} pick={pick} onPick={on} /><Body title="Detrás" parts={BACK} level={level} pick={pick} onPick={on} /></div>
        <div>
          {p ? <div className="yo-pick" role="status"><b>{MUSCLES[pick]}</b> <small>{p.sets ? sets(p.sets) : p.cardio.length ? 'solo cardio' : 'sin trabajar'}</small>
            {[...p.ex].sort((a, b) => b[1] - a[1]).map(([e, s]) => <div key={e}><span>{e}</span><small>{sets(s)}</small></div>)}
            {!!p.cardio.length && <div><span>{p.cardio.join(', ')}</span><small>cardio</small></div>}
          </div> : <small>Toca un músculo para ver sus ejercicios.</small>}
          <ul className="yo-top">{top.slice(0, pick ? 4 : 8).map((m) => (
            <li key={m}><button onClick={() => on(m)}><span>{MUSCLES[m]}</span><i><u className={`l${level(m)}`} style={{ width: `${(map.by[m].sets / max) * 100}%` }} /></i><b>{dec(map.by[m].sets)}</b></button></li>))}</ul>
          {!!map.noDetail && <small>{map.noDetail === 1 ? 'Un día de gym no tiene' : `${map.noDetail} días de gym no tienen`} ejercicios apuntados.</small>}
          {!!map.unknown.length && <small>Sin músculo conocido: {map.unknown.join(', ')}.</small>}
        </div>
      </div>
      <ul className="yo-legend"><li><i className="l1" />Solo cardio</li><li><i className="l2" />Poco (menos de 5)</li><li><i className="l3" />Bien (5 a 9)</li><li><i className="l4" />Mucho (10 o más)</li></ul>
      <small>Series a la semana. Si un músculo solo ayuda en un ejercicio, cuenta media serie. El cardio es aproximado.</small>
    </Fold>
  );
}
