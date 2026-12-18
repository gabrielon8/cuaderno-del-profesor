import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { applyAcciones } from './claudeActions';
import { live } from './grading';
import { addFolder, allHits, newNote, noteFolders, parseTags, saveNote, searchHits, setExtra, STUDENTS_FOLDER, tagCounts } from './notes';
import { __reset, getDoc, transact } from './store';

describe('anotaciones', () => {
  beforeEach(() => __reset());
  const setup = () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Lucía', lastName: 'Inventada Uno' }, { firstName: 'Mateo', lastName: 'Ficticio Dos' }]);
    const [lu, ma] = live(getDoc().students).sort((a, b) => a.order - b.order);
    return { g, lu, ma };
  };
  it('etiquetas sin repetir y en minúsculas', () => {
    expect(parseTags('Lectura, #Excursión ; lectura,,')).toEqual(['lectura', 'excursión']);
  });
  it('carpetas: las de serie, las creadas y las usadas', () => {
    addFolder('Comisión de convivencia');
    saveNote(newNote({ folder: 'Huerto', date: '2027-10-01', text: 'Regar' }));
    const f = noteFolders(getDoc());
    expect(f).toContain('Claustro');
    expect(f).toContain('Comisión de convivencia');
    expect(f).toContain('Huerto');
  });
  it('busca sin tildes en texto, etiquetas y nombres de alumnos, también en las fichas', () => {
    const { g, lu, ma } = setup();
    saveNote(newNote({ folder: 'Reuniones de ciclo', date: '2027-10-14', title: 'Ciclo', text: 'Plan de lectura del trimestre', tags: ['lectura'], groupId: g, studentIds: [lu.id] }));
    saveNote(newNote({ folder: 'Claustro', date: '2027-09-01', text: 'Calendario de evaluaciones', pinned: true }));
    transact('t', (tx) => tx.patch('students', ma.id, { history: [{ text: 'Le cuesta la lectura en voz alta', author: 'Tutora de 2.º' }] }));
    const d = getDoc();
    const hits = allHits(d);
    expect(searchHits(d, hits, 'LECTURA').length).toBe(2);
    expect(searchHits(d, hits, 'lucia plan').map((h) => h.title)).toEqual(['Ciclo']);
    expect(searchHits(d, hits, '', STUDENTS_FOLDER).length).toBe(1);
    expect(searchHits(d, hits, '')[0].pinned).toBe(true);
    expect(tagCounts(hits)[0]).toEqual(['lectura', 1]);
  });
  it('datos de la ficha: añade, cambia y quita', () => {
    const { lu } = setup();
    setExtra(lu.id, 'Nivel de lectura', 'Bueno');
    setExtra(lu.id, 'nivel de lectura', 'Muy bueno');
    setExtra(lu.id, 'Comedor', 'Sí');
    expect(getDoc().students[lu.id].extra).toEqual([{ label: 'nivel de lectura', value: 'Muy bueno' }, { label: 'Comedor', value: 'Sí' }]);
    setExtra(lu.id, 'Comedor', '');
    expect(getDoc().students[lu.id].extra).toHaveLength(1);
  });
  it('órdenes de Claude: apunte en carpeta y otros datos del alumno', () => {
    setup();
    const r = applyAcciones([
      { tipo: 'apunte', carpeta: 'Reuniones de ciclo', titulo: 'Ciclo 14/10', texto: 'Acordamos el plan lector', etiquetas: ['#Lectura'], fecha: '2027-10-14', grupo: '3A', alumnos: ['Lucía', 'Nadie'] },
      { tipo: 'alumno', grupo: '3A', nombre: 'Mateo', apellidos: 'Ficticio Dos', otrosDatos: { 'Nivel de lectura': 'En proceso', Comedor: 'Sí' } },
    ], 'k1');
    expect(r.problemas).toHaveLength(1);
    const n = live(getDoc().notes)[0];
    expect(n).toMatchObject({ folder: 'Reuniones de ciclo', tags: ['lectura'], date: '2027-10-14' });
    expect(n.studentIds).toHaveLength(1);
    const ma = live(getDoc().students).find((s) => s.firstName === 'Mateo')!;
    expect(ma.extra).toEqual([{ label: 'Nivel de lectura', value: 'En proceso' }, { label: 'Comedor', value: 'Sí' }]);
    applyAcciones([{ tipo: 'apunte', carpeta: 'X', texto: 'y' }], 'k1'); // mismo archivo: no se repite
    expect(live(getDoc().notes)).toHaveLength(1);
  });
});
