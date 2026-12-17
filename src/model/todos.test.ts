import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addTodo, bucketOf, clearDone, parseTodo, removeTodo, toggleTodo, todoEventId, updateTodo, urgentCount } from './todos';
import { __reset, getDoc } from './store';

// 17-12-2026 es jueves.
const HOY = '2026-12-17';

describe('alta rápida de tareas', () => {
  it('entiende hoy, mañana, pasado mañana y días de la semana', () => {
    expect(parseTodo('Fotocopias examen mañana', HOY)).toEqual({ text: 'Fotocopias examen', due: '2026-12-18' });
    expect(parseTodo('corregir libretas hoy', HOY).due).toBe(HOY);
    expect(parseTodo('Reunión pasado mañana', HOY).due).toBe('2026-12-19');
    expect(parseTodo('Llamar a la familia el lunes', HOY)).toEqual({ text: 'Llamar a la familia', due: '2026-12-21' });
    expect(parseTodo('Entregar actas el jueves', HOY).due).toBe('2026-12-24'); // hoy es jueves → el siguiente
    expect(parseTodo('Programación para el miércoles', HOY).due).toBe('2026-12-23');
  });

  it('entiende fechas, horas e importante', () => {
    expect(parseTodo('Claustro 13/1 a las 14:00', HOY)).toEqual({ text: 'Claustro', due: '2027-01-13', time: '14:00' });
    expect(parseTodo('Excursión 20 de enero 9h', HOY)).toEqual({ text: 'Excursión', due: '2027-01-20', time: '09:00' });
    expect(parseTodo('Firmar autorizaciones mañana a las 9 !', HOY)).toEqual({ text: 'Firmar autorizaciones', due: '2026-12-18', time: '09:00', important: true });
    expect(parseTodo('pedir material urgente', HOY)).toEqual({ text: 'Pedir material', important: true });
    expect(parseTodo('Leer página 52', HOY)).toEqual({ text: 'Leer página 52' }); // un número suelto no es fecha
  });

  it('agrupa por urgencia', () => {
    const t = (due?: string) => ({ id: 'x', text: 'x', order: 0, due } as any);
    expect(bucketOf(t('2026-12-10'), HOY)).toBe('overdue');
    expect(bucketOf(t(HOY), HOY)).toBe('today');
    expect(bucketOf(t('2026-12-18'), HOY)).toBe('tomorrow');
    expect(bucketOf(t('2026-12-23'), HOY)).toBe('week');
    expect(bucketOf(t('2027-02-01'), HOY)).toBe('later');
    expect(bucketOf(t(), HOY)).toBe('someday');
  });
});

describe('tareas y aviso en el móvil', () => {
  beforeEach(() => __reset());

  it('con hora crea un evento con aviso, y al hacerla se quita', () => {
    const id = addTodo('Llamar a Leo mañana a las 9:30', HOY)!;
    const ev = getDoc().events[todoEventId(id)];
    expect(ev).toMatchObject({ title: '✅ Llamar a Leo', date: '2026-12-18', start: '09:30', endTime: '09:45', remind: [0] });
    toggleTodo(id, HOY);
    expect(getDoc().events[todoEventId(id)]._del).toBe(true);
    toggleTodo(id, HOY); // deshacer «hecha» → vuelve el aviso
    expect(getDoc().events[todoEventId(id)]._del).toBeUndefined();
    updateTodo(id, { phone: false });
    expect(getDoc().events[todoEventId(id)]._del).toBe(true);
  });

  it('sin hora no avisa salvo que se pida; borrar quita el aviso', () => {
    const id = addTodo('Corregir examen el lunes', HOY)!;
    expect(getDoc().events[todoEventId(id)]).toBeUndefined();
    updateTodo(id, { phone: true });
    expect(getDoc().events[todoEventId(id)]).toMatchObject({ start: '08:00', date: '2026-12-21' });
    removeTodo(id);
    expect(getDoc().events[todoEventId(id)]._del).toBe(true);
  });

  it('cuenta atrasadas y de hoy, y limpia las hechas de días anteriores', () => {
    addTodo('A 10/12', HOY); addTodo('B hoy', HOY); addTodo('C hoy', HOY);
    const d = addTodo('D', HOY)!;
    expect(urgentCount(getDoc(), HOY)).toEqual({ overdue: 1, today: 2 });
    toggleTodo(d, '2026-12-16');
    expect(clearDone(HOY)).toBe(1);
  });
});
