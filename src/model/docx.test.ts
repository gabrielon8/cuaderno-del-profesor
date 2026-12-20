import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { docxText, xmlToText } from './docx';

/** ZIP mínimo (un archivo comprimido) para probar el lector. */
function zip(name: string, text: string): Uint8Array<ArrayBuffer> {
  const data = deflateRawSync(Buffer.from(text)), n = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt16LE(n.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(8, 10); cen.writeUInt32LE(data.length, 20); cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(0, 42);
  const cdStart = 30 + n.length + data.length, cdSize = 46 + n.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(cdSize, 12); end.writeUInt32LE(cdStart, 16);
  return new Uint8Array(Buffer.concat([local, n, data, cen, n, end]));
}

describe('Word adjunto', () => {
  it('saca los párrafos y las tabulaciones', () => {
    expect(xmlToText('<w:p><w:r><w:t>A</w:t></w:r><w:r><w:tab/><w:t>B &amp; C</w:t></w:r></w:p><w:p><w:r><w:t>D</w:t></w:r></w:p>')).toBe('A\tB & C\nD');
  });
  it('lee un .docx comprimido', async () => {
    const xml = '<w:document><w:body><w:p><w:r><w:t>INFORME</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Alumno: </w:t></w:r><w:r><w:tab/><w:t>Curso:</w:t></w:r></w:p></w:body></w:document>';
    expect(await docxText(new Blob([zip('word/document.xml', xml)]))).toBe('INFORME\nAlumno: \tCurso:');
  });
});
