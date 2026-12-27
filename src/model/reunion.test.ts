import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { __reset, getDoc, transact } from './store';
import { meetingStudents, meetingText } from './reunion';
import { applyPrints, printId } from './prints';

const ev = (id: string, over: object) => ({ id, title: 'Reunión', date: '2027-01-13', start: '14:00', kind: 'reunion', remind: [], ...over });

describe('reuniones sobre alumnos', () => {
  beforeEach(() => {
    __reset();
    transact('datos', (tx) => {
      tx.put('groups', { id: 'g1', name: '3.º', order: 0 } as any);
      tx.put('students', { id: 'a', groupId: 'g1', firstName: 'Unai Leo', lastName: 'Prado Vidal', order: 0 } as any);
      tx.put('students', { id: 'y', groupId: 'g1', firstName: 'Noa Lucía', lastName: 'Fuentes Rey', order: 1 } as any);
      tx.put('students', { id: 's', groupId: 'g1', firstName: 'Vera', lastName: 'de la Rosa', order: 2 } as any);
    });
  });

  it('reconoce a los alumnos nombrados y no se activa en reuniones generales', () => {
    const e = ev('e1', { title: 'Reunión con Fundación Ejemplo', notes: 'Coordinación sobre Unai Leo Prado Vidal y Noa Fuentes.' });
    expect(meetingStudents(getDoc(), e as any).map((s) => s.id)).toEqual(['y', 'a']);
    expect(meetingStudents(getDoc(), ev('e2', { title: 'Claustro' }) as any)).toEqual([]);
    expect(meetingStudents(getDoc(), ev('e3', { title: 'Hablar de Vera con orientación' }) as any).map((s) => s.id)).toEqual(['s']);
    expect(meetingStudents(getDoc(), ev('e4', { title: 'Junta de evaluación', notes: 'Vera de la Rosa' }) as any)).toEqual([]);
  });

  it('deja el borrador en Imprimir en cuanto se apunta la reunión', () => {
    transact('evento', (tx) => tx.put('events', ev('e1', { title: 'Orientación: Unai Prado' }) as any));
    applyPrints('2026-12-22');
    const it = getDoc().prints[printId('e1')];
    expect(it.kind).toBe('reunion');
    expect(it.title).toContain('Unai Leo');
    const text = meetingText(getDoc(), getDoc().events.e1, '2026-12-22');
    expect(text).toContain('Unai Leo Prado Vidal (3.º)');
    expect(text).toContain('Acuerdos:');
  });
});
