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

describe('orden grupo y borrar grupo', () => {
  it('borra el grupo con todo lo suyo (castigos, tareas, listas…) y distingue grupos con el mismo nombre', async () => {
    const { __reset, getDoc } = await import('./store');
    const { createGroup, addStudents } = await import('./actions');
    const { live } = await import('./grading');
    const { addSanction } = await import('./sanctions');
    const { applyAcciones } = await import('./claudeActions');
    __reset();
    const a = createGroup('3.º A'); const b = createGroup('3.º A');
    addStudents(b, [{ firstName: 'Pepe', lastName: 'Gil' }]);
    const pepe = live(getDoc().students)[0];
    addSanction({ studentIds: [pepe.id], dates: ['2027-01-11'], what: 'Sin recreo', phone: true });
    applyAcciones([{ tipo: 'grupo', grupo: '3.º A', borrar: true }], 'g1');
    expect(live(getDoc().groups)).toHaveLength(2); // ambiguo: no borra
    applyAcciones([{ tipo: 'grupo', grupo: '3.º A', id: b, borrar: true }], 'g2');
    expect(live(getDoc().groups).map((g) => g.id)).toEqual([a]);
    expect(live(getDoc().sanctions)).toHaveLength(0);
    expect(live(getDoc().todos)).toHaveLength(0);
    expect(live(getDoc().events)).toHaveLength(0);
    expect(live(getDoc().annotations)).toHaveLength(0);
    applyAcciones([{ tipo: 'grupo', grupo: '3.º A', nombre: '3.º B' }, { tipo: 'grupo', grupo: '4.º A', crear: true, curso: '4.º Primaria' }], 'g3');
    expect(live(getDoc().groups).map((g) => g.name).sort()).toEqual(['3.º B', '4.º A']);
  });
});

describe('órdenes cuaderno y horario', () => {
  it('crea asignaturas en el grupo y el horario semanal (sustituye el anterior)', async () => {
    const { __reset, getDoc } = await import('./store');
    const { live } = await import('./grading');
    const { applyAcciones } = await import('./claudeActions');
    const { notebookAt, periodsOf } = await import('./planner');
    __reset();
    applyAcciones([
      { tipo: 'grupo', grupo: '3.º', crear: true },
      { tipo: 'cuaderno', grupo: '3.º', asignatura: 'Matemáticas', color: '#d4a5a5' },
      { tipo: 'cuaderno', grupo: '3.º', asignatura: 'Lengua' },
      { tipo: 'horario', franjas: [{ inicio: '9:00', fin: '10:00' }, { inicio: '12:00', fin: '12:30', nombre: 'Recreo' }, { inicio: '10:00', fin: '11:00' }],
        clases: [{ dia: 'lunes', inicio: '9:00', grupo: '3.º', asignatura: 'Matemáticas' }, { dia: 'Miércoles', inicio: '10:00', grupo: '3.º', asignatura: 'Lengua' }, { dia: 5, inicio: '10:00', texto: 'Guardia' }] },
    ], 'h1');
    const nbs = live(getDoc().notebooks);
    expect(nbs.map((n) => n.subject)).toEqual(['Matemáticas', 'Lengua']);
    expect(nbs[0].color).toBe('#d4a5a5');
    const ps = periodsOf(getDoc());
    expect(ps.map((p) => p.start)).toEqual(['09:00', '10:00', '12:00']);
    expect(notebookAt(getDoc(), '2027-01-11', ps[0].id)).toBe(nbs[0].id); // lunes
    expect(notebookAt(getDoc(), '2027-01-13', ps[1].id)).toBe(nbs[1].id); // miércoles
    // aplicar la misma orden otra vez no duplica nada
    applyAcciones([{ tipo: 'cuaderno', grupo: '3.º', asignatura: 'Matemáticas' }], 'h2');
    expect(live(getDoc().notebooks)).toHaveLength(2);
  });
});

