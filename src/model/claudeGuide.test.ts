import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { claudeGuide } from './claudeGuide';
import { __reset, getDoc } from './store';

describe('instrucciones para Claude', () => {
  beforeEach(() => __reset());
  it('lleva la fecha, las órdenes y los alumnos solo si se piden', () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Baddy Jeremy', lastName: 'Vega Paucar' }]);
    const t = claudeGuide(getDoc(), { students: true, columns: true }, '2026-12-20');
    expect(t).toMatch(/HOY ES domingo 2026-12-20 \(trimestre 1\)/);
    expect(t).toMatch(/"cuaderno-acciones":1/);
    expect(t).toMatch(/noAcudio/);
    expect(t).toMatch(/Grupo «3\.º A»/);
    expect(t).toMatch(/Baddy Jeremy Vega Paucar/);
    expect(claudeGuide(getDoc(), { students: false, columns: false }, '2027-01-08')).not.toMatch(/Baddy/);
  });
});
