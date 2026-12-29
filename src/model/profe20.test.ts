import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createGroup, createNotebook } from './actions';
import raw from './profe20.json';
import { p20Match, p20Of, p20Search, p20Topics, type RawTopic } from './profe20';
import { __reset, getDoc } from './store';

const index = raw as unknown as Record<string, RawTopic[]>;
describe('📚 Profe 2.0', () => {
  beforeEach(() => __reset());
  it('sabe la asignatura y el curso del cuaderno', () => {
    const g = createGroup('4.º'); const nb = createNotebook(g, 'Inglés'); const mus = createNotebook(g, 'Música');
    expect(p20Of(getDoc(), nb)).toEqual({ subject: 'ingles', course: 4 });
    expect(p20Of(getDoc(), mus).subject).toBeUndefined();
  });
  it('propone temas por el título de la clase y busca', () => {
    const m3 = p20Topics(index, 'mates', 3);
    expect(p20Match(m3, 'Tabla 6 · Pagina 67 leer texto')[0].title).toMatch(/tabla/i);
    expect(p20Match(m3, 'Fracción de una cantidad')[0].title).toBe('Fracciones');
    expect(p20Match(m3, 'Página 58 usar libro')).toEqual([]);
    expect(p20Search(m3, 'dinero').length).toBeGreaterThan(0);
    expect(m3[0]).toMatchObject({ url: 'https://aula.profe20.workers.dev/#mnum-3-1', exam: 'https://aula.profe20.workers.dev/#examenes-mates-3-mnum-1' });
  });
});
