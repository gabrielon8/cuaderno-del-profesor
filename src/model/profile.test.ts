import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { termRanges } from './planner';
import { firmaLine, profileOf, saveProfile } from './profile';
import { getDoc, __reset } from './store';
import { studentDocText } from './studentDocs';
import { live } from './grading';

describe('mis datos y curso', () => {
  beforeEach(() => __reset());
  it('sin datos, trimestres de serie y firma sin nombre', () => {
    expect(termRanges('2026-10-10')[1].from).toBe('2027-01-07');
    expect(firmaLine(getDoc())).toBe('Firma del tutor/a:');
  });
  it('usa los trimestres propios solo en su curso', () => {
    saveProfile({ terms: [{ from: '2026-09-08', to: '2026-12-19' }, { from: '2027-01-08', to: '2027-03-26' }, { from: '2027-04-06', to: '2027-06-19' }] });
    expect(termRanges('2026-10-10').map((t) => t.from)).toEqual(['2026-09-08', '2027-01-08', '2027-04-06']);
    expect(termRanges('2027-10-10')[0].from).toBe('2027-09-01');
  });
  it('el nombre y el centro salen en los documentos', () => {
    saveProfile({ name: 'Ana Pérez', school: 'CEIP Ejemplo', town: 'Getafe' });
    saveProfile({ setupDone: true });
    expect(profileOf().name).toBe('Ana Pérez');
    const g = createGroup('2.º B'); addStudents(g, [{ firstName: 'Luis', lastName: 'Gil' }]);
    const s = live(getDoc().students)[0];
    const t = studentDocText(getDoc(), 'absentismo', s.id, '2026-10-01', '2026-10-31');
    expect(t).toContain('Centro: CEIP Ejemplo (Getafe)');
    expect(t).toContain('Firma del tutor/a: Ana Pérez');
  });
});
