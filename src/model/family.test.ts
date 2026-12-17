import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { applyFamily, familyPrompt, parseBirth, parseFamilyTable } from './family';
import { live } from './grading';
import { __reset, getDoc } from './store';

describe('datos de familia', () => {
  beforeEach(() => __reset());
  const setup = () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Lucía', lastName: 'Alonso Gil' }, { firstName: 'Leo', lastName: 'Ruiz Pérez' }]);
    return live(getDoc().students);
  };

  it('lee la tabla de Claude (Markdown), con varias personas por alumno', () => {
    const st = setup();
    const text = `| Alumno | Contacto | Parentesco | Teléfono | Teléfono 2 | Correo | Puede recoger | Alergias y salud | Situación familiar | Fecha de nacimiento | Observaciones |
|---|---|---|---|---|---|---|---|---|---|---|
| Lucia Alonso | Marta Gil | Madre | 600 111 222 | | marta@ejemplo.es | sí | Alergia a frutos secos | Vive con su madre | 12/03/2018 | |
| Lucía Alonso | Juan Alonso | Padre | 600 333 444 | | ? | | | | | |
|  | Carmen | Abuela | | | | sí | | | | |
| Leo Ruiz | Ana Pérez | Madre | 611 555 666 | 911 222 333 | | sí | | | | Llega en ruta |
| Pablo Nadie | X | Padre | 1 | | | | | | | |`;
    const { rows, error } = parseFamilyTable(text, st);
    expect(error).toBeUndefined();
    expect(rows.map((r) => [r.name, !!r.studentId, r.contacts.length])).toEqual([['Lucia Alonso', true, 3], ['Leo Ruiz', true, 1], ['Pablo Nadie', false, 1]]);
    const lucia = rows[0];
    expect(lucia.contacts[0]).toEqual({ name: 'Marta Gil', relation: 'Madre', phone: '600 111 222', email: 'marta@ejemplo.es', canPickUp: true });
    expect(lucia.contacts[1].email).toBeUndefined();
    expect(lucia.contacts[2]).toEqual({ name: 'Carmen', relation: 'Abuela', canPickUp: true });
    expect(lucia).toMatchObject({ health: 'Alergia a frutos secos', family: 'Vive con su madre', birthDate: '2018-03-12' });
    expect(rows[1].contacts[0].phone2).toBe('911 222 333');
  });

  it('lee lo copiado de Excel (tabuladores) y lo guarda sin duplicar contactos', () => {
    const st = setup();
    const text = 'Nombre del alumno\tFamiliar\tRelación\tMóvil\tAutorizado a recoger\tAlergias\nLeo Ruiz Pérez\tAna Pérez\tMadre\t611555666\tx\tCeliaquía';
    const { rows } = parseFamilyTable(text, st);
    expect(applyFamily(rows, getDoc().students)).toBe(1);
    const leo = () => live(getDoc().students).find((s) => s.firstName === 'Leo')!;
    expect(leo()).toMatchObject({ health: 'Celiaquía', contacts: [{ name: 'Ana Pérez', relation: 'Madre', phone: '611555666', canPickUp: true }] });
    // Otra vez con el teléfono cambiado: se actualiza, no se duplica.
    applyFamily(parseFamilyTable(text.replace('611555666', '622000000'), st).rows, getDoc().students);
    expect(leo().contacts).toHaveLength(1);
    expect(leo().contacts![0].phone).toBe('622000000');
  });

  it('avisa si falta la cabecera y entiende fechas', () => {
    expect(parseFamilyTable('Leo\t600', setup()).error).toMatch(/Alumno/);
    expect(parseBirth('5-9-19')).toBe('2019-09-05');
    expect(parseBirth('2018-3-1')).toBe('2018-03-01');
    expect(familyPrompt('3.º A', [])).toContain('| Alumno | Contacto |');
  });
});
