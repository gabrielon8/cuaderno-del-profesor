import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { applyAcciones } from './claudeActions';
import { live } from './grading';
import { mailSettings } from './mail';
import { __reset, getDoc } from './store';

const T = '2026-12-21';

describe('Órdenes que salen de un correo', () => {
  beforeEach(() => { __reset(); const g = createGroup('3.º A'); addStudents(g, [{ firstName: 'Bruno', lastName: 'Vidal' }]); });
  it('aplicadas dos veces no se duplican y el correo queda atendido', () => {
    const acc = [{ tipo: 'tarea', texto: 'Enviar informe', fecha: '2027-01-15', correo: 'abc123' }, { tipo: 'documento', clase: 'absentismo', alumno: 'Bruno Vidal', desde: '2026-09-01', hasta: T, correo: 'abc123' }] as any;
    applyAcciones(acc, 'a'); applyAcciones(acc, 'b');
    expect(live(getDoc().todos)).toHaveLength(1);
    expect(live(getDoc().todos)[0].due).toBe('2027-01-15');
    expect(live(getDoc().prints)).toHaveLength(1);
    expect(mailSettings().seen.abc123?.st).toBe('hecho');
  });
});

describe('Correo descartado', () => {
  beforeEach(() => { __reset(); const g = createGroup('3.º A'); addStudents(g, [{ firstName: 'Bruno', lastName: 'Vidal' }]); });
  it('lo que llega de Claude para un correo descartado no se hace; los huecos del texto se rellenan', async () => {
    const { markMail } = await import('./mail');
    markMail(['x1'], 'ignorado', T);
    const r = applyAcciones([{ tipo: 'tarea', texto: 'Algo', correo: 'x1' } as any], 'claude');
    expect(r.problemas[0]).toMatch(/descartaste/);
    expect(live(getDoc().todos)).toHaveLength(0);
    applyAcciones([{ tipo: 'documento', clase: 'libre', alumno: 'Bruno Vidal', desde: '2026-09-01', hasta: T, texto: 'Informe de {alumno} ({grupo})', correo: 'x2' } as any], 'claude');
    expect(live(getDoc().prints)[0].text).toBe('Informe de Bruno Vidal (3.º A)');
  });
});

