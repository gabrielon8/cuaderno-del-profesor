import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAcciones } from './claudeActions';
import { live } from './grading';
import { periodsOf, saveSession, slotAt } from './planner';
import { __reset, getDoc } from './store';

const franjas = [{ inicio: '09:00', fin: '10:00' }, { inicio: '12:30', fin: '13:15' }];
describe('horario desde el chat', () => {
  beforeEach(() => { __reset(); applyAcciones([{ tipo: 'horario', franjas, clases: [{ dia: 'martes', inicio: '09:00', texto: 'Apoyo' }] }], 'a'); });
  it('«hora» cambia una sola hora y se puede quitar', () => {
    const r = applyAcciones([{ tipo: 'hora', dia: 'lunes', inicio: '12:30', texto: 'MAE' }, { tipo: 'hora', dia: 'jueves', inicio: '9:00', texto: 'MAE' }], 'b');
    expect(r.problemas).toEqual([]);
    const [p1, p2] = periodsOf(getDoc());
    expect([slotAt(getDoc(), 1, p2.id)?.text, slotAt(getDoc(), 4, p1.id)?.text, slotAt(getDoc(), 2, p1.id)?.text]).toEqual(['MAE', 'MAE', 'Apoyo']);
    applyAcciones([{ tipo: 'hora', dia: 1, inicio: '12:30', quitar: true }], 'c');
    expect(live(getDoc().slots)).toHaveLength(2);
    expect(applyAcciones([{ tipo: 'hora', dia: 'lunes', inicio: '16:00', texto: 'X' }], 'd').problemas).toHaveLength(1);
  });
  it('rehacer el horario no deja sueltas las sesiones planificadas', () => {
    const p = periodsOf(getDoc())[0];
    saveSession('2027-01-12', p.id, { title: 'Repaso' });
    applyAcciones([{ tipo: 'horario', franjas, clases: [] }], 'e');
    expect(periodsOf(getDoc()).map((x) => x.id)).toContain(p.id);
    expect(periodsOf(getDoc())).toHaveLength(2);
  });
});
