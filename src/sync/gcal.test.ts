import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { gcalIdFor, removeEvent, saveEvent, type GEvent } from '../model/calendar';
import { live } from '../model/grading';
import { __reset, getDoc, mergeIn } from '../model/store';
import { emptyDoc } from '../model/types';
import { CalendarError, syncCalendarOnce, type CalendarApi, type CalMeta } from './gcal';

/** Google Calendar falso en memoria. */
function fakeCalendar() {
  const events = new Map<string, GEvent>();
  let clock = Date.parse('2026-12-16T10:00:00Z');
  const calls: string[] = [];
  const stamp = () => new Date(clock += 1000).toISOString();
  const api: CalendarApi = {
    async calendars() { return [{ id: 'primary', summary: 'Yo', primary: true }]; },
    async list(_c, p) {
      calls.push('list');
      return [...events.values()].filter((e) => !p.updatedMin || e.updated! >= p.updatedMin).map((e) => structuredClone(e));
    },
    async update(_c, id, body) {
      calls.push('update ' + id);
      if (!events.has(id)) throw new CalendarError('Not Found', 404);
      const e = { ...structuredClone(body as GEvent), id, updated: stamp() };
      events.set(id, e); return e;
    },
    async insert(_c, body) {
      const b = body as GEvent;
      calls.push('insert ' + b.id);
      if (events.has(b.id)) throw new CalendarError('Conflict', 409);
      const e = { ...structuredClone(b), updated: stamp() };
      events.set(b.id, e); return e;
    },
    async remove(_c, id) {
      calls.push('remove ' + id);
      const e = events.get(id);
      if (!e || e.status === 'cancelled') throw new CalendarError('Gone', 410);
      events.set(id, { id, status: 'cancelled', updated: stamp() });
    },
  };
  /** Lo que haría el profesor en la web de Google Calendar. */
  const byHand = (e: GEvent) => events.set(e.id, { ...e, updated: stamp() });
  return { api, events, calls, byHand, now: () => clock };
}

describe('sincronización con Google Calendar', () => {
  beforeEach(() => __reset());

  it('sube lo nuevo, baja lo de Google, propaga cambios y borrados, sin repetir', async () => {
    const g = fakeCalendar();
    let meta: CalMeta = { calendarId: 'primary', synced: {} };
    const run = async () => { const r = await syncCalendarOnce(g.api, meta, g.now()); meta = r.meta; return r; };

    // 1. Evento creado en la app → sale en Google con su color y sus avisos.
    const id = saveEvent({ title: 'Tutoría', date: '2026-12-17', start: '16:00', endTime: '17:00', kind: 'tutoria', remind: [1440] });
    let r = await run();
    expect(r.pushed).toBe(1);
    const gid = gcalIdFor({ id });
    expect(g.events.get(gid)).toMatchObject({ summary: 'Tutoría', colorId: '3', reminders: { overrides: [{ method: 'popup', minutes: 1440 }] } });

    // 2. Una segunda pasada no hace nada (lo que vuelve de Google es lo mismo).
    g.calls.length = 0;
    r = await run();
    expect([r.pushed, r.pulled]).toEqual([0, 0]);
    expect(g.calls).toEqual(['list']);

    // 3. Evento creado en Google Calendar → llega a la app.
    g.byHand({ id: 'xyz', summary: 'Examen de Lengua', start: { date: '2026-12-21' }, end: { date: '2026-12-22' } });
    r = await run();
    expect(r.pulled).toBe(1);
    expect(getDoc().events['gc_xyz']).toMatchObject({ title: 'Examen de Lengua', kind: 'examen', date: '2026-12-21', _dev: 'gcal' });
    expect(r.pushed).toBe(0); // no se vuelve a subir

    // 4. Cambiado en Google → se actualiza en la app.
    g.byHand({ ...g.events.get(gid)!, summary: 'Tutoría (cambiada)' });
    await run();
    expect(getDoc().events[id].title).toBe('Tutoría (cambiada)');

    // 5. Cambiado en la app → se actualiza en Google.
    saveEvent({ ...getDoc().events['gc_xyz'], title: 'Examen tema 3' });
    r = await run();
    expect(r.pushed).toBe(1);
    expect(g.events.get('xyz')!.summary).toBe('Examen tema 3');

    // 6. Borrado en la app → se borra en Google; borrado en Google → se borra en la app.
    removeEvent('gc_xyz');
    r = await run();
    expect(r.removed).toBe(1);
    expect(g.events.get('xyz')!.status).toBe('cancelled');
    g.byHand({ id: gid, status: 'cancelled' });
    await run();
    expect(live(getDoc().events)).toEqual([]);
  });

  it('dos dispositivos: el mismo evento no se duplica en Google', async () => {
    const g = fakeCalendar();
    const id = saveEvent({ title: 'Claustro', date: '2026-12-18', start: '14:00', kind: 'reunion', remind: [] });
    await syncCalendarOnce(g.api, { calendarId: 'primary', synced: {} }, g.now()); // dispositivo A
    // Dispositivo B: recibe el evento por Drive y no tiene nada apuntado.
    await syncCalendarOnce(g.api, { calendarId: 'primary', synced: {} }, g.now());
    expect([...g.events.values()].filter((e) => e.status !== 'cancelled').length).toBe(1);
    expect(g.events.has(gcalIdFor({ id }))).toBe(true);
  });

  it('lo que llega de Claude por Drive se sube a Google', async () => {
    const g = fakeCalendar();
    const d = emptyDoc();
    d.events.ev_claude = { id: 'ev_claude', title: 'Reunión con orientación', date: '2026-12-22', start: '12:00', kind: 'reunion', remind: [60], _ts: Date.now(), _dev: 'claude' };
    mergeIn(d);
    const r = await syncCalendarOnce(g.api, { calendarId: 'primary', synced: {} }, g.now());
    expect(r.pushed).toBe(1);
    expect(g.events.get(gcalIdFor({ id: 'ev_claude' }))!.summary).toBe('Reunión con orientación');
  });
});

