import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { newRubricTemplate } from './actions';
import { buildRubricPrompt } from './rubricAI';
import { applyLevelSet, BUILTIN_LEVELS, colorFromSets, defaultLevels, levelColor, levelSets, saveLevelSet, setDefaultSet } from './rubricLevels';
import { __reset, getDoc } from './store';

describe('escalas de niveles de rúbrica', () => {
  beforeEach(() => __reset());
  it('de serie: Necesita mejora 2 · En proceso 5 · Satisfactorio 7 · Excelente 10', () => {
    const r = newRubricTemplate();
    expect(r.levels.map((l) => [l.label, l.score])).toEqual([['Necesita mejora', 2], ['En proceso', 5], ['Satisfactorio', 7], ['Excelente', 10]]);
  });
  it('una escala propia por defecto se usa en las rúbricas nuevas; solo hay una por defecto', () => {
    const a = saveLevelSet({ name: 'Tres', levels: [{ label: 'Bien', score: 10 }, { label: 'Regular', score: 6 }, { label: 'Mal', score: 3 }], isDefault: true });
    expect(newRubricTemplate().levels.map((l) => l.label)).toEqual(['Mal', 'Regular', 'Bien']);
    const b = saveLevelSet({ name: 'Otra', levels: BUILTIN_LEVELS, isDefault: true });
    expect(levelSets(getDoc()).filter((t) => t.isDefault).map((t) => t.id)).toEqual([b]);
    setDefaultSet(a);
    expect(defaultLevels(getDoc())[0].label).toBe('Mal');
    setDefaultSet(null);
    expect(defaultLevels(getDoc())).toBe(BUILTIN_LEVELS);
  });
  it('cambiar de escala conserva los descriptores alineando desde arriba', () => {
    const r = newRubricTemplate();
    const c = r.criteria[0];
    r.levels.forEach((l) => { c.descriptors[l.id] = `d-${l.label}`; });
    const out = applyLevelSet(r, [{ label: 'Alto', score: 3 }, { label: 'Medio', score: 2 }, { label: 'Bajo', score: 1 }]);
    const d = out.levels.map((l) => out.criteria[0].descriptors[l.id]);
    expect(d).toEqual(['d-En proceso', 'd-Satisfactorio', 'd-Excelente']);
  });
  it('colores: el propio o de rojo a verde', () => {
    const ls = [{ score: 0 }, { score: 5 }, { score: 10, color: '#123456' }];
    expect(levelColor(ls, ls[0])).toBe('#e57373');
    expect(levelColor(ls, ls[2])).toBe('#123456');
    expect(colorFromSets(getDoc(), [{ id: 'x', label: 'excelente', score: 4 }])[0].color).toBe('#4caf50');
  });
  it('la petición a Claude lleva mis niveles con sus puntos', () => {
    const p = buildRubricPrompt({ description: 'Lectura en voz alta', levels: 4, scale: BUILTIN_LEVELS });
    expect(p).toContain('Necesita mejora (2), En proceso (5), Satisfactorio (7), Excelente (10)');
  });
});

describe('rúbrica por orden de Claude', () => {
  beforeEach(() => __reset());
  it('con mis niveles por defecto y descriptores de menor a mayor', async () => {
    const { applyAcciones } = await import('./claudeActions');
    const { live } = await import('./grading');
    const r = applyAcciones([{ tipo: 'rubrica', nombre: 'Lectura en voz alta', carpeta: 'Lengua', criterios: [
      { nombre: 'Fluidez', peso: 2, descriptores: ['Se atasca mucho', 'Algunas pausas', 'Lee seguido', 'Lee con soltura'] },
    ] }], 'k');
    expect(r.problemas).toEqual([]);
    const rub = live(getDoc().rubrics)[0];
    expect(rub).toMatchObject({ name: 'Lectura en voz alta', folder: 'Lengua' });
    const top = rub.levels.at(-1)!;
    expect(top).toMatchObject({ label: 'Excelente', score: 10, color: '#4caf50' });
    expect(rub.criteria[0].descriptors[top.id]).toBe('Lee con soltura');
    applyAcciones([{ tipo: 'rubrica', nombre: 'Otra', criterios: [{ nombre: 'X' }] }], 'k'); // mismo archivo
    expect(live(getDoc().rubrics)).toHaveLength(1);
  });
});

describe('carpetas de rúbricas', () => {
  it('agrupa por carpeta y, sin ella, por asignatura', async () => {
    const m = await import('./rubricLevels');
    const list = [{ id: 'a', name: 'Speaking', subject: 'Inglés' }, { id: 'b', name: 'Participación' }, { id: 'c', name: 'Cartel', subject: 'Lengua', folder: 'Proyectos' }, { id: 'd', name: 'Lectura', subject: 'Lengua' }];
    const doc = { rubrics: Object.fromEntries(list.map((r) => [r.id, r])) } as any;
    expect(m.rubricsByFolder(doc).map((g) => [g.folder, g.rubrics.map((r) => r.name)])).toEqual([['Lengua', ['Lectura']], ['Inglés', ['Speaking']], ['Proyectos', ['Cartel']], ['Otras', ['Participación']]]);
    expect(m.rubricFolders(doc, ['Vacía'])).toEqual(['Matemáticas', 'Lengua', 'Inglés', 'Sociales', 'Naturales', 'Proyectos', 'Vacía', 'Otras']);
  });
});
