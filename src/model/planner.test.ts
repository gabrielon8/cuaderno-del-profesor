import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, removeNotebook, setGrade } from './actions';
import {
  competenciaGrades, criteriaFor, criteriaGrades, curriculumOf, guessArea, guessLevel, linkedColumns, loadCurriculum,
} from './curriculum';
import { live } from './grading';
import {
  diaryEntries, occurrences, periodsOf, saveSession, sessionAt, setSlot, shiftPlans, toggleDayOff, weekStart, weekday,
  createDefaultPeriods, addDays, schoolYear, notebookAt,
} from './planner';
import { mergeDocs } from './merge';
import { __reset, getDoc, undo } from './store';

describe('currículo LOMLOE (Madrid, Primaria)', () => {
  it('tiene todas las áreas y los seis cursos', async () => {
    const cur = await loadCurriculum();
    const ids = cur.areas.map((a) => a.id);
    for (const a of ['matematicas', 'lengua-castellana-y-literatura', 'lengua-extranjera', 'ciencias-sociales',
      'ciencias-de-la-naturaleza', 'educacion-artistica', 'educacion-fisica']) {
      expect(ids).toContain(a);
      for (let c = 1; c <= 6; c++) expect(criteriaFor(cur, a, c).length).toBeGreaterThan(5);
    }
    // Cada criterio pertenece a una competencia que existe y no hay repetidos.
    for (const a of cur.areas) for (const crit of Object.values(a.courses)) {
      const codes = crit.map((c) => c.code);
      expect(new Set(codes).size).toBe(codes.length);
      for (const c of codes) expect(a.competencias.map((x) => x.n)).toContain(c.split('.')[0]);
    }
  });

  it('deduce área y curso', () => {
    expect(guessArea('Matemáticas')).toBe('matematicas');
    expect(guessArea('Inglés')).toBe('lengua-extranjera');
    expect(guessArea('Lengua')).toBe('lengua-castellana-y-literatura');
    expect(guessArea('Sociales')).toBe('ciencias-sociales');
    expect(guessArea('Naturales')).toBe('ciencias-de-la-naturaleza');
    expect(guessArea('Música')).toBe('educacion-artistica');
    expect(guessArea('Educación Física')).toBe('educacion-fisica');
    expect(guessArea('Francés')).toBe('segunda-lengua-extranjera');
    expect(guessLevel('3.º A')).toBe(3);
    expect(guessLevel('4ºB')).toBe(4);
    expect(guessLevel('Grupo azul', '6.º Primaria')).toBe(6);
    expect(guessLevel('Refuerzo')).toBeUndefined();
  });

  it('nota por criterio y por competencia', () => {
    __reset();
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'López' }]);
    const nb = createNotebook(g, 'Matemáticas');
    const doc0 = getDoc();
    expect(curriculumOf(doc0, doc0.notebooks[nb])).toEqual({ area: 'matematicas', level: 3 });
    const term = live(doc0.terms).find((t) => t.notebookId === nb && t.order === 0)!;
    const ana = live(doc0.students)[0];
    const a = addNode(term.id, null, 'column', 'Problemas', { criteria: ['2.1', '2.2'] });
    const b = addNode(term.id, null, 'column', 'Examen', { criteria: ['2.1'], max: 20 });
    const c = addNode(term.id, null, 'column', 'Sin criterio');
    setGrade(a, ana.id, 6);
    setGrade(b, ana.id, 18); // 9 sobre 10
    setGrade(c, ana.id, 1);
    const cols = linkedColumns(getDoc(), nb, 'all');
    expect(cols.map((x) => x.name).sort()).toEqual(['Examen', 'Problemas']);
    const byCrit = criteriaGrades(getDoc(), cols, ana.id);
    expect(byCrit.get('2.1')).toBeCloseTo(7.5);
    expect(byCrit.get('2.2')).toBeCloseTo(6);
    expect(byCrit.has('1.1')).toBe(false); // sin evidencias: no es un 0
    expect(competenciaGrades(byCrit).get('2')).toBeCloseTo(6.75);
  });
});

