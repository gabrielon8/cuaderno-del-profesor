// El calendario personal del mes: tus citas, cumpleaños y entrenos, día a día.
import { personalEvents } from './calendar';
import { datos } from './datos';
import { live } from './grading';
import { sportInfo, workoutText } from './midia';
import { addDays } from './planner';
import type { CalEvent, Doc } from './types';
import { birthdays } from './vida';

export interface DayItem { kind: 'cita' | 'cumple' | 'entreno'; time: string; title: string; done?: boolean; event?: CalEvent }

export function itemsBetween(doc: Doc, from: string, to: string): Record<string, DayItem[]> {
  const out: Record<string, DayItem[]> = {};
  const add = (date: string, item: DayItem) => { if (date >= from && date <= to) (out[date] ??= []).push(item); };
  for (const e of personalEvents(doc, from, to)) {
    for (let d = e.date < from ? from : e.date; d <= (e.end ?? e.date) && d <= to; d = addDays(d, 1)) add(d, { kind: 'cita', time: e.start ?? '', title: e.title, event: e });
  }
  for (const b of birthdays(doc, from)) add(b.date, { kind: 'cumple', time: '', title: b.name });
  for (const x of datos(doc)) if (x.next) add(x.next, { kind: 'cita', time: '', title: `🔖 ${x.title}` });
  for (const w of live(doc.workouts)) {
    if (w.sport !== 'descanso') add(w.date, { kind: 'entreno', time: '', title: `${sportInfo(w.sport).icon} ${Object.values(workoutText(w)).filter(Boolean).join(' · ')}`, done: !!w.done });
  }
  for (const list of Object.values(out)) list.sort((a, b) => `${a.kind !== 'cita'}${a.time}`.localeCompare(`${b.kind !== 'cita'}${b.time}`));
  return out;
}

/** Las semanas (lunes a domingo) que pintan el mes «AAAA-MM». */
export function monthGrid(month: string): string[][] {
  const first = `${month}-01`;
  let d = addDays(first, -((new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7));
  const weeks: string[][] = [];
  do {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
    d = addDays(d, 7);
  } while (d.slice(0, 7) === month);
  return weeks;
}
