import { addItem, createChecklist, setMark } from './checklists';
import { addAnnotation } from './student';
import { fillSeats, saveSeating } from './seating';
import type { Seating } from './types';
import { addNode, addStudents, createGroup, createNotebook, newRubricTemplate, saveRubric, setAttendance, setComment, setGrade, setRubricGrade, updateNode } from './actions';
import { childrenOf, live } from './grading';
import { getDoc, transact, uid } from './store';
import { addDays, createDefaultPeriods, saveHoliday, periodsOf, saveSession, setSlot, weekStart } from './planner';

// Datos de ejemplo inventados, para ver la app con contenido.
const NAMES = [
  'Alonso Gil, Lucía', 'Benítez Mora, Hugo', 'Castro León, Martina', 'Delgado Ruiz, Mateo',
  'Esteban Vidal, Sofía', 'Fuentes Prieto, Leo', 'García Soler, Valeria', 'Herrera Campos, Daniel',
  'Iglesias Rey, Carla', 'Jiménez Ortiz, Pablo', 'López Navarro, Emma', 'Marín Cano, Álex',
  'Núñez Blanco, Julia', 'Ortega Sanz, Marcos', 'Pascual Díaz, Olivia', 'Ramos Cuesta, Bruno',
];

export function loadDemo() {
  const g = createGroup('3.º A (ejemplo)', '3.º Primaria');
  addStudents(g, NAMES.map((n) => { const [l, f] = n.split(', '); return { firstName: f, lastName: l }; }));
  const students = live(getDoc().students).filter((s) => s.groupId === g).sort((a, b) => a.order - b.order);
  // Datos inventados de «Aventura en el Cole» (códigos DEMO-…, que no existen en el juego).
  transact('Ejemplo: juego', (tx) => students.slice(0, 6).forEach((s, i) => tx.patch('students', s.id, {
    gameUser: `DEMO-${1001 + i}`, gameAt: '2026-12-15',
    gameStats: { Matemáticas: { 'Restar llevando': [3 + i * 2, 14], 'Tablas de multiplicar': [10 + i, 16] }, Lengua: { 'Sílabas': [12, 13], 'Sustantivos y adjetivos': [5 + i, 12] } },
  })));

  const mat = createNotebook(g, 'Matemáticas', 2);
  const ing = createNotebook(g, 'Inglés', 2);
  const r = (i: number, k: number) => ((i * 7 + k * 13) % 11) / 2 + 4.5; // notas variadas 4,5–9,5

  const speaking = newRubricTemplate('Speaking (oral)');
  speaking.subject = 'Inglés';
  speaking.criteria = [
    { id: 'c_pron', name: 'Pronunciación', weight: 1, descriptors: {} },
    { id: 'c_vocab', name: 'Vocabulario', weight: 1, descriptors: {} },
    { id: 'c_flu', name: 'Fluidez', weight: 1, descriptors: {} },
  ];
  const D: Record<string, string[]> = {
    c_pron: ['Cuesta entenderle', 'Se le entiende con esfuerzo', 'Se le entiende bien', 'Pronuncia con claridad'],
    c_vocab: ['Casi no usa vocabulario de la unidad', 'Usa algunas palabras', 'Usa el vocabulario de la unidad', 'Usa vocabulario variado'],
    c_flu: ['Se bloquea', 'Muchas pausas', 'Pocas pausas', 'Habla con soltura'],
  };
  for (const c of speaking.criteria) speaking.levels.forEach((l, k) => { c.descriptors[l.id] = D[c.id][k]; });
  saveRubric(speaking);
  const writing = newRubricTemplate('Expresión escrita');
  writing.criteria = [
    { id: 'c_pres', name: 'Presentación y letra', weight: 1, descriptors: {} },
    { id: 'c_ort', name: 'Ortografía', weight: 2, descriptors: {} },
    { id: 'c_cont', name: 'Contenido y orden de ideas', weight: 2, descriptors: {} },
  ];
  saveRubric(writing);

  for (const [nb, extra] of [[mat, 'Cálculo mental'], [ing, 'Speaking']] as const) {
    const term = live(getDoc().terms).find((t) => t.notebookId === nb && t.order === 0)!;
    const tema1 = childrenOf(getDoc(), term.id, null)[0];
    const cats = childrenOf(getDoc(), term.id, tema1.id);
    const byName = (n: string) => cats.find((c) => c.name === n)!.id;
    transact('Pesos de ejemplo', (tx) => {
      for (const c of cats) tx.patch('nodes', c.id, { weight: c.name === 'Exámenes' ? 50 : c.name === 'Participación' ? 10 : 20 });
    });
    const isMat = nb === mat;
    const exam = addNode(term.id, byName('Exámenes'), 'column', 'Examen unidad 1', { criteria: isMat ? ['2.1', '2.2'] : ['1.1', '2.2'] });
    const f1 = addNode(term.id, byName('Trabajo'), 'column', 'Ficha 1', { criteria: isMat ? ['1.1', '1.2'] : ['1.2'] });
    const f2 = addNode(term.id, byName('Trabajo'), 'column', 'Ficha 2', { criteria: isMat ? ['5.2'] : ['2.2'] });
    let ex: string;
    if (extra === 'Speaking') {
      ex = addNode(term.id, byName(extra), 'column', 'Speaking: verb to be', { type: 'rubric', rubricId: speaking.id, criteria: ['2.1', '2.3'] });
    } else {
      // Cálculo mental como suma de puntos (máx. 10).
      updateNode(byName(extra), { calc: 'sum', max: 10 });
      ex = addNode(term.id, byName(extra), 'column', 'Tablas 2-5', { max: 4, criteria: ['2.2'] });
      addNode(term.id, byName(extra), 'column', 'Sumas', { max: 3, criteria: ['2.2'] });
      addNode(term.id, byName(extra), 'column', 'Restas', { max: 3, criteria: ['2.2'] });
    }
    const pts = extra === 'Speaking' ? [] : childrenOf(getDoc(), term.id, byName(extra));
    const part = addNode(term.id, byName('Participación'), 'column', 'Actitud', { type: 'icon', criteria: isMat ? ['7.2', '8.1'] : ['5.3'] });
    const icons = ['😀', '🙂', '😐', '🙂', '😀'];
    students.forEach((s, i) => {
      if (i !== 3) setGrade(exam, s.id, r(i, 1));
      setGrade(f1, s.id, r(i, 2));
      if (i % 5 !== 0) setGrade(f2, s.id, r(i, 3));
      if (extra === 'Speaking') {
        const L = speaking.levels;
        setRubricGrade(ex, s.id, Object.fromEntries(speaking.criteria.map((c, k) => [c.id, L[(i + k * 2) % L.length].id])));
      } else {
        pts.forEach((p, k) => setGrade(p.id, s.id, Math.round((((i + k * 3) % 5) / 4) * (p.max ?? 1) * 2) / 2));
      }
      setGrade(part, s.id, icons[i % icons.length]);
    });
    if (isMat) {
      // Examen de 8 preguntas: se escriben los aciertos y la app calcula la nota sobre 10.
      const tablas = addNode(term.id, byName('Exámenes'), 'column', 'Examen de tablas (8 preguntas)', { max: 8, criteria: ['2.2'] });
      students.forEach((s, i) => setGrade(tablas, s.id, i === 9 ? 'NP' : (i * 3) % 9));
      setComment(tablas, students[9].id, 'No presentado');
    }
    setComment(exam, students[3].id, 'No vino y no se pudo evaluar');
    setComment(f2, students[5].id, 'Entrega tarde');
  }
  transact('Marcas de ejemplo', (tx) => {
    tx.patch('students', students[2].id, { dea: true });
    tx.patch('students', students[7].id, { compensatoria: [mat] });
  });
  const day = (n: number) => addDays(new Date().toISOString().slice(0, 10), n);
  const notes: [number, number, 'positivo' | 'negativo' | 'familia' | 'nota', string, string?][] = [
    [0, -2, 'positivo', 'Explica muy bien el problema a su compañero.', mat],
    [0, -9, 'positivo', 'Participa en el speaking sin miedo.', ing],
    [3, -3, 'negativo', 'No trae los deberes por tercera vez.', mat],
    [3, -15, 'familia', 'Tutoría con la familia: revisarán la agenda cada día. Volvemos a hablar en enero.'],
    [7, -20, 'nota', 'Va al refuerzo de compensatoria martes y jueves.'],
  ];
  for (const [i, d, kind, text, nb] of notes) addAnnotation({ studentId: students[i].id, date: day(d), kind, text, notebookId: nb });
  // Para que se vean los avisos de «alumnos a vigilar».
  addAnnotation({ studentId: students[3].id, date: day(-6), kind: 'negativo', text: 'Interrumpe la explicación.', notebookId: mat });
  addAnnotation({ studentId: students[3].id, date: day(-11), kind: 'negativo', text: 'Discute en la fila.' });
  for (const d of [-2, -6, -10]) setAttendance(g, day(d), students[1].id, d === -6 ? 'FJ' : 'F');
  for (const d of [-1, -4, -8]) setAttendance(g, day(d), students[9].id, 'R');
  // Plano: 3 filas de parejas (pasillos en las columnas 3 y 6).
  const base: Seating = { rows: 3, cols: 8, seats: {}, gaps: ['0,2', '1,2', '2,2', '0,5', '1,5', '2,5'] };
  saveSeating(g, fillSeats(getDoc(), g, base, 'list'), 'Plano de ejemplo');
  demoPlanner(mat, ing);
  // Tareas de ejemplo (sin aviso en el móvil, para no llenar el Google Calendar de nadie).
  const tasks: [string, number | undefined, boolean?, string?][] = [
    ['Pasar notas del control de tablas', -1, true, mat],
    ['Fotocopias del examen de la unidad 5', 0, true],
    ['Devolver autorizaciones de la excursión', 0],
    ['Preparar flashcards Unit 4', 1, false, ing],
    ['Revisar agendas de los que no traen deberes', 3],
    ['Pedir material de plástica', undefined],
  ];
  const t0 = new Date().toISOString().slice(0, 10);
  // Vacaciones de ejemplo del curso en el que estamos (fechas orientativas).
  const y = Number(t0.slice(0, 4)) - (Number(t0.slice(5, 7)) < 9 ? 1 : 0);
  saveHoliday({ name: 'Navidad', from: `${y}-12-23`, to: `${y + 1}-01-07` });
  saveHoliday({ name: 'Puente de la Constitución', from: `${y}-12-07`, to: `${y}-12-08` });
  // Lista de control de ejemplo.
  const cl = createChecklist(g, 'Excursión al museo', ['Autorización'], undefined, ['Entregada', 'Devuelta']);
  const pag = addItem(cl, 'Pagado');
  const aut = getDoc().checklists[cl].items[0].id;
  students.forEach((s, i) => {
    if (i !== 6) setMark(cl, `${aut}~0`, s.id, 'si');
    if (i !== 6) setMark(cl, `${aut}~1`, s.id, i % 5 === 3 ? 'no' : i % 7 === 2 ? 'pend' : 'si');
    if (i % 4 === 0) setMark(cl, pag, s.id, i % 8 === 0 ? 'pend' : 'si');
  });
  transact('Tareas de ejemplo', (tx) => tasks.forEach(([text, d, important, nb], i) => tx.put('todos', {
    id: uid('td_'), text, order: i, ...(d !== undefined ? { due: addDays(t0, d) } : {}),
    ...(important ? { important: true } : {}), ...(nb ? { notebookId: nb } : {}),
  } as any)));
  return mat;
}

