import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  defaultRemind, dueReminders, eventsBetween, eventsOn, fromGoogle, gcalIdFor, guessKind, localIdFor, removeEvent,
  saveEvent, toGoogle, type GEvent,
} from './calendar';
import { live } from './grading';
import { __reset, getDoc } from './store';
import type { CalEvent } from './types';

const ev = (p: Partial<CalEvent>): CalEvent => ({ id: 'ev_1', title: 'Tutoría', date: '2026-12-17', kind: 'tutoria', _ts: 1, _dev: 'd', ...p });

describe('calendario', () => {
  beforeEach(() => __reset());

  it('guarda, lista por día (también los de varios días) y borra', () => {
    const a = saveEvent({ title: ' Claustro ', date: '2026-12-17', start: '14:00', endTime: '15:00', kind: 'reunion', remind: [10, 30, 10], place: '' });
    saveEvent({ title: 'Excursión', date: '2026-12-16', end: '2026-12-18', kind: 'salida', remind: [] });
    saveEvent({ title: 'Examen', date: '2026-12-20', kind: 'examen' });
    const c = getDoc().events[a];
    expect(c.title).toBe('Claustro');
    expect(c.remind).toEqual([30, 10]); // sin repetir, de mayor a menor
    expect('place' in c).toBe(false);
    expect(eventsOn(getDoc(), '2026-12-17').map((e) => e.title)).toEqual(['Excursión', 'Claustro']); // primero el de todo el día
    expect(eventsOn(getDoc(), '2026-12-19')).toEqual([]);
    expect(eventsBetween(getDoc(), '2026-12-18', '2026-12-31').map((e) => e.title)).toEqual(['Excursión', 'Examen']);
    removeEvent(a);
    expect(live(getDoc().events).length).toBe(2);
  });

  it('adivina el tipo por el título', () => {
    expect(guessKind('Tutoría familia de 3.º')).toBe('tutoria');
    expect(guessKind('Examen tema 4')).toBe('examen');
    expect(guessKind('Reunión de ciclo')).toBe('reunion');
    expect(guessKind('Excursión al museo')).toBe('salida');
    expect(guessKind('Curso de formación')).toBe('formacion');
    expect(guessKind('Dentista')).toBe('otro');
  });

  it('avisos: a su hora, una sola vez, y no de eventos pasados', () => {
    const e = ev({ start: '16:00', remind: [1440, 30] });
    __reset({ ...getDoc(), events: { [e.id]: e } });
    const at = (s: string) => new Date(s).getTime(); // hora local
    expect(dueReminders(getDoc(), at('2026-12-16T15:59'), new Set())).toEqual([]);
    const due = dueReminders(getDoc(), at('2026-12-16T16:01'), new Set());
    expect(due.map((d) => d.at)).toEqual([at('2026-12-16T16:00')]);
    expect(dueReminders(getDoc(), at('2026-12-16T16:02'), new Set([due[0].key]))).toEqual([]);
    expect(dueReminders(getDoc(), at('2026-12-17T15:31'), new Set([due[0].key])).length).toBe(1);
    expect(dueReminders(getDoc(), at('2026-12-18T10:00'), new Set())).toEqual([]); // ya pasó
    expect(defaultRemind('tutoria', false)).toEqual([1440, 30]);
  });

  it('a Google y de vuelta: con hora', () => {
    const e = ev({ start: '16:30', endTime: '17:15', place: 'Aula', notes: 'Llevar informe', remind: [1440, 30], groupId: 'g1', studentId: 's1' });
    const g = toGoogle(e, 'Europe/Madrid');
    expect(g.id).toMatch(/^[a-v0-9]{5,}$/);
    expect(g.start).toEqual({ dateTime: '2026-12-17T16:30:00', timeZone: 'Europe/Madrid' });
    expect(g.colorId).toBe('3');
    expect(g.reminders?.overrides).toEqual([{ method: 'popup', minutes: 1440 }, { method: 'popup', minutes: 30 }]);
    // Google lo devuelve con desfase horario.
    const back = fromGoogle({ ...g, start: { dateTime: '2026-12-17T16:30:00+01:00' }, end: { dateTime: '2026-12-17T17:15:00+01:00' }, updated: '' }, undefined, 'Europe/Madrid');
    const { _ts, _dev, ...orig } = e;
    expect(back).toEqual(orig);
  });

  it('a Google y de vuelta: todo el día y varios días', () => {
    const e = ev({ kind: 'salida', end: '2026-12-19', remind: [900] });
    const g = toGoogle(e);
    expect(g.start).toEqual({ date: '2026-12-17' });
    expect(g.end).toEqual({ date: '2026-12-20' }); // Google: fin exclusivo
    const { _ts, _dev, ...orig } = e;
    expect(fromGoogle({ ...g, updated: '' })).toEqual(orig);
  });

  it('evento creado en Google Calendar: tipo por color o título, id propio', () => {
    const g: GEvent = {
      id: 'abc123', summary: 'Reunión de ciclo', start: { dateTime: '2026-12-18T13:00:00Z' }, end: { dateTime: '2026-12-18T14:00:00Z' },
      reminders: { useDefault: true },
    };
    const e = fromGoogle(g, undefined, 'Europe/Madrid')!;
    expect(localIdFor(g)).toBe('gc_abc123');
    expect(e).toMatchObject({ id: 'gc_abc123', gcalId: 'abc123', kind: 'reunion', date: '2026-12-18', start: '14:00', endTime: '15:00', remind: [] });
    expect(gcalIdFor(e)).toBe('abc123');
    expect(fromGoogle({ ...g, colorId: '11', summary: 'Cosas' })!.kind).toBe('examen');
    expect(fromGoogle({ ...g, status: 'cancelled' })).toBeNull();
  });
});
