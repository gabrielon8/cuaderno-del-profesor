// «🔖 Para no olvidar»: cuándo hiciste algo (revisión del coche, dentista, pasaporte…), con cuántos kilómetros
// y cuándo toca otra vez. Un registro por cosa en settings («dato_…»); al repetirla se guarda lo anterior.
import { live } from './grading';
import { addDays } from './planner';
import { getDoc, transact, uid } from './store';
import type { Doc } from './types';

export type DatoCat = 'coche' | 'salud' | 'casa' | 'papeles' | 'deporte' | 'otros';
export const DATO_CATS: { k: DatoCat; icon: string; label: string }[] = [
  { k: 'coche', icon: '🚗', label: 'Coche' }, { k: 'salud', icon: '🩺', label: 'Salud' }, { k: 'casa', icon: '🏠', label: 'Casa' },
  { k: 'papeles', icon: '🪪', label: 'Papeles' }, { k: 'deporte', icon: '👟', label: 'Deporte' }, { k: 'otros', icon: '📌', label: 'Otros' },
];
export const catInfo = (k: DatoCat) => DATO_CATS.find((c) => c.k === k) ?? DATO_CATS[5];

/** Lo que merece la pena apuntar. `months`/`km`: cada cuánto se propone repetirlo (se puede cambiar). */
export const IDEAS: { cat: DatoCat; title: string; months?: number; km?: number; hint?: string }[] = [
  { cat: 'coche', title: 'Revisión del taller', months: 12, km: 15000, hint: 'Mira en el libro del coche cada cuánto toca' },
  { cat: 'coche', title: 'ITV', hint: 'Pon la fecha que te den en la ITV' },
  { cat: 'coche', title: 'Seguro del coche', months: 12 },
  { cat: 'coche', title: 'Neumáticos', km: 40000 },
  { cat: 'coche', title: 'Batería del coche' },
  { cat: 'salud', title: 'Dentista', months: 12 },
  { cat: 'salud', title: 'Analítica o médico', months: 12 },
  { cat: 'salud', title: 'Revisión de la vista', months: 24 },
  { cat: 'casa', title: 'Revisión de la caldera', hint: 'Pon la fecha que ponga el técnico' },
  { cat: 'casa', title: 'Seguro de la casa', months: 12 },
  { cat: 'casa', title: 'Contrato de alquiler' },
  { cat: 'papeles', title: 'DNI', hint: 'En «toca otra vez», la fecha en que caduca' },
  { cat: 'papeles', title: 'Pasaporte', hint: 'En «toca otra vez», la fecha en que caduca' },
  { cat: 'papeles', title: 'Carnet de conducir', hint: 'En «toca otra vez», la fecha en que caduca' },
  { cat: 'deporte', title: 'Zapatillas de correr', km: 600, hint: 'Kilómetros que les quieres hacer' },
  { cat: 'otros', title: 'Garantía de una compra', months: 36, hint: 'Guarda el tique' },
  { cat: 'otros', title: 'Dejado o prestado', hint: 'Qué y a quién' },
  { cat: 'otros', title: 'Dónde he guardado algo' },
];

export interface Dato {
  id: string; cat: DatoCat; title: string; date: string;
  km?: number; note?: string; next?: string; nextKm?: number;
  log?: { date: string; km?: number; note?: string }[];
}

export const datos = (doc: Doc): Dato[] => (live(doc.settings ?? {}) as unknown as Dato[]).filter((x) => x.id.startsWith('dato_'))
  .sort((a, b) => (a.next ?? '9999').localeCompare(b.next ?? '9999') || b.date.localeCompare(a.date));

export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Apunta algo. Si ya había una cosa con ese nombre, es «la he vuelto a hacer»: lo anterior pasa al historial.
 * Sin fecha de la próxima, se calcula con lo que se propone para ese tipo.
 */
export function saveDato(d: Omit<Dato, 'id' | 'log'> & { id?: string }): string {
  const cur = datos(getDoc()).find((x) => (d.id ? x.id === d.id : norm(x.title) === norm(d.title)));
  const idea = IDEAS.find((i) => norm(i.title) === norm(d.title));
  const again = !!cur && !d.id && cur.date !== d.date;
  const next = d.next ?? (idea?.months ? addMonths(d.date, idea.months) : undefined);
  const nextKm = d.nextKm ?? (idea?.km && d.km !== undefined && d.cat === 'coche' ? d.km + idea.km : undefined);
  const log = again ? [{ date: cur!.date, km: cur!.km, note: cur!.note }, ...(cur!.log ?? [])].slice(0, 20) : cur?.log;
  const id = cur?.id ?? d.id ?? uid('dato_');
  const clean = Object.fromEntries(Object.entries({ ...d, id, next, nextKm, log }).filter(([, v]) => v !== undefined && v !== '' && !Number.isNaN(v)));
  transact('Apuntar para no olvidar', (tx) => tx.put('settings', clean as any));
  return id;
}

export function removeDato(id: string) {
  transact('Borrar apunte', (tx) => tx.remove('settings', id));
}

/** Lo que toca en los próximos `days` días (o está pasado). */
export const datosDue = (doc: Doc, today: string, days = 30): Dato[] => datos(doc).filter((x) => x.next && x.next <= addDays(today, days));

/** «he sacado el coche del taller con 45.000 km», «importante: la llave está en el cajón». */
export function parseDato(text: string, today: string): (Omit<Dato, 'id'>) | null {
  const t = norm(text);
  const kmM = t.match(/(\d{1,3}(?:[.\s]\d{3})+|\d+)\s*(?:km|kms|kilometros)\b/);
  const km = kmM ? Number(kmM[1].replace(/[.\s]/g, '')) : undefined;
  const car: [RegExp, string][] = [
    [/\bitv\b/, 'ITV'], [/neumaticos|ruedas/, 'Neumáticos'], [/bateria (?:del )?coche/, 'Batería del coche'], [/seguro (?:del )?coche/, 'Seguro del coche'],
    [/\btaller\b|revision (?:del )?coche|cambio de aceite|coche.*revision/, 'Revisión del taller'],
  ];
  const done = /\b(sacad[oa]|sacar|pasad[oa]|hech[oa]|cambiad[oa]|llevad[oa]|salido|he ido|acabo|renovad[oa]|pagad[oa])\b/.test(t) || km !== undefined;
  const c = car.find(([re]) => re.test(t));
  if (c && done) return { cat: 'coche', title: c[1], date: today, ...(km ? { km } : {}), note: text.trim() };
  const open = text.match(/^(?:importante|para no olvidar)\s*:?\s+(.+)$/i);
  if (open) {
    const title = open[1].trim();
    return { cat: 'otros', title: title.charAt(0).toUpperCase() + title.slice(1), date: today, ...(km ? { km } : {}) };
  }
  return null;
}
