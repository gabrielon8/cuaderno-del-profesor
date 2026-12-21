import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, setGrade } from '../model/actions';
import { live } from '../model/grading';
import { __reset, getDoc } from '../model/store';
import { emptyDoc } from '../model/types';
import { CLAUDE_FOLDER, type DriveApi, type DriveFile } from './drive';
import { syncOnce } from './sync';

/** Drive falso en memoria. */
function fakeDrive() {
  let n = 0;
  const files = new Map<string, DriveFile & { parent?: string; folder?: boolean; mine?: boolean; data?: unknown }>();
  let clock = 1000;
  const api: DriveApi = {
    async findFolder(name, mine) {
      return [...files.values()].find((f) => f.folder && f.name === name && (!mine || f.mine)) ?? null;
    },
    async createFolder(name, parentId) {
      const f = { id: `f${++n}`, name, parent: parentId, folder: true, mine: true };
      files.set(f.id, f); return f;
    },
    async findFile(name, parentId) { return [...files.values()].find((f) => f.name === name && f.parent === parentId) ?? null; },
    async listFiles(parentId) { return [...files.values()].filter((f) => f.parent === parentId); },
    async readJson(id) { return structuredClone(files.get(id)!.data); },
    async createJson(name, parentId, data) {
      const f = { id: `f${++n}`, name, parent: parentId, data: structuredClone(data), modifiedTime: String(clock++), mine: true };
      files.set(f.id, f); return f;
    },
    async updateJson(id, data) { const f = files.get(id)!; f.data = structuredClone(data); f.modifiedTime = String(clock++); },
    async remove(id) { files.delete(id); },
  };
  return { api, files };
}

describe('sincronización con Drive', () => {
  it('dos dispositivos, cambios de Claude y copias diarias', async () => {
    const { api, files } = fakeDrive();

    // Dispositivo A: crea el cuaderno y sincroniza.
    __reset();
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'López' }]);
    const nb = createNotebook(g, 'Inglés');
    const term = live(getDoc().terms).find((t) => t.notebookId === nb && t.order === 0)!;
    const col = addNode(term.id, null, 'column', 'Examen');
    const ana = live(getDoc().students)[0];
    setGrade(col, ana.id, 7);
    const a1 = await syncOnce(api, {}, '2026-12-16');
    const metaA = a1.meta;

    // Dispositivo B (vacío) se conecta y recibe todo.
    __reset(emptyDoc());
    const b1 = await syncOnce(api, {}, '2026-12-16');
    expect(b1.changed).toBe(true);
    expect(getDoc().grades[`${col}|${ana.id}`].value).toBe(7);
    setGrade(col, ana.id, 9);
    await syncOnce(api, b1.meta, '2026-12-16');

    // Claude deja un archivo de cambios en su carpeta (crea una columna).
    const claudeFolder = await api.createFolder(CLAUDE_FOLDER);
    files.get(claudeFolder.id)!.mine = false;
    const now = Date.now() + 10_000;
    await api.createJson('cambios-2026-12-16.json', claudeFolder.id, {
      schema: 'cuaderno-del-profesor/v1',
      nodes: { n_claude: { id: 'n_claude', termId: term.id, parentId: null, kind: 'column', name: 'Speaking', weight: 1, order: 9, type: 'number', max: 10, _ts: now, _dev: 'claude' } },
    });

    // Vuelve el dispositivo A con su estado antiguo: recibe la nota de B y la columna de Claude.
    __reset(emptyDoc());
    const a2 = await syncOnce(api, metaA, '2026-12-17');
    expect(getDoc().grades[`${col}|${ana.id}`].value).toBe(9);
    expect(getDoc().nodes.n_claude.name).toBe('Speaking');
    expect(a2.claudeApplied).toBe(1);
    // El archivo de Claude no se vuelve a aplicar.
    const a3 = await syncOnce(api, a2.meta, '2026-12-17');
    expect(a3.claudeApplied).toBe(0);
    // Un dispositivo nuevo (la app nativa, otro móvil…) tampoco lo repite: lo aplicado va en el cuaderno.
    __reset(emptyDoc());
    const c1 = await syncOnce(api, {}, '2026-12-17');
    expect(c1.claudeApplied).toBe(0);
    expect(getDoc().nodes.n_claude.name).toBe('Speaking');
    // Y uno nuevo que llega a un cuaderno antiguo, sin esa lista, da por aplicadas las órdenes que ya había.
    const main = [...files.values()].find((f) => f.name === 'cuaderno.json')!;
    delete (main.data as any).settings.claude;
    __reset(emptyDoc());
    const c2 = await syncOnce(api, {}, '2026-12-17');
    expect(c2.claudeApplied).toBe(0);

    // Hay una copia por día.
    const backups = [...files.values()].filter((f) => /^cuaderno-\d/.test(f.name)).map((f) => f.name).sort();
    expect(backups).toEqual(['cuaderno-2026-12-16.json', 'cuaderno-2026-12-17.json']);
    // Y un único cuaderno.json.
    expect([...files.values()].filter((f) => f.name === 'cuaderno.json')).toHaveLength(1);
  });

  it('guarda solo las 30 últimas copias', async () => {
    const { api, files } = fakeDrive();
    __reset();
    createGroup('3.º A');
    let meta = {};
    for (let d = 1; d <= 33; d++) meta = (await syncOnce(api, meta, `2026-01-${String(d).padStart(2, '0')}`)).meta;
    const names = [...files.values()].filter((f) => /^cuaderno-\d/.test(f.name)).map((f) => f.name).sort();
    expect(names).toHaveLength(30);
    expect(names[0]).toBe('cuaderno-2026-01-04.json');
  });
});
