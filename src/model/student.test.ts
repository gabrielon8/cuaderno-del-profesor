import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, setAttendance, setComment, setGrade } from './actions';
import { live } from './grading';
import { setJuntaObs } from './junta';
import { __reset, getDoc } from './store';
import { addAnnotation, annotationCounts, removeAnnotation, studentFile } from './student';

describe('ficha del alumno', () => {
  beforeEach(() => __reset());
  it('junta notas, comentarios, asistencia y anotaciones', () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'López' }, { firstName: 'Luis', lastName: 'Pérez' }]);
    const mat = createNotebook(g, 'Matemáticas');
    createNotebook(g, 'Lengua');
    const [ana, luis] = live(getDoc().students).sort((a, b) => a.order - b.order);
    const t1 = live(getDoc().terms).find((t) => t.notebookId === mat && t.order === 0)!;
    const c = addNode(t1.id, null, 'column', 'Examen');
    setGrade(c, ana.id, 7.6);
    setComment(c, ana.id, 'Muy bien la parte de problemas');
    setJuntaObs(mat, 'T1', ana.id, 'Progresa adecuadamente');
    setAttendance(g, '2026-10-01', ana.id, 'F');
    setAttendance(g, '2026-10-02', ana.id, 'R');
    setAttendance(g, '2026-10-03', ana.id, 'P');
    addAnnotation({ studentId: ana.id, date: '2026-10-05', kind: 'positivo', text: 'Ayuda a un compañero' });
    const neg = addAnnotation({ studentId: ana.id, date: '2026-10-06', kind: 'negativo', text: 'No trae el material' });
    addAnnotation({ studentId: luis.id, date: '2026-10-06', kind: 'familia', text: 'Tutoría con la familia' });

    const f = studentFile(getDoc(), ana.id);
    expect(f.subjects.map((x) => x.nb.subject)).toEqual(['Lengua', 'Matemáticas']);
    const m = f.subjects[1];
    expect(m.periods[0].junta).toBe(8);
    expect(m.periods[0].obs).toBe('Progresa adecuadamente');
    expect(m.comments[0]).toMatchObject({ column: 'Examen', text: 'Muy bien la parte de problemas' });
    expect(f.attendance).toEqual({ P: 1, F: 1, FJ: 0, R: 1 });
    expect(f.absences.map((a) => a.date)).toEqual(['2026-10-02', '2026-10-01']);
    expect(f.annotations.map((a) => a.kind)).toEqual(['negativo', 'positivo']);
    expect(annotationCounts(getDoc(), g)[ana.id]).toEqual({ pos: 1, neg: 1 });

    removeAnnotation(neg);
    expect(studentFile(getDoc(), ana.id).annotations).toHaveLength(1);
    expect(studentFile(getDoc(), luis.id).annotations[0].kind).toBe('familia');
  });
});
