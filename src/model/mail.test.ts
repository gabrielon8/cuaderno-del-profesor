import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { applyAcciones } from './claudeActions';
import { live } from './grading';
import { deadlineOf, mailSettings, planMail, type MailMsg } from './mail';
import { __reset, getDoc } from './store';

const msg = (subject: string, text: string, id = 'abc123'): MailMsg => ({ id, from: 'Jefatura', subject, date: '2026-12-21', text, attachments: [] });
const T = '2026-12-21';

describe('📥 Correo', () => {
  beforeEach(() => {
    __reset();
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Baddy Jeremy', lastName: 'Vega Paucar' }, { firstName: 'Sara', lastName: 'de la Rosa Panadero' }, { firstName: 'Jhordan', lastName: 'Vega Martínez' }]);
  });

  it('claustro: evento con día, hora y lugar', () => {
    const p = planMail(msg('Convocatoria claustro ordinario', 'Se convoca claustro ordinario el jueves 14 de enero a las 14:00 en la sala de profesores.\nOrden del día:\n1. Lectura del acta'), getDoc(), T);
    expect(p.acciones).toEqual([expect.objectContaining({ tipo: 'evento', fecha: '2027-01-14', inicio: '14:00', clase: 'reunion', correo: 'abc123' })]);
  });

  it('absentismo de un alumno: informe y tarea con plazo; con el apellido basta para distinguir a los dos Vega', () => {
    const p = planMail(msg('Absentismo', 'Por favor, remitid el informe de absentismo de Baddy Vega antes del 15 de enero.'), getDoc(), T);
    expect(p.acciones.map((a) => a.tipo)).toEqual(['documento', 'tarea']);
    expect(p.acciones[0]).toMatchObject({ clase: 'absentismo', alumno: 'Baddy Jeremy Vega Paucar', grupo: '3.º A', hasta: T });
    expect(p.acciones[1]).toMatchObject({ fecha: '2027-01-15' });
    // Aplicado dos veces (la app y la tarea de Claude): no se duplica, y el correo queda atendido.
    applyAcciones(p.acciones, 'app');
    applyAcciones(p.acciones, 'claude');
    expect(live(getDoc().prints)).toHaveLength(1);
    expect(live(getDoc().todos).filter((t) => t.text.includes('absentismo'))).toHaveLength(1);
    expect(live(getDoc().todos).find((t) => t.text.includes('absentismo'))?.due).toBe('2027-01-15');
    expect(mailSettings().seen.abc123?.st).toBe('hecho');
  });

  it('tutoría y junta', () => {
    const t = planMail(msg('Tutoría', 'La familia de Sara de la Rosa pide tutoría el lunes 11 de enero a las 14:00.'), getDoc(), T);
    expect(t.acciones[0]).toMatchObject({ tipo: 'evento', clase: 'tutoria', fecha: '2027-01-11', alumno: 'Sara de la Rosa Panadero' });
    const j = planMail(msg('Sesiones de evaluación 2.º trimestre', 'La sesión de evaluación de 3.º A será el 24 de marzo a las 16:00.'), getDoc(), T);
    expect(j.acciones[0]).toMatchObject({ tipo: 'evento', titulo: 'Junta de evaluación 3.º A', grupo: '3.º A', fecha: '2027-03-24' });
  });

  it('piden algo con plazo sin alumno: tarea; si no entiende nada, no propone nada', () => {
    expect(deadlineOf('Plazo: hasta el 20/01/2027', T)).toBe('2027-01-20');
    const p = planMail(msg('Programaciones', 'Os pido que entreguéis la programación de aula antes del 20 de enero.'), getDoc(), T);
    expect(p.acciones).toEqual([expect.objectContaining({ tipo: 'tarea', fecha: '2027-01-20' })]);
    expect(planMail(msg('Felices fiestas', 'Os deseamos unas felices fiestas.'), getDoc(), T).acciones).toEqual([]);
  });
});

describe('📥 Correo descartado', () => {
  beforeEach(() => { __reset(); const g = createGroup('3.º A'); addStudents(g, [{ firstName: 'Baddy', lastName: 'Vega' }]); });
  it('lo que llega de Claude para un correo descartado no se hace; los huecos del texto se rellenan', async () => {
    const { markMail } = await import('./mail');
    markMail(['x1'], 'ignorado', T);
    const r = applyAcciones([{ tipo: 'tarea', texto: 'Algo', correo: 'x1' } as any], 'claude');
    expect(r.problemas[0]).toMatch(/descartaste/);
    expect(live(getDoc().todos)).toHaveLength(0);
    applyAcciones([{ tipo: 'documento', clase: 'libre', alumno: 'Baddy Vega', desde: '2026-09-01', hasta: T, texto: 'Informe de {alumno} ({grupo})', correo: 'x2' } as any], 'claude');
    expect(live(getDoc().prints)[0].text).toBe('Informe de Baddy Vega (3.º A)');
  });
});

describe('📥 Correo · casos reales (anonimizados)', () => {
  beforeEach(() => { __reset(); const g = createGroup('3.º A'); addStudents(g, [{ firstName: 'Jhordan', lastName: 'Vega Martínez' }]); });
  it('un apartado por día: un evento por día y sus tareas', () => {
    const text = 'Recordaros lo siguiente:\n\n-LUNES 21. Simulacro de evacuación ANTES del recreo. Posiblemente\ncambiemos de grupo.\n\nRecogida de LIBROS de Lengua.\n\nMARTES 22. Horario intensivo, 9 a 13:00h.\n\nd) Entrega de Boletines antes de finalizar la jornada.\n\ne) Envío REGISTRO DE ABSENTISMO (DICIEMBRE)';
    const p = planMail(msg('PROGRAMACIÓN ESPECIAL: Días 21 y 22', text), getDoc(), '2026-12-20');
    expect(p.acciones.map((a: any) => [a.tipo, a.fecha])).toEqual([['evento', '2026-12-21'], ['tarea', '2026-12-21'], ['evento', '2026-12-22'], ['tarea', '2026-12-22'], ['tarea', '2026-12-22']]);
    expect((p.acciones[0] as any).titulo).toBe('Simulacro de evacuación ANTES del recreo');
    expect((p.acciones[4] as any).texto).toMatch(/^Envío REGISTRO DE ABSENTISMO/);
  });
  it('«es necesario completar» sin fecha: tarea; cuestionario que abre: evento con su nombre; la familia avisa: a la ficha', () => {
    expect(planMail(msg('Evaluación de la práctica docente', 'Tal y como se acordó en CCP del 10/12/2026, es necesario completar los documentos de Cloud.'), getDoc(), '2026-12-20').acciones).toEqual([expect.objectContaining({ tipo: 'tarea' })]);
    const c = planMail({ ...msg('Abre en lunes, 21 de diciembre de 2026, 12:00: CUESTIONARIO MÓDULO 3', 'El cuestionario del curso abre próximamente.'), from: 'noreply' }, getDoc(), '2026-12-20');
    expect(c.acciones[0]).toMatchObject({ tipo: 'evento', titulo: 'CUESTIONARIO MÓDULO 3 (abre)', inicio: '12:00' });
    const f = planMail(msg('Re: Día 22', 'Hola, Jhordan no asistió porque estaba enfermo.'), getDoc(), '2026-12-20');
    expect(f.acciones[0]).toMatchObject({ tipo: 'anotacion', clase: 'familia', alumno: 'Jhordan Vega Martínez' });
    expect(planMail(msg('Boletín de normativa', 'Se publica…'), getDoc(), '2026-12-20').acciones).toEqual([]);
  });
});
