import { describe, expect, it } from 'vitest';
import { parseConvocatoria } from './convocatoria';

const T = '2026-12-20';

describe('pegar convocatoria', () => {
  it('claustro con fecha en letra, hora y lugar; no toma la fecha del envío', () => {
    const r = parseConvocatoria(`De: Jefatura de Estudios
Enviado: lunes, 14 de diciembre de 2026 9:12
Asunto: Convocatoria claustro ordinario

Estimados compañeros:
Se convoca claustro ordinario el próximo jueves 14 de enero a las 14:00 h en la sala de profesores.

Orden del día:
1. Lectura y aprobación del acta anterior.
2. Ruegos y preguntas.`, T);
    expect(r.event).toMatchObject({ title: 'Claustro ordinario', kind: 'reunion', date: '2027-01-14', start: '14:00', endTime: '15:00', place: 'sala de profesores' });
    expect(r.event.notes).toMatch(/^Orden del día:/);
    expect(r.found).toEqual({ date: true, time: true, place: true });
  });

  it('CCP con fecha en números y horario de inicio y fin', () => {
    const r = parseConvocatoria('Os recuerdo que la CCP será el 12/01/2027 de 13:30 a 14:30. Lugar: Biblioteca', T);
    expect(r.event).toMatchObject({ title: 'CCP', date: '2027-01-12', start: '13:30', endTime: '14:30', place: 'Biblioteca' });
  });

  it('formación por Teams, sin hora: todo el día', () => {
    const r = parseConvocatoria('Curso de pizarra digital, día 3 de febrero. Se hará por Teams: https://teams.microsoft.com/l/meetup/abc', T);
    expect(r.event).toMatchObject({ kind: 'formacion', date: '2027-02-03', place: 'https://teams.microsoft.com/l/meetup/abc' });
    expect(r.event.start).toBeUndefined();
    expect(r.found.time).toBe(false);
  });

  it('reunión de ciclo con «16h»; si no hay fecha, lo avisa', () => {
    const r = parseConvocatoria('Reunión de ciclo el martes 19-1 a las 16h', T);
    expect(r.event).toMatchObject({ date: '2027-01-19', start: '16:00' });
    expect(r.event.title).toMatch(/^Reunión de ciclo/);
    expect(parseConvocatoria('Hola, ¿quedamos?', T).found.date).toBe(false);
  });
});