describe('avisos desde la app del móvil', () => {
  beforeEach(() => __reset());
  it('al elegirlos, Google Calendar se queda sin aviso; el cuaderno lo conserva y la app lo programa; al volver, vuelve', async () => {
    const { setAlertsVia, localAlerts } = await import('../model/phoneAlerts');
    const g = fakeCalendar();
    let meta: CalMeta = { calendarId: 'primary', synced: {} };
    const run = async () => { const r = await syncCalendarOnce(g.api, meta, g.now()); meta = r.meta; return r; };
    const id = saveEvent({ title: 'Tutoría', date: '2026-12-17', start: '16:00', endTime: '17:00', kind: 'tutoria', remind: [1440] });
    g.byHand({ id: 'claustro', summary: 'Claustro', start: { dateTime: '2026-12-18T14:00:00+01:00' }, end: { dateTime: '2026-12-18T15:00:00+01:00' }, reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] } });
    await run();
    const gid = gcalIdFor({ id });
    expect(g.events.get(gid)!.reminders!.overrides).toHaveLength(1);

    setAlertsVia('app');
    await run();
    expect(g.events.get(gid)!.reminders!.overrides).toEqual([]);
    expect(g.events.get('claustro')!.reminders!.overrides).toEqual([]);
    expect(getDoc().events[id].remind).toEqual([1440]);
    expect(getDoc().events['gc_claustro'].remind).toEqual([30]);
    await run(); // y no se estropea en la siguiente pasada
    expect(getDoc().events[id].remind).toEqual([1440]);
    const plan = localAlerts(getDoc(), Date.parse('2026-12-16T08:00:00Z'));
    expect(plan.map((a) => a.title)).toEqual(['Tutoría', 'Claustro']);

    setAlertsVia('calendar');
    await run();
    expect(g.events.get(gid)!.reminders!.overrides).toEqual([{ method: 'popup', minutes: 1440 }]);
  });
});

describe('las tareas no son eventos', () => {
  beforeEach(() => __reset());
  it('no se suben a Google, los que ya estaban se quitan, y el cuaderno conserva el aviso', async () => {
    const { eventsOn } = await import('../model/calendar');
    const { localAlerts } = await import('../model/phoneAlerts');
    const g = fakeCalendar();
    const id = 'ev_t_td1';
    saveEvent({ id, title: '✅ Llamar', date: '2026-12-17', start: '09:00', kind: 'otro', remind: [0] });
    saveEvent({ title: 'Claustro', date: '2026-12-17', start: '14:00', kind: 'reunion', remind: [30] });
    // Como estaba antes: la tarea subida como evento.
    g.byHand({ id: gcalIdFor({ id }), summary: '✅ Llamar', start: { date: '2026-12-17' }, extendedProperties: { private: { cuadernoId: id } } });
    let meta: CalMeta = { calendarId: 'primary', synced: {} };
    const run = async () => { const r = await syncCalendarOnce(g.api, meta, g.now()); meta = r.meta; };
    await run();
    await run();
    const live = [...g.events.values()].filter((e) => e.status !== 'cancelled').map((e) => e.summary);
    expect(live).toEqual(['Claustro']);
    expect(getDoc().events[id]._del).toBeFalsy();
    expect(eventsOn(getDoc(), '2026-12-17').map((e) => e.title)).toEqual(['Claustro']);
    expect(localAlerts(getDoc(), Date.parse('2026-12-16T08:00:00Z'), 8, 60, true).map((a) => a.title)).toEqual(['✅ Llamar']);
  });
});
