import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { live } from './grading';
import { personalCount, removePersonal } from './separar';
import { getDoc, mergeIn, replaceAll } from './store';
import { emptyDoc } from './types';

const r = (id: string, o: object = {}) => ({ id, _ts: 10, _dev: 'x', ...o });
const full = () => {
  const d = emptyDoc() as any;
  d.workouts.w = r('w', { date: '2027-01-04', sport: 'gym' });
  d.expenses.g = r('g', { amount: 3, text: 'secreto' });
  d.events.mia = r('mia', { title: 'Dentista', date: '2027-01-05', kind: 'otro', personal: true });
  d.events.cole = r('cole', { title: 'Claustro', date: '2027-01-05', kind: 'reunion' });
  d.todos.mio = r('mio', { text: 'Comprar pan', order: 0, personal: true, gtaskId: 'G1' });
  d.todos.clase = r('clase', { text: 'Fotocopias', order: 1 });
  d.settings.rutina_a = r('rutina_a', { name: 'A', ex: [] });
  d.settings.imprimir = r('imprimir', {});
  d.settings['avisos-movil'] = r('avisos-movil', { via: 'app' });
  return d;
};

describe('quitar lo personal del Cuaderno', () => {
  beforeEach(() => replaceAll(full()));

  it('quita lo personal y deja lo del cole', () => {
    expect(removePersonal()).toBe(5);
    const d = getDoc();
    expect(personalCount(d)).toBe(0);
    expect(live(d.events).map((e) => e.id)).toEqual(['cole']);
    expect(live(d.todos).map((t) => t.id)).toEqual(['clase']);
    expect(live(d.settings).map((s) => s.id).sort()).toEqual(['avisos-movil', 'imprimir']);
  });

  it('no deja el contenido en lo borrado, ni resucita al fusionar la copia antigua', () => {
    removePersonal();
    const text = JSON.stringify(getDoc());
    for (const s of ['secreto', 'Dentista', 'Comprar pan']) expect(text).not.toContain(s);
    mergeIn(full());
    expect(personalCount(getDoc())).toBe(0);
  });

  it('las citas no se mandan borrar a Google Calendar', () => {
    removePersonal();
    expect(getDoc().events.mia).toMatchObject({ _del: true, _dev: 'gcal' });
  });
});
