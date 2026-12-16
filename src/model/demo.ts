import { addNode, addStudents, createGroup, createNotebook, newRubricTemplate, saveRubric, setComment, setGrade, setRubricGrade, updateNode } from './actions';
import { childrenOf, live } from './grading';
import { getDoc, transact } from './store';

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
    const exam = addNode(term.id, byName('Exámenes'), 'column', 'Examen unidad 1');
    const f1 = addNode(term.id, byName('Trabajo'), 'column', 'Ficha 1');
    const f2 = addNode(term.id, byName('Trabajo'), 'column', 'Ficha 2');
    let ex: string;
    if (extra === 'Speaking') {
      ex = addNode(term.id, byName(extra), 'column', 'Speaking: verb to be', { type: 'rubric', rubricId: speaking.id });
    } else {
      // Cálculo mental como suma de puntos (máx. 10).
      updateNode(byName(extra), { calc: 'sum', max: 10 });
      ex = addNode(term.id, byName(extra), 'column', 'Tablas 2-5', { max: 4 });
      addNode(term.id, byName(extra), 'column', 'Sumas', { max: 3 });
      addNode(term.id, byName(extra), 'column', 'Restas', { max: 3 });
    }
    const pts = extra === 'Speaking' ? [] : childrenOf(getDoc(), term.id, byName(extra));
    const part = addNode(term.id, byName('Participación'), 'column', 'Actitud', { type: 'icon' });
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
    setComment(exam, students[3].id, 'No vino y no se pudo evaluar');
    setComment(f2, students[5].id, 'Entrega tarde');
  }
  transact('Marcas de ejemplo', (tx) => {
    tx.patch('students', students[2].id, { dea: true });
    tx.patch('students', students[7].id, { compensatoria: [mat] });
  });
  return mat;
}
