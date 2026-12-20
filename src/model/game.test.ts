import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addStudents, createGroup } from './actions';
import { applyAcciones } from './claudeActions';
import { applyGameRows, fetchGame, gameSummary } from './game';
import { live } from './grading';
import { compose, factsOf } from './informe';
import { __reset, getDoc, transact } from './store';

const stats = { Matemáticas: { 'Restar llevando': [4, 12], 'Sumar': [11, 12] }, Lengua: { 'Sílabas': [2, 5] } } as any;

describe('Aventura en el Cole', () => {
  beforeEach(() => __reset());
  function setup() {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'López' }, { firstName: 'Luis', lastName: 'Pérez' }]);
    const [ana, luis] = live(getDoc().students).sort((a, b) => a.order - b.order);
    transact('u', (tx) => tx.patch('students', ana.id, { gameUser: 'luna-4827 ' }));
    return { g, ana, luis };
  }

  it('resumen: flojos y fuertes con 10 preguntas o más', () => {
    const s = gameSummary({ gameStats: stats } as any)!;
    expect(s.total).toBe(29);
    expect(s.weak.map((t) => t.topic)).toEqual(['Restar llevando']); // Sílabas tiene pocas preguntas
    expect(s.strong.map((t) => t.topic)).toEqual(['Sumar']);
  });

  it('une por código (sin mayúsculas ni espacios) y avisa de los desconocidos', () => {
    const { g, ana } = setup();
    const r = applyGameRows(getDoc(), [{ code: 'LUNA-4827', stats }, { code: 'SOL-1111', nick: 'Rayo', stats }]);
    expect(r.matched.map((s) => s.id)).toEqual([ana.id]);
    expect(r.unknown).toEqual(['SOL-1111 (Rayo)']);
    const f = factsOf(getDoc(), g, 'T2', ana.id, '2027-02-01');
    expect(f.game).toEqual(['restar llevando (Matemáticas, 33 %)']);
    expect(compose(getDoc(), f, ['justo']).family).toContain('puede repasar restar llevando (Matemáticas)');
  });

  it('orden «juego» pegada desde el panel del juego', () => {
    const { ana } = setup();
    const r = applyAcciones([{ tipo: 'juego', alumnos: [{ codigo: 'LUNA-4827', apodo: 'Ani', stats }] }], 'j1');
    expect(r.hecho[0]).toMatch(/1 alumno/);
    expect(getDoc().students[ana.id].gameStats).toBeTruthy();
  });

  it('trae los datos directamente del juego con la clave', async () => {
    const { ana } = setup();
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: true, alumnos: [{ code: 'LUNA-4827', nick: 'Ani', stats }] }), { status: 200 }));
    vi.stubGlobal('fetch', f);
    const r = await fetchGame(getDoc(), { url: 'https://juego.example/', key: 'k' });
    expect((f.mock.calls[0] as any)[0]).toBe('https://juego.example/api/teacher?export=1');
    expect(r.matched).toHaveLength(1);
    expect(getDoc().students[ana.id].gameAt).toBeTruthy();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    await expect(fetchGame(getDoc(), { url: 'https://juego.example', key: 'mala' })).rejects.toThrow(/clave/);
    vi.unstubAllGlobals();
  });
});

describe('códigos del juego en las fichas', () => {
  beforeEach(() => __reset());
  it('lee la hoja de códigos (en una línea, en dos o en CSV) y los pone en las fichas', async () => {
    const { parseCodeList, assignGameCodes } = await import('./game');
    const l = parseCodeList('Nº Alumno Código\n1 Alcina Ramirez, Diego HADA-4529\n7\nHaroun , Anuar\nPINO-4902\n"de la Rosa Panadero, Sara";TUCAN-7971\nAventura en el Cole · calm-wind-ff4a.profe20.workers.dev\nAlcina Ramirez, Diego\nHADA-4529');
    expect(l).toEqual([
      { name: 'Alcina Ramirez, Diego', code: 'HADA-4529' },
      { name: 'Haroun, Anuar', code: 'PINO-4902' },
      { name: 'de la Rosa Panadero, Sara', code: 'TUCAN-7971' },
    ]);
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Diego', lastName: 'Alcina Ramírez' }, { firstName: 'Anuar', lastName: 'Haroun' }]);
    const r = assignGameCodes(getDoc(), l, g);
    expect(r.set).toHaveLength(2);
    expect(r.missing).toEqual(['de la Rosa Panadero, Sara (TUCAN-7971)']);
    expect(live(getDoc().students).find((s) => s.firstName === 'Diego')!.gameUser).toBe('HADA-4529');
    const r2 = applyAcciones([{ tipo: 'juego', grupo: '3.º A', codigos: [{ alumno: 'Anuar Haroun', codigo: 'pino-4902' }] }], 'c1');
    expect(r2.hecho[0]).toMatch(/0 puestos, 1 ya estaban/);
  });
  it('cambia los nombres para que queden como en la lista (por código o por nombre parecido)', async () => {
    const { parseCodeList, assignGameCodes } = await import('./game');
    const g = createGroup('3.º B');
    addStudents(g, [
      { firstName: 'Angel', lastName: 'Silvas' },
      { firstName: 'Keyla', lastName: 'Evangelista' },
      { firstName: 'Mireya', lastName: 'Casero Luque' },
    ]);
    const angel = live(getDoc().students).find((s) => s.firstName === 'Angel')!;
    transact('t', (tx) => tx.patch('students', angel.id, { gameUser: 'UVA-8071', lastName: 'Otro' }));
    const l = parseCodeList('Silvas Miranda, Angel Noé\tUVA-8071\nEvangelista Loylo, Keyla Sara\tDUENDE-7038\nCasero Luque, Mireya\tBRUJULA-8679\nRegui , Zahrae\tHADA-2796');
    const r = assignGameCodes(getDoc(), l, g, true);
    expect(r.renamed).toHaveLength(2);
    expect(r.missing).toEqual(['Regui, Zahrae (HADA-2796)']);
    const st = live(getDoc().students).filter((s) => s.groupId === g);
    expect(st.map((s) => `${s.lastName}, ${s.firstName}`).sort()).toEqual(['Casero Luque, Mireya', 'Evangelista Loylo, Keyla Sara', 'Silvas Miranda, Angel Noé']);
  });
});
