import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { bundlePdf, printHints } from './printBundle';

const pdf = async (n: number) => {
  const d = await PDFDocument.create();
  for (let i = 0; i < n; i++) d.addPage([595, 842]).drawText('x'.repeat(2000), { size: 8 });
  return new Blob([await d.save() as BlobPart], { type: 'application/pdf' });
};

describe('📥 descargar todo junto', () => {
  it('lee las copias y las caras del título', () => {
    expect(printHints('Hoja resumen (23 copias, a doble cara)')).toEqual({ copies: 23, oneSided: false });
    expect(printHints('Preguntas 7 y 8 (12 folios a una cara, cortar por la mitad)')).toEqual({ copies: 12, oneSided: true });
    expect(printHints('Tarjetas (pág. 1 a 3: 6 copias a una cara; pág. 4: 1 copia para ti)')).toEqual({ copies: 6, oneSided: true });
    expect(printHints('Tutoría con Ana')).toEqual({ copies: 1, oneSided: false });
  });
  it('a doble cara, cada copia empieza en folio nuevo y lo de una cara lleva el reverso en blanco', async () => {
    const parts = [
      { title: 'a', blob: await pdf(2), copies: 3 }, // 3 folios
      { title: 'b', blob: await pdf(3), copies: 1 }, // 2 folios
      { title: 'c', blob: await pdf(2), copies: 2, oneSided: true }, // 4 folios
      { title: 'word', blob: new Blob(['hola']), copies: 1 },
    ];
    const r = await bundlePdf(parts, true);
    expect(r).toMatchObject({ pages: 18, sheets: 9, failed: ['word'] });
    expect((await PDFDocument.load(await r.blob.arrayBuffer())).getPageCount()).toBe(18);
    expect((await bundlePdf(parts, false)).pages).toBe(6 + 3 + 4);
  });
  it('muchas copias no multiplican el tamaño', async () => {
    const one = await pdf(1);
    const many = await bundlePdf([{ title: 'a', blob: one, copies: 100 }], false);
    expect(many.pages).toBe(100);
    expect(many.blob.size).toBeLessThan(one.size + 100 * 200);
  });
});
