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
    const l = parseCodeList('Nº Alumno Código\n1 Almagro Ruiz, Dario HADA-1001\n7\nHamid , Adil\nPINO-1002\n"de la Riva Pastor, Sonia";TUCAN-1003\nAventura en el Cole · juego.ejemplo.dev\nAlmagro Ruiz, Dario\nHADA-1001');
    expect(l).toEqual([
      { name: 'Almagro Ruiz, Dario', code: 'HADA-1001' },
      { name: 'Hamid, Adil', code: 'PINO-1002' },
      { name: 'de la Riva Pastor, Sonia', code: 'TUCAN-1003' },
    ]);
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Dario', lastName: 'Almagro Ruíz' }, { firstName: 'Adil', lastName: 'Hamid' }]);
    const r = assignGameCodes(getDoc(), l, g);
    expect(r.set).toHaveLength(2);
    expect(r.missing).toEqual(['de la Riva Pastor, Sonia (TUCAN-1003)']);
    expect(live(getDoc().students).find((s) => s.firstName === 'Dario')!.gameUser).toBe('HADA-1001');
    const r2 = applyAcciones([{ tipo: 'juego', grupo: '3.º A', codigos: [{ alumno: 'Adil Hamid', codigo: 'pino-1002' }] }], 'c1');
    expect(r2.hecho[0]).toMatch(/0 puestos, 1 ya estaban/);
  });
  it('cambia los nombres para que queden como en la lista (por código o por nombre parecido)', async () => {
    const { parseCodeList, assignGameCodes } = await import('./game');
    const g = createGroup('3.º B');
    addStudents(g, [
      { firstName: 'Andres', lastName: 'Soler' },
      { firstName: 'Karen', lastName: 'Espinosa' },
      { firstName: 'Marina', lastName: 'Cano Lozano' },
    ]);
    const angel = live(getDoc().students).find((s) => s.firstName === 'Andres')!;
    transact('t', (tx) => tx.patch('students', angel.id, { gameUser: 'UVA-1004', lastName: 'Otro' }));
    const l = parseCodeList('Soler Mora, Andres Nil\tUVA-1004\nEspinosa Luna, Karen Sonia\tDUENDE-1005\nCano Lozano, Marina\tBRUJULA-1006\nReina , Zoe\tHADA-1007');
    const r = assignGameCodes(getDoc(), l, g, true);
    expect(r.renamed).toHaveLength(2);
    expect(r.missing).toEqual(['Reina, Zoe (HADA-1007)']);
    const st = live(getDoc().students).filter((s) => s.groupId === g);
    expect(st.map((s) => `${s.lastName}, ${s.firstName}`).sort()).toEqual(['Cano Lozano, Marina', 'Espinosa Luna, Karen Sonia', 'Soler Mora, Andres Nil']);
  });
});

describe('panel del juego', () => {
  it('lleva al panel del profe, sin la clave', async () => {
    const { gamePanelUrl } = await import('./game');
    expect(gamePanelUrl('https://juego.ejemplo.dev/')).toBe('https://juego.ejemplo.dev/profe.html');
    expect(gamePanelUrl(' https://juego.ejemplo.dev/profe.html ')).toBe('https://juego.ejemplo.dev/profe.html');
  });
});

describe('códigos cambiados en el juego', () => {
  it('pone el nuevo en la ficha que tenía el antiguo', () => {
    __reset(); const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'Uno', gameUser: 'LUNA-1001' }, { firstName: 'Luis', lastName: 'Dos', gameUser: 'SOL-1002' }] as any);
    for (const [n, c] of [['Ana', 'LUNA-1001'], ['Luis', 'SOL-1002']]) transact('x', (tx) => tx.patch('students', live(getDoc().students).find((s) => s.firstName === n)!.id, { gameUser: c }));
    const o = { tipo: 'juego', cambios: [{ de: 'luna-1001', a: 'FARO-2001' }, { de: 'MAR-9999', a: 'OSO-2002' }] } as any;
    const r = applyAcciones([o], 'cc1');
    expect(live(getDoc().students).map((s) => s.gameUser).sort()).toEqual(['FARO-2001', 'SOL-1002']);
    expect(r.problemas.join()).toMatch(/MAR-9999/);
    expect(applyAcciones([o], 'cc2').hecho.join()).toMatch(/0 cambiados, 1 ya estaban/);
  });
});
