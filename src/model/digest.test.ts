import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { digestEventId, digestPlan, parseTimes, setDigestTimes, syncDigest } from './digest';
import { live } from './grading';
import { saveHoliday } from './planner';
import { __reset, getDoc } from './store';
import { addTodo, toggleTodo } from './todos';

// 2027-01-11 es lunes.
const MON = '2027-01-11';

describe('avisos de tareas', () => {
  beforeEach(() => __reset());
  it('entiende las horas escritas de cualquier forma', () => {
    expect(parseTimes('8:15, 11.45 y 14h')).toEqual(['08:15', '11:45', '14:00']);
  });
  it('sin horas puestas no crea nada', () => {
    addTodo('Llamar a la madre de Pepe hoy', MON);
    expect(syncDigest(MON, '07:00')).toBe(0);
  });
  it('crea un aviso por hora con las pendientes, salta fines de semana, festivos y horas pasadas', () => {
    setDigestTimes(['08:15', '14:00']);
    const id = addTodo('Fotocopias hoy !', MON)!;
    saveHoliday({ name: 'Festivo', from: '2027-01-13', to: '2027-01-13' });
    syncDigest(MON, '09:00');
    const ev = live(getDoc().events).filter((e) => e.id.startsWith('ev_dg_')).map((e) => e.id).sort();
    expect(ev).not.toContain(digestEventId(MON, '08:15')); // ya pasó
    expect(ev).toContain(digestEventId(MON, '14:00'));
    expect(ev).not.toContain(digestEventId('2027-01-13', '08:15')); // festivo
    expect(ev).not.toContain(digestEventId('2027-01-16', '08:15')); // sábado
    expect(ev).toContain(digestEventId('2027-01-12', '08:15'));
    expect(getDoc().events[digestEventId(MON, '14:00')]).toMatchObject({ remind: [0], start: '14:00' });
    expect(getDoc().events[digestEventId(MON, '14:00')].title).toContain('⭐Fotocopias');
    expect(syncDigest(MON, '09:00')).toBe(0); // estable: no vuelve a escribir
    toggleTodo(id, MON);
    syncDigest(MON, '09:00');
    expect(live(getDoc().events).filter((e) => e.id.startsWith('ev_dg_'))).toHaveLength(0);
  });
  it('las tareas futuras solo avisan desde su día', () => {
    setDigestTimes(['08:15']);
    addTodo('Excursión el miércoles', MON);
    const plan = digestPlan(getDoc(), MON, '07:00');
    expect(plan.map((e) => e.date)).not.toContain(MON);
  });
});
