import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup, createNotebook } from './actions';
import { saveEvent } from './calendar';
import { applyAcciones } from './claudeActions';
import { live } from './grading';
import { __reset, getDoc } from './store';
import { prepText, prepareTutoria } from './tutoriaPrep';

describe('preparar tutoría', () => {
  beforeEach(() => __reset());
  it('reúne lo importante en palabras, sin notas numéricas', () => {
    const g = createGroup('4.º A', '4.º Primaria');
    addStudents(g, [{ firstName: 'Pepe', lastName: 'Martín' }]);
    createNotebook(g, 'Matemáticas');
    const pepe = live(getDoc().students)[0];
    applyAcciones([
      { tipo: 'anotacion', grupo: '4.º A', alumno: 'Pepe', clase: 'positivo', texto: 'Ayuda a los compañeros', fecha: '2027-10-01' },
      { tipo: 'anotacion', grupo: '4.º A', alumno: 'Pepe', clase: 'mejora', texto: 'Divisiones con resto', fecha: '2027-10-02' },
      { tipo: 'tutoria', grupo: '4.º A', alumno: 'Pepe', fecha: '2027-09-20', resumen: 'Leer 15 minutos al día en casa.' },
    ], 'p');
    saveEvent({ title: 'Tutoría Pepe', date: '2027-10-20', kind: 'tutoria', studentId: pepe.id, remind: [] });
    const p = prepareTutoria(getDoc(), pepe.id, '2027-10-15');
    expect(p.good).toContain('Ayuda a los compañeros');
    expect(p.work).toContain('Divisiones con resto');
    expect(p.lastAgreements?.text).toBe('Leer 15 minutos al día en casa.');
    const txt = prepText(p);
    expect(txt).toMatch(/Empezar por lo que va bien/);
    expect(txt).not.toMatch(/\d,\d|\d\.\d/); // ninguna nota con decimales
  });
});
