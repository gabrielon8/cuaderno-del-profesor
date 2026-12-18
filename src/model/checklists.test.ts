import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { addItem, createChecklist, fillItem, itemSummary, markOf, moveItem, nextState, patchChecklist, removeItem, setMark, updateItem } from './checklists';
import { applyAcciones } from './claudeActions';
import { live } from './grading';
import { __reset, getDoc } from './store';

function setup() {
  const g = createGroup('3.º B', '3.º Primaria');
  addStudents(g, [{ firstName: 'Ana', lastName: 'Gil' }, { firstName: 'Bruno', lastName: 'Sanz' }, { firstName: 'Carla', lastName: 'Ruiz' }]);
  const st = live(getDoc().students).filter((s) => s.groupId === g).sort((a, b) => a.order - b.order);
  return { g, st };
}

describe('listas de control', () => {
  beforeEach(() => __reset());
  it('casillas editables durante el curso: añadir, renombrar, mover y quitar', () => {
    const { g, st } = setup();
    const id = createChecklist(g, 'Material', ['Libros']);
    const it2 = addItem(id, 'Estuche', '2027-09-20');
    updateItem(id, it2, { name: 'Estuche completo' });
    moveItem(id, it2, -1);
    expect(getDoc().checklists[id].items.map((i) => i.name)).toEqual(['Estuche completo', 'Libros']);
    setMark(id, it2, st[0].id, 'si');
    removeItem(id, it2);
    expect(getDoc().checklists[id].items.map((i) => i.name)).toEqual(['Libros']);
    expect(markOf(getDoc(), it2, st[0].id)).toBeUndefined();
  });
  it('tocar pasa por los estados; recuento y quién falta', () => {
    const { g, st } = setup();
    const id = createChecklist(g, 'Excursión', ['Autorización']);
    const l = getDoc().checklists[id]; const it = l.items[0].id;
    expect(nextState(l, null)).toBe('si');
    expect(nextState(l, 'pend')).toBeNull();
    setMark(id, it, st[0].id, 'si'); setMark(id, it, st[1].id, 'pend', 'Dice que mañana');
    const sum = itemSummary(getDoc(), getDoc().checklists[id], it, st);
    expect(sum.done).toBe(1);
    expect(sum.missing.map((s) => s.firstName)).toEqual(['Bruno', 'Carla']);
    expect(markOf(getDoc(), it, st[1].id)?.note).toBe('Dice que mañana');
    fillItem(id, it, st, 'si');
    expect(markOf(getDoc(), it, st[1].id)?.value).toBe('pend'); // solo los vacíos
    expect(markOf(getDoc(), it, st[2].id)?.value).toBe('si');
  });
  it('estados propios y que cuentan como hecho', () => {
    const { g, st } = setup();
    const id = createChecklist(g, 'Pagos', ['Excursión']);
    const l = getDoc().checklists[id];
    patchChecklist(id, { states: [...l.states, { key: 'medio', symbol: '½', label: 'A medias', color: '#ffeb3b', done: true }] });
    setMark(id, l.items[0].id, st[0].id, 'medio');
    expect(itemSummary(getDoc(), getDoc().checklists[id], l.items[0].id, st).done).toBe(1);
  });
  it('orden de Claude: crea lista y casilla y marca a todos menos dos', () => {
    setup();
    const r = applyAcciones([{ tipo: 'casilla', grupo: '3.º B', lista: 'Autorizaciones', casilla: 'Granja escuela', todosMenos: ['Bruno', 'Carla'], restoEstado: 'pendiente' }], 'k1');
    expect(r.problemas).toEqual([]);
    const l = live(getDoc().checklists)[0];
    expect(l.name).toBe('Autorizaciones');
    const it = l.items[0].id;
    expect(live(getDoc().checks).filter((m) => m.itemId === it).map((m) => m.value).sort()).toEqual(['pend', 'pend', 'si']);
    // Otra orden sobre la misma lista no la duplica.
    applyAcciones([{ tipo: 'casilla', grupo: '3.º B', lista: 'autorizaciones', casilla: 'granja escuela', alumnos: ['Bruno'] }], 'k2');
    expect(live(getDoc().checklists)).toHaveLength(1);
    expect(live(getDoc().checks).filter((m) => m.value === 'si')).toHaveLength(2);
  });
  it('pasos Entregada / Devuelta: «devuelta» solo cuenta a quien se le entregó', () => {
    const { g, st } = setup();
    const id = createChecklist(g, 'Autorizaciones', ['Granja'], undefined, ['Entregada', 'Devuelta']);
    const it = getDoc().checklists[id].items[0];
    setMark(id, `${it.id}~0`, st[0].id, 'si'); setMark(id, `${it.id}~0`, st[1].id, 'si');
    setMark(id, `${it.id}~1`, st[0].id, 'si');
    const l = getDoc().checklists[id];
    expect(itemSummary(getDoc(), l, `${it.id}~0`, st)).toMatchObject({ done: 2, total: 3 });
    const dev = itemSummary(getDoc(), l, `${it.id}~1`, st);
    expect(dev).toMatchObject({ done: 1, total: 2 });
    expect(dev.missing.map((s) => s.firstName)).toEqual(['Bruno']);
    // Quitar los pasos deja la marca de «Entregada» como la de la casilla.
    updateItem(id, it.id, { subs: undefined });
    expect(markOf(getDoc(), it.id, st[1].id)?.value).toBe('si');
    expect(live(getDoc().checks).some((m) => m.itemId.includes('~'))).toBe(false);
  });
  it('orden de Claude con paso: «han devuelto la autorización Ana y Bruno»', () => {
    setup();
    applyAcciones([{ tipo: 'casilla', grupo: '3.º B', lista: 'Autorizaciones', casilla: 'Granja', paso: 'entregada', todosMenos: [] }], 'a');
    const r = applyAcciones([{ tipo: 'casilla', grupo: '3.º B', lista: 'Autorizaciones', casilla: 'Granja', paso: 'devueltas', alumnos: ['Ana', 'Bruno'] }], 'b');
    expect(r.problemas).toEqual([]);
    const it = live(getDoc().checklists)[0].items[0];
    expect(it.subs).toEqual(['Entregada', 'Devuelta']);
    expect(live(getDoc().checks).filter((m) => m.itemId === `${it.id}~1`)).toHaveLength(2);
  });
});