/** Horario de ejemplo (si no hay ninguno) y planificación de esta semana. */
function demoPlanner(mat: string, ing: string) {
  if (!periodsOf(getDoc()).length) createDefaultPeriods();
  const ps = periodsOf(getDoc()).filter((p) => !p.label);
  // Matemáticas 1.ª hora de lunes a viernes; Inglés 2.ª el lunes y miércoles y 5.ª el viernes.
  const tt: [number, number, string | { text: string }][] = [
    [1, 0, mat], [2, 0, mat], [3, 0, mat], [4, 0, mat], [5, 0, mat],
    [1, 1, ing], [3, 1, ing], [5, 4, ing], [2, 2, { text: 'Apoyo 2.º B' }], [4, 5, { text: 'Guardia' }],
  ];
  for (const [day, pi, v] of tt) if (ps[pi]) setSlot(day, ps[pi].id, typeof v === 'string' ? { notebookId: v } : v);
  const mon = weekStart(new Date().toISOString().slice(0, 10));
  const plans: [number, number, string, string?, string?, { url: string; title?: string }[]?][] = [
    [-7, 0, 'Unidad 3: repaso de la suma con llevadas.', 'Ficha 8', 'Bien en general. Tres alumnos siguen fallando la llevada.'],
    [-6, 0, 'Resta con llevadas: explicación con material manipulativo.', undefined, 'Nos dio tiempo a la mitad; seguimos mañana.'],
    [0, 0, 'Unidad 4: las tablas del 6 y el 7. Pág. 52-53.', 'Ficha 12'],
    [1, 0, 'Problemas de multiplicar (pág. 54).'],
    [2, 0, 'Cálculo mental + juego de tablas por parejas.', undefined, undefined, [{ url: 'https://wordwall.net/', title: 'Juego de tablas (Wordwall)' }]],
    [3, 0, 'Repaso de la unidad 4.', 'Estudiar tablas 6 y 7'],
    [4, 0, 'Tablas del 2 al 7: 20 operaciones, 15 minutos.'],
    [0, 1, 'Unit 3: colours and clothes. Song + flashcards.', undefined, 'Les encantó la canción.'],
    [2, 1, 'Speaking por parejas: What are you wearing?'],
  ];
  const titles: Record<string, string> = { '-7|0': 'Repaso suma', '-6|0': 'Resta con llevadas', '0|0': 'Pág. 52-53', '1|0': 'Problemas pág. 54', '2|0': 'Wordwall tablas', '3|0': 'Repaso U4', '4|0': 'Control de tablas', '0|1': 'Colours song', '2|1': 'Speaking' };
  for (const [d, pi, plan, homework, diary, links] of plans) {
    if (ps[pi]) saveSession(addDays(mon, d), ps[pi].id, { title: titles[`${d}|${pi}`], plan, homework, diary, links, done: d < 0 || undefined }, 'Planificación de ejemplo');
  }
}
