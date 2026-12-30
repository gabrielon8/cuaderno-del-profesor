// «📥 Descargar todo junto»: une en un solo PDF lo que hay en «🖨 Imprimir», con las copias de cada documento.
import type { PDFDocument, PDFPage } from 'pdf-lib';

export interface BundlePart {
  title: string;
  blob: Blob;
  copies: number;
  /** A una cara: con impresora a doble cara, se deja en blanco la parte de atrás de cada página. */
  oneSided?: boolean;
}

/** Copias y caras que dice el título: «… (23 copias, a una cara)». Si no lo dice, una copia. */
export function printHints(title: string): { copies: number; oneSided: boolean } {
  const m = /(\d{1,3})\s*(?:copias?|folios?|ejemplares)/i.exec(title);
  return { copies: clampCopies(m ? Number(m[1]) : 1), oneSided: /a una (?:sola )?cara/i.test(title) };
}
export const clampCopies = (n: number) => Math.max(1, Math.min(200, Math.round(n) || 1));

const isPdf = (b: Uint8Array) => String.fromCharCode(...b.slice(0, 1024)).includes('%PDF-');

/** Las fotos se pasan a JPG (vale para PNG, WebP…) en un folio. */
async function imagePage(out: PDFDocument, blob: Blob): Promise<PDFPage> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0);
  const jpg = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('foto'))), 'image/jpeg', 0.9));
  const img = await out.embedJpg(await jpg.arrayBuffer());
  const [w, h] = img.width > img.height ? [842, 595] : [595, 842];
  const k = Math.min((w - 56) / img.width, (h - 56) / img.height);
  const page = out.addPage([w, h]);
  page.drawImage(img, { x: (w - img.width * k) / 2, y: (h - img.height * k) / 2, width: img.width * k, height: img.height * k });
  out.removePage(out.getPageCount() - 1);
  return page;
}

/**
 * Un PDF con todo seguido. Con `duplex`, cada copia empieza en un folio nuevo y lo que va a una cara lleva
 * detrás una página en blanco, para poder imprimirlo todo de una vez a doble cara.
 * Lo que no se puede unir (un Word, un PDF con contraseña) vuelve en `failed`.
 */
export async function bundlePdf(parts: BundlePart[], duplex: boolean): Promise<{ blob: Blob; pages: number; sheets: number; failed: string[] }> {
  const { PDFDocument, PDFPage } = await import('pdf-lib');
  const out = await PDFDocument.create();
  const failed: string[] = [];
  for (const part of parts) {
    let pages: PDFPage[];
    try {
      const bytes = new Uint8Array(await part.blob.arrayBuffer());
      if (isPdf(bytes)) {
        const src = await PDFDocument.load(bytes);
        pages = await out.copyPages(src, src.getPageIndices());
      } else if (part.blob.type.startsWith('image/')) pages = [await imagePage(out, part.blob)];
      else throw new Error('formato');
    } catch { failed.push(part.title); continue; }
    for (let c = 0; c < clampCopies(part.copies); c++) {
      let last: [number, number] = [595, 842];
      pages.forEach((p) => {
        // Cada copia usa el mismo contenido (solo se repite la ficha de la página): el archivo no crece.
        const node = p.node.clone(out.context);
        out.addPage(PDFPage.of(node, out.context.register(node), out));
        last = [p.getWidth(), p.getHeight()];
        if (duplex && part.oneSided) out.addPage(last);
      });
      if (duplex && out.getPageCount() % 2) out.addPage(last);
    }
  }
  const pages = out.getPageCount();
  const bytes = pages ? await out.save() : new Uint8Array();
  return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), pages, sheets: duplex ? pages / 2 : pages, failed };
}
