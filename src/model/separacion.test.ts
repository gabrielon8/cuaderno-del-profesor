import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAcciones } from './claudeActions';
import { bringFrom, onlyPersonal } from './importar';
import { live } from './grading';
import { __reset, getDoc } from './store';
import { emptyDoc } from './types';
import { isSchool } from '../sync/gcal';

const r = (id: string, x: object = {}) => ({ id, _ts: 10, _dev: 'a', ...x });
function cuaderno() {
  const d = emptyDoc() as any;
  d.groups.g = r('g', { name: 'Grupo inventado' });
  d.students.s = r('s', { firstName: 'Inventado', groupId: 'g' });
  d.events.mia = r('mia', { title: 'Dentista', date: '2027-01-20', kind: 'otro', personal: true });
  d.events.cole = r('cole', { title: 'Claustro', date: '2027-01-20', kind: 'reunion' });
  d.events.ev_t_x = r('ev_t_x', { title: 'aviso', date: '2027-01-20', kind: 'otro', personal: true });
  d.todos.mio = r('mio', { text: 'Pilas', order: 0, personal: true, gtaskId: 'G1' });
  d.todos.cole = r('cole', { text: 'Fotocopias', order: 1 });
  d.workouts.w = r('w', { date: '2027-01-04', sport: 'gym' });
  d.settings.rutina_a = r('rutina_a', { name: 'A', ex: [] });
  d.settings.perfil = r('perfil', { profile: {} });
  d.settings.claude = r('claude', { applied: {} });
  return d;
}

describe('traer lo personal del Cuaderno', () => {
  beforeEach(() => __reset());

  it('deja fuera todo lo del cole', () => {
    const p = onlyPersonal(cuaderno());
    expect(Object.keys(p.groups)).toEqual([]);
    expect(Object.keys(p.students)).toEqual([]);
    expect(Object.keys(p.events)).toEqual(['mia']);
    expect(Object.keys(p.todos)).toEqual(['mio']);
    expect(Object.keys(p.settings)).toEqual(['rutina_a']);
    expect((p.todos.mio as any).gtaskId).toBeUndefined();
  });

  it('cuenta lo que entra y repetirlo no duplica', () => {
    expect(bringFrom(cuaderno()).total).toBe(4);
    expect(bringFrom(cuaderno()).total).toBe(0);
    expect(live(getDoc().events)).toHaveLength(1);
  });

  it('un borrado en el Cuaderno llega; lo cambiado aquí después manda', () => {
    bringFrom(cuaderno());
    const d = cuaderno();
    d.workouts.w = { ...d.workouts.w, _ts: 20, _del: true };
    bringFrom(d);
    expect(live(getDoc().workouts)).toHaveLength(0);
  });

  it('rechaza un archivo que no es un cuaderno', () => {
    expect(() => bringFrom({ a: 1 })).toThrow();
    expect(() => bringFrom({ schema: 'otro' })).toThrow();
  });
});

describe('órdenes y calendario', () => {
  beforeEach(() => __reset());

  it('apunta lo personal y devuelve lo del cole', () => {
    const out = applyAcciones([
      { tipo: 'tarea', texto: 'Comprar pilas' },
      { tipo: 'evento', titulo: 'Dentista', fecha: '2027-01-20', inicio: '17:00' },
      { tipo: 'asistencia' } as any,
    ], 'k');
    expect(out.hecho).toHaveLength(2);
    expect(out.problemas[0]).toMatch(/Cuaderno/);
    expect(live(getDoc().todos)[0].personal).toBe(true);
    expect(live(getDoc().events).find((e) => e.title === 'Dentista')!.personal).toBe(true);
  });

  it('no baja de Google lo del cole', () => {
    const g = (p?: Record<string, string>) => ({ id: 'x', ...(p ? { extendedProperties: { private: p } } : {}) }) as any;
    expect(isSchool(g({ cuadernoId: 'a' }))).toBe(true);
    expect(isSchool(g({ cuadernoId: 'a', personal: '1' }))).toBe(false);
    expect(isSchool(g())).toBe(false);
  });
});
