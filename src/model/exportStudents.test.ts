import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { studentTable } from './export';
import { live } from './grading';
import { __reset, getDoc, transact } from './store';

describe('exportar datos del alumnado', () => {
  beforeEach(() => __reset());
  it('solo salen las partes elegidas', () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'López' }]);
    const ana = live(getDoc().students)[0];
    transact('d', (tx) => tx.patch('students', ana.id, { birthDate: '2018-03-12', health: 'Alergia', nia: '123',
      contacts: [{ name: 'Marta', relation: 'Madre', phone: '600', canPickUp: true, guardian: true }], extra: [{ label: 'Lectura', value: 'Buena' }] }));
    const basic = studentTable(getDoc(), [g], { nacimiento: true });
    expect(basic.head).toEqual(['Apellidos', 'Nombre', 'Fecha de nacimiento']);
    expect(basic.rows[0]).toEqual(['López', 'Ana', '12/03/2018']);
    const full = studentTable(getDoc(), [g], { familia: true, salud: true, extra: true, secretaria: true });
    const row = Object.fromEntries(full.head.map((h, i) => [h, full.rows[0][i]]));
    expect(row['Contactos']).toBe('Madre: Marta · 600 · tutor legal');
    expect(row['Autorizados a recoger']).toBe('Marta (Madre)');
    expect(row['Alergias y salud']).toBe('Alergia');
    expect(row['NIA']).toBe('123');
    expect(row['Lectura']).toBe('Buena');
  });
});
