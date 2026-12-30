import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAcciones } from './claudeActions';
import { fileName } from './files';
import { live } from './grading';
import { cleanFolder, host, inFolder, newResourceId, resourceFolders, resourceIdOf, saveResource, searchResources, sessionLinkFor, sessionsUsing } from './resources';
import { __reset, getDoc, transact } from './store';

describe('recursos', () => {
  beforeEach(() => __reset());
  it('busca sin tildes en título, notas, etiquetas y sitio', () => {
    saveResource({ id: newResourceId(), folder: 'Matemáticas', title: 'Tablas de multiplicar', url: 'https://wordwall.net/x', tags: ['repaso'] });
    saveResource({ id: newResourceId(), folder: 'Imprimir', title: 'Ficha de comprensión', fileId: 'f_1.pdf', fileName: 'ficha.pdf', size: 1000, notes: 'Hacer 25 copias' });
    const d = getDoc();
    expect(searchResources(d, 'wordwall').map((r) => r.title)).toEqual(['Tablas de multiplicar']);
    expect(searchResources(d, 'COPIAS')).toHaveLength(1);
    expect(searchResources(d, '', 'Imprimir')).toHaveLength(1);
    expect(resourceFolders(d)).toContain('Compensatoria');
    expect(host('https://www.youtube.com/watch?v=1')).toBe('youtube.com');
  });
  it('en una sesión: enlace normal o «recurso:» para archivos, y se ve dónde se usa', () => {
    const id = newResourceId();
    saveResource({ id, folder: 'Imprimir', title: 'Ficha', fileId: 'f_2.pdf', fileName: 'f.pdf' });
    const r = getDoc().resources[id];
    const l = sessionLinkFor(r);
    expect(resourceIdOf(l)).toBe(id);
    transact('s', (tx) => tx.put('sessions', { id: 's1', date: '2027-10-01', periodId: 'p1', links: [l] } as any));
    expect(sessionsUsing(getDoc(), r)).toHaveLength(1);
  });
  it('carpetas dentro de carpetas', () => {
    saveResource({ id: 'a', folder: 'Sociales/Tema 10', title: 'A', url: 'https://a.es' });
    saveResource({ id: 'b', folder: 'Sociales/Tema 3 (Anaya)', title: 'B', url: 'https://b.es' });
    const fs = resourceFolders(getDoc(), ['Nueva/Dentro']);
    const i = fs.indexOf('Sociales');
    expect(fs.slice(i, i + 4)).toEqual(['Sociales', 'Sociales/Tema 3 (Anaya)', 'Sociales/Tema 10', 'Naturales']);
    expect(fs.slice(-2)).toEqual(['Nueva', 'Nueva/Dentro']);
    expect(inFolder(getDoc().resources.a, 'Sociales')).toBe(true);
    expect(inFolder(getDoc().resources.a, 'Sociales/Tema 1')).toBe(false);
    expect(cleanFolder(' Sociales / Tema 3 /')).toBe('Sociales/Tema 3');
  });
  it('nombres de archivo en Drive: fotos .jpg, el resto con su extensión', () => {
    expect(fileName('f_abc')).toBe('f_abc.jpg');
    expect(fileName('f_abc.pdf')).toBe('f_abc.pdf');
  });
  it('orden de Claude: guardar un enlace', () => {
    const r = applyAcciones([{ tipo: 'recurso', titulo: 'Vídeo de las fracciones', enlace: 'youtube.com/watch?v=1', carpeta: 'Matemáticas', etiquetas: ['Tema 5'] }], 'k');
    expect(r.problemas).toEqual([]);
    expect(live(getDoc().resources)[0]).toMatchObject({ folder: 'Matemáticas', tags: ['tema 5'], url: 'https://youtube.com/watch?v=1' });
  });
});

describe('Recurso de Claude con archivo', () => {
  it('guarda un archivo subido a Drive como recurso', async () => {
    const { applyAcciones } = await import('./claudeActions');
    const { getDoc } = await import('./store');
    const r = applyAcciones([{ tipo: 'recurso', titulo: 'Acta', archivo: 'f_acta1.docx', nombreArchivo: 'Acta.docx', carpeta: 'Juntas' } as any], 'testarch');
    expect(r.problemas).toEqual([]);
    const res = getDoc().resources['res_c_testarch_0'];
    expect(res.fileId).toBe('f_acta1.docx');
    expect(res.url).toBeUndefined();
    const bad = applyAcciones([{ tipo: 'recurso', titulo: 'X', archivo: '../x' } as any], 'testbad');
    expect(bad.problemas.length).toBe(1);
  });
});
