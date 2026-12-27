import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addSessionPhotos, photoIdOf, photoLink } from './photos';
import { saveSession, sessionAt } from './planner';
import { __reset, getDoc } from './store';

describe('fotos de una clase', () => {
  beforeEach(() => __reset());
  it('se añaden sin perder lo que la clase ya tenía', () => {
    saveSession('2027-01-14', 'p1', { title: 'Tabla del 6', links: [{ url: 'https://ejemplo.es' }] });
    addSessionPhotos('2027-01-14', 'p1', [photoLink('f_1')]);
    addSessionPhotos('2027-01-14', 'p1', [photoLink('f_2.pdf', 'Ficha')]);
    const s = sessionAt(getDoc(), '2027-01-14', 'p1')!;
    expect(s.title).toBe('Tabla del 6');
    expect(s.links!.map(photoIdOf)).toEqual([null, 'f_1', 'f_2.pdf']);
  });
});