describe('planificador y cuaderno de clase', () => {
  beforeEach(() => __reset());

  function setup() {
    const g = createGroup('3.º A');
    const mat = createNotebook(g, 'Matemáticas');
    const ing = createNotebook(g, 'Inglés');
    createDefaultPeriods();
    const [p1, p2] = periodsOf(getDoc());
    // Matemáticas lunes 1.ª y miércoles 2.ª; Inglés lunes 2.ª.
    setSlot(1, p1.id, { notebookId: mat });
    setSlot(3, p2.id, { notebookId: mat });
    setSlot(1, p2.id, { notebookId: ing });
    return { g, mat, ing, p1, p2 };
  }

  it('fechas', () => {
    expect(weekday('2026-12-14')).toBe(1); // lunes
    expect(weekStart('2026-12-17')).toBe('2026-12-14');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(schoolYear('2027-03-10')).toEqual({ start: '2026-09-01', end: '2027-06-30' });
  });

  it('horario por defecto con recreo y sesiones según el horario', () => {
    const { mat, p1, p2 } = setup();
    expect(periodsOf(getDoc()).length).toBe(7);
    expect(periodsOf(getDoc())[3].label).toBe('Recreo');
    expect(occurrences(getDoc(), mat, '2026-12-14', '2026-12-20')).toEqual([
      { date: '2026-12-14', periodId: p1.id }, { date: '2026-12-16', periodId: p2.id },
    ]);
    toggleDayOff('2026-12-16', 'Fiesta');
    expect(occurrences(getDoc(), mat, '2026-12-14', '2026-12-20').length).toBe(1);
  });

  it('retrasar y adelantar mueven lo planificado, no el diario', () => {
    const { mat, ing, p1, p2 } = setup();
    // Sesiones de Mates: L14 p1, X16 p2, L21 p1, X23 p2…
    saveSession('2026-12-14', p1.id, { plan: 'Sumas', diary: 'Hicimos sumas' });
    saveSession('2026-12-16', p2.id, { plan: 'Restas', homework: 'Ficha 3' });
    saveSession('2026-12-21', p1.id, { plan: 'Problemas' });
    saveSession('2026-12-14', p2.id, { plan: 'Inglés: colours' });

    expect(shiftPlans(mat, '2026-12-14', p1.id, 1)).toBe(4);
    const d = getDoc();
    expect(sessionAt(d, '2026-12-14', p1.id)?.plan).toBeUndefined();
    expect(sessionAt(d, '2026-12-14', p1.id)?.diary).toBe('Hicimos sumas');
    expect(sessionAt(d, '2026-12-16', p2.id)?.plan).toBe('Sumas');
    expect(sessionAt(d, '2026-12-16', p2.id)?.homework).toBeUndefined();
    expect(sessionAt(d, '2026-12-21', p1.id)?.plan).toBe('Restas');
    expect(sessionAt(d, '2026-12-21', p1.id)?.homework).toBe('Ficha 3');
    expect(sessionAt(d, '2026-12-23', p2.id)?.plan).toBe('Problemas');
    expect(sessionAt(d, '2026-12-23', p2.id)?.notebookId).toBe(mat);
    // Inglés no se toca.
    expect(sessionAt(d, '2026-12-14', p2.id)?.plan).toBe('Inglés: colours');
    expect(sessionAt(d, '2026-12-14', p2.id)?.notebookId).toBe(ing);

    // Adelantar desde el miércoles 16 lo deja como estaba (salvo el lunes 14, que queda libre).
    shiftPlans(mat, '2026-12-16', p2.id, -1);
    expect(sessionAt(getDoc(), '2026-12-16', p2.id)?.plan).toBe('Restas');
    expect(sessionAt(getDoc(), '2026-12-21', p1.id)?.plan).toBe('Problemas');
    expect(sessionAt(getDoc(), '2026-12-23', p2.id)?.plan).toBeUndefined();

    undo(); undo();
    expect(sessionAt(getDoc(), '2026-12-14', p1.id)?.plan).toBe('Sumas');
  });

  it('el título de la sesión se mueve al retrasar y el horario se repite cada semana', () => {
    const { mat, p1, p2 } = setup();
    saveSession('2026-12-14', p1.id, { title: 'Examen' });
    shiftPlans(mat, '2026-12-14', p1.id, 1);
    expect(sessionAt(getDoc(), '2026-12-14', p1.id)?.title).toBeUndefined();
    expect(sessionAt(getDoc(), '2026-12-16', p2.id)?.title).toBe('Examen');
    // El horario del lunes vale para cualquier lunes del curso.
    expect(notebookAt(getDoc(), '2027-03-01', p1.id)).toBe(mat);
    expect(notebookAt(getDoc(), '2028-01-10', p1.id)).toBe(mat);
  });

  it('el cuaderno de clase lista las sesiones y se fusiona entre dispositivos', () => {
    const { mat, p1 } = setup();
    saveSession('2026-12-14', p1.id, { diary: 'Repaso' });
    const entries = diaryEntries(getDoc(), mat, '2026-12-16');
    expect(entries[0].date).toBe('2026-12-16');
    expect(entries.find((e) => e.date === '2026-12-14')?.session?.diary).toBe('Repaso');
    expect(entries.at(-1)!.date >= '2026-09-01').toBe(true);

    const merged = mergeDocs(getDoc(), { ...getDoc(), sessions: {} } as any);
    expect(Object.keys(merged.sessions).length).toBe(1);
  });

  it('borrar un cuaderno quita su horario y sus sesiones', () => {
    const { mat, p1 } = setup();
    saveSession('2026-12-14', p1.id, { diary: 'Repaso' });
    removeNotebook(mat);
    expect(live(getDoc().slots).some((s) => s.notebookId === mat)).toBe(false);
    expect(live(getDoc().sessions).length).toBe(0);
    undo();
    expect(sessionAt(getDoc(), '2026-12-14', p1.id)?.diary).toBe('Repaso');
  });
});