describe('orden estructura', () => {
  it('crea carpetas, columnas con peso 0 y pone notas, sin duplicar', async () => {
    const { createGroup, createNotebook, addStudents } = await import('./actions');
    const { applyAcciones } = await import('./claudeActions');
    const { getDoc } = await import('./store');
    const { live } = await import('./grading');
    const g = createGroup('5.º');
    createNotebook(g, 'Lengua');
    addStudents(g, [{ firstName: 'Ana', lastName: 'Pérez' }]);
    const orden = [{ tipo: 'estructura', grupo: '5.º', asignatura: 'Lengua', trimestre: 1, nodos: [
      { nombre: 'Nota final', tipo: 'columna', peso: 100, notas: [{ alumno: 'Ana Pérez', nota: '7,25' }] },
      { nombre: 'Detalle', tipo: 'carpeta', peso: 0, hijos: [
        { nombre: 'Tema 1', tipo: 'carpeta', hijos: [{ nombre: 'Deberes', tipo: 'columna', valores: 'texto', notas: [{ alumno: 'Ana', nota: 'Sí hechos' }] }] },
      ] },
    ] }] as any;
    applyAcciones(orden, 'e1');
    applyAcciones(orden, 'e1');
    const nodes = live(getDoc().nodes);
    expect(nodes.filter((n) => n.name === 'Nota final')).toHaveLength(1);
    expect(nodes.find((n) => n.name === 'Detalle')!.weight).toBe(0);
    const vals = live(getDoc().grades).map((x) => x.value).sort();
    expect(vals).toEqual([7.25, 'Sí hechos']);
  });
});

describe('orden limpiar', () => {
  it('borra tareas y anotaciones por id', async () => {
    const { applyAcciones } = await import('./claudeActions');
    const { getDoc, transact } = await import('./store');
    transact('t', (tx) => {
      tx.put('todos', { id: 'td_x', text: 'Tarea de ejemplo', created: '2026-12-18' } as any);
      tx.put('annotations', { id: 'a_x', studentId: 'nadie', date: '2026-12-18', kind: 'nota', text: 'x' } as any);
    });
    applyAcciones([{ tipo: 'limpiar', tareas: ['td_x', 'td_no'], anotaciones: ['a_x'] } as any], 'l1');
    expect(getDoc().todos['td_x']._del).toBeTruthy();
    expect(getDoc().annotations['a_x']._del).toBeTruthy();
  });
});

describe('borrar cuaderno', () => {
  it('quita la asignatura y sus horas del horario', async () => {
    const { applyAcciones } = await import('./claudeActions');
    const { getDoc } = await import('./store');
    const { live } = await import('./grading');
    applyAcciones([{ tipo: 'grupo', grupo: '6.º', crear: true }, { tipo: 'cuaderno', grupo: '6.º', asignatura: 'MAE' },
      { tipo: 'horario', franjas: [{ inicio: '9:00', fin: '10:00' }], clases: [{ dia: 'lunes', inicio: '9:00', grupo: '6.º', asignatura: 'MAE' }] }] as any, 'm1');
    expect(live(getDoc().slots).length).toBe(1);
    applyAcciones([{ tipo: 'cuaderno', grupo: '6.º', asignatura: 'MAE', borrar: true }] as any, 'm2');
    expect(live(getDoc().notebooks).filter((n) => n.subject === 'MAE')).toHaveLength(0);
    expect(live(getDoc().slots)).toHaveLength(0);
  });
});

describe('órdenes del chat: informe por alumno', () => {
  beforeEach(() => __reset());
  it('guarda plantillas, textos y medidas sin duplicar; rellenar usa las plantillas', () => {
    const { g } = setup();
    const acc = [{ tipo: 'informe' as const, grupo: '4.º A', alumno: 'Pepe', trimestre: 2, plantillas: ['suspende', 'Faltas'], junta: 'Le cuestan las divisiones.', medidas: [{ texto: 'Refuerzo de divisiones', responsable: 'Tutor' }] }];
    expect(applyAcciones(acc, 'i1').problemas).toEqual([]);
    applyAcciones(acc, 'i2');
    const pepe = live(getDoc().students).find((s) => s.firstName === 'Pepe')!;
    const n = getDoc().juntas[`group|${g}|T2|${pepe.id}`];
    expect(n.profiles).toEqual(['suspende', 'absentismo']);
    expect(n.report).toBe('Le cuestan las divisiones.');
    expect(n.measures).toHaveLength(1);
    applyAcciones([{ tipo: 'informe', grupo: '4.º A', alumno: 'Rosa', trimestre: 2, rellenar: true }], 'i3');
    const rosa = live(getDoc().students).find((s) => s.firstName === 'Rosa')!;
    expect(getDoc().juntas[`group|${g}|T2|${rosa.id}`]).toBeTruthy();
  });
});
