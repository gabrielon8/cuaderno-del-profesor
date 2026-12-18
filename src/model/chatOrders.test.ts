import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook } from './actions';
import { applyAcciones } from './claudeActions';
import { childrenOf, live } from './grading';
import { __reset, getDoc } from './store';

function setup() {
  const g = createGroup('4.º A', '4.º Primaria');
  addStudents(g, [{ firstName: 'Pepe', lastName: 'Martín' }, { firstName: 'Rosa', lastName: 'Vega' }]);
  const nb = createNotebook(g, 'Matemáticas');
  const t1 = live(getDoc().terms).filter((t) => t.notebookId === nb).sort((a, b) => a.order - b.order)[0];
  const tema = addNode(t1.id, null, 'folder', 'Tema 3');
  const ex = addNode(t1.id, tema, 'category', 'Exámenes');
  return { g, nb, t1, tema, ex };
}

describe('órdenes del chat: notas, observaciones', () => {
  beforeEach(() => __reset());
  it('notas cantadas de un examen: crea la columna en su sitio, aciertos sobre N, NP y fallos/puntos fuertes', () => {
    const { t1, ex } = setup();
    const r = applyAcciones([{
      tipo: 'notas', grupo: '4.º A', asignatura: 'Mates', trimestre: 1, columna: 'Tema 3 > Exámenes > Examen tema 3', sobre: 8,
      notas: [
        { alumno: 'Pepe', nota: '6', fallos: 'divisiones con resto', fuertes: 'cálculo mental' },
        { alumno: 'Rosa', nota: 'NP' },
      ],
    }], 'ex3');
    expect(r.problemas).toEqual([]);
    const col = childrenOf(getDoc(), t1.id, ex)[0];
    expect(col).toMatchObject({ name: 'Examen tema 3', max: 8 });
    const pepe = live(getDoc().students).find((s) => s.firstName === 'Pepe')!;
    const g = getDoc().grades[`${col.id}|${pepe.id}`];
    expect(g.value).toBe(6);
    expect(g.comment).toContain('🎯 divisiones con resto');
    expect(live(getDoc().annotations).map((a) => a.kind).sort()).toEqual(['fuerte', 'mejora']);
    // Repetir la misma orden (otro dispositivo) no duplica nada.
    applyAcciones([{ tipo: 'notas', grupo: '4.º A', asignatura: 'Mates', trimestre: 1, columna: 'Tema 3 > Exámenes > Examen tema 3', sobre: 8,
      notas: [{ alumno: 'Pepe', nota: '6', fallos: 'divisiones con resto', fuertes: 'cálculo mental' }] }], 'ex3');
    expect(childrenOf(getDoc(), t1.id, ex)).toHaveLength(1);
    expect(live(getDoc().annotations)).toHaveLength(2);
    expect(getDoc().grades[`${col.id}|${pepe.id}`].comment).toBe(g.comment);
  });
  it('si la columna ya existe se usa por su nombre; si no existe y no hay ruta, avisa', () => {
    const { t1, ex } = setup();
    addNode(t1.id, ex, 'column', 'Control tablas');
    expect(applyAcciones([{ tipo: 'notas', grupo: '4.º A', asignatura: 'Matemáticas', trimestre: '1', columna: 'control tablas', notas: [{ alumno: 'Rosa', nota: '9,5' }] }], 'a').problemas).toEqual([]);
    const r = applyAcciones([{ tipo: 'notas', grupo: '4.º A', asignatura: 'Matemáticas', trimestre: '1', columna: 'Dictado', notas: [{ alumno: 'Rosa', nota: 7 }] }], 'b');
    expect(r.problemas[0]).toMatch(/No encuentro la columna «Dictado»/);
  });
  it('observación para la junta: se añade a la de ese trimestre y asignatura', () => {
    const { nb } = setup();
    applyAcciones([{ tipo: 'observacion', grupo: '4.º A', alumno: 'Pepe', asignatura: 'Matemáticas', trimestre: 1, texto: 'Mejora en cálculo.' }], 'o1');
    applyAcciones([{ tipo: 'observacion', grupo: '4.º A', alumno: 'Pepe', asignatura: 'Matemáticas', trimestre: 1, texto: 'Repasar divisiones.' }], 'o2');
    const pepe = live(getDoc().students).find((s) => s.firstName === 'Pepe')!;
    expect(getDoc().juntas[`nb|${nb}|T1|${pepe.id}`].text).toBe('Mejora en cálculo. Repasar divisiones.');
  });
});