import { linkLabel, normalizeUrl } from './planner';
describe('enlaces de sesión', () => {
  it('normaliza y pone título', () => {
    expect(normalizeUrl('www.youtube.com/watch?v=abc')).toBe('https://www.youtube.com/watch?v=abc');
    expect(normalizeUrl('hola que tal')).toBeNull();
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(linkLabel({ url: 'https://youtu.be/x' })).toBe('Vídeo de YouTube');
    expect(linkLabel({ url: 'https://example.org/a', title: ' Ficha ' })).toBe('Ficha');
  });
});

describe('vacaciones y festivos', () => {
  beforeEach(() => __reset());

  it('un periodo hace no lectivos sus días y retrasar se los salta', async () => {
    const { holidayOn, dayOffNote, isDayOff, saveHoliday, removeHoliday } = await import('./planner');
    const g = createGroup('3.º A');
    const mat = createNotebook(g, 'Matemáticas', 0);
    createDefaultPeriods();
    const p1 = periodsOf(getDoc())[0];
    setSlot(1, p1.id, { notebookId: mat }); // lunes
    const id = saveHoliday({ name: 'Navidad', from: '2026-12-23', to: '2027-01-07' });
    expect(isDayOff(getDoc(), '2026-12-28')).toBe(true);
    expect(isDayOff(getDoc(), '2027-01-08')).toBe(false);
    expect(dayOffNote(getDoc(), '2027-01-04')).toBe('Navidad');
    expect(holidayOn(getDoc(), '2026-12-22')).toBeUndefined();
    // Lunes 21 dic → el siguiente lunes lectivo es el 11 de enero.
    saveSession('2026-12-21', p1.id, { plan: 'Problemas' });
    shiftPlans(mat, '2026-12-21', p1.id, 1);
    expect(sessionAt(getDoc(), '2027-01-11', p1.id)?.plan).toBe('Problemas');
    // Un festivo de un día: «hasta» vacío.
    saveHoliday({ name: 'San Isidro', from: '2027-05-15' });
    expect(dayOffNote(getDoc(), '2027-05-15')).toBe('San Isidro');
    removeHoliday(id);
    expect(isDayOff(getDoc(), '2026-12-28')).toBe(false);
  });
});

describe('nota del evento en la ficha del alumno', () => {
  beforeEach(() => __reset());

  it('se guarda, se actualiza y se quita con el evento', async () => {
    const { saveEvent, removeEvent, eventAnnotationId } = await import('./calendar');
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Leo', lastName: 'Ruiz' }]);
    const st = live(getDoc().students)[0].id;
    const id = saveEvent({ title: 'Tutoría', date: '2026-12-18', kind: 'tutoria', studentId: st, notes: 'Revisarán la agenda.' }, { toFile: true });
    const a = () => getDoc().annotations[eventAnnotationId(id)];
    expect(a()).toMatchObject({ kind: 'familia', studentId: st, date: '2026-12-18', text: 'Tutoría: Revisarán la agenda.' });
    saveEvent({ ...getDoc().events[id], notes: 'Revisarán la agenda cada día.' }, { toFile: true });
    expect(a().text).toBe('Tutoría: Revisarán la agenda cada día.');
    saveEvent({ ...getDoc().events[id] }, { toFile: false });
    expect(a()._del).toBe(true);
    saveEvent({ ...getDoc().events[id] }, { toFile: true });
    removeEvent(id);
    expect(a()._del).toBe(true);
  });
});
