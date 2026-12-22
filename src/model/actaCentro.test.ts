import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { addStudents, createGroup } from './actions';
import { applyAcciones } from './claudeActions';
import { areaKey, caractOf, cellText, fillActaDocx, parseRaices } from './actaCentro';
import { __reset, getDoc } from './store';

const tc = (t: string) => `<w:tc><w:tcPr/><w:p><w:pPr><w:rPr><w:b/></w:rPr></w:pPr>${t ? `<w:r><w:t>${t}</w:t></w:r>` : ''}</w:p></w:tc>`;
const tr = (...cells: string[]) => `<w:tr>${cells.map(tc).join('')}</w:tr>`;
const XML = `<w:document><w:body><w:tbl>${tr('CURSO: 3º', 'GRUPO:', 'Nº DE ALUMNOS:', 'FECHA:')}</w:tbl><w:tbl>
${tr('CARACTERÍSTICAS', 'NÚMERO', '', 'RESULTADOS', 'IN', 'SU', 'BI', 'NT', 'SB', 'SB-M')}
${tr('ALUMNADO ACNEE', '', '', 'Ciencias de la Naturaleza', '', '', '', '', '', '')}
${tr('ALUMNADO COMPENSATORIA', '', '', 'Educación Artística: Música y danza', '', '', '', '', '', '')}
${tr('', 'Lengua Extranjera (Inglés)', '', '', '', '', '', '')}
${tr('', 'Matemáticas', '', '', '', '', '', '')}</w:tbl></w:body></w:document>`;

describe('Acta del centro', () => {
  beforeEach(() => __reset());
  it('reconoce las áreas del acta y de Raíces', () => {
    expect(areaKey('Educación Artística: Música y danza')).toBe('mus');
    expect(areaKey('Educación Artística: Educación plástica y visual')).toBe('plas');
    expect(areaKey('Educación Artística')).toBe('art');
    expect(areaKey('Lengua Extranjera (Inglés)')).toBe('in');
    expect(areaKey('Lengua Castellana y Literatura')).toBe('lc');
    expect(areaKey('LEX')).toBe('in');
    expect(areaKey('MUSD')).toBe('mus');
    expect(areaKey('CNA')).toBe('cn');
  });
  it('cuenta la tabla de Raíces (con huecos)', () => {
    const r = parseRaices('Nº\tAlumno\tCNA\tMUSD\tLEX(IN)\tMA\n1\tA, B\t6\t5\t8\t9\n2\tC, D\t4\t\t5\t7\n');
    expect(r.students).toBe(2);
    expect(r.counts.cn).toEqual([1, 0, 1, 0, 0, 0]);
    expect(r.counts.mus).toEqual([0, 1, 0, 0, 0, 0]);
    expect(r.counts.ma).toEqual([0, 0, 0, 1, 1, 0]);
  });
  it('rellena el Word sin tocar lo demás', () => {
    const bytes = zipSync({ 'word/document.xml': strToU8(XML), '[Content_Types].xml': strToU8('<x/>') });
    const r = fillActaDocx(bytes, { group: '3.º', date: '17/12/2026', students: 23, caract: { acnee: 2, comp: 9 }, areas: { cn: [2, 9, 5, 7, 0, 0], mus: [1, 4, 6, 9, 1, 0], in: [7, 5, 4, 7, 0, 0], ma: [8, 2, 1, 9, 3, 0] } });
    expect(r.areas).toEqual(['cn', 'mus', 'in', 'ma']);
    expect(r.caract).toEqual(['acnee', 'comp']);
    const xml = strFromU8(unzipSync(r.bytes)['word/document.xml']);
    const rows = [...xml.matchAll(/<w:tr>[\s\S]*?<\/w:tr>/g)].map((m) => [...m[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => cellText(c[0])));
    expect(rows[0]).toEqual(['CURSO: 3º', 'GRUPO: 3.º', 'Nº DE ALUMNOS: 23', 'FECHA: 17/12/2026']);
    expect(rows[2]).toEqual(['ALUMNADO ACNEE', '2', '', 'Ciencias de la Naturaleza', '2', '9', '5', '7', '0', '0']);
    expect(rows[3].slice(0, 2)).toEqual(['ALUMNADO COMPENSATORIA', '9']);
    expect(rows[5]).toEqual(['', 'Matemáticas', '8', '2', '1', '9', '3', '0']);
    expect(xml).toContain('<w:rPr><w:b/></w:rPr><w:t xml:space="preserve">2</w:t>'); // con el formato de la celda
  });
  it('los apoyos se ponen desde el chat y cuentan en el acta', () => {
    const g = createGroup('3.º');
    addStudents(g, [{ firstName: 'Sonia', lastName: 'Rosa' }, { firstName: 'Carlos', lastName: 'Lara' }, { firstName: 'Julieta', lastName: 'Salcedo' }] as any);
    const r = applyAcciones([
      { tipo: 'apoyos', grupo: '3.º', alumnos: ['Sonia', 'Carlos'], comp: true },
      { tipo: 'apoyos', grupo: '3.º', alumnos: ['Julieta'], refMate: true },
    ] as any, 'ap');
    expect(r.problemas).toEqual([]);
    expect(caractOf(getDoc(), g)).toMatchObject({ comp: 2, refMate: 1, acnee: 0 });
  });
});
