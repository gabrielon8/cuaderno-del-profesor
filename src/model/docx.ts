/**
 * Texto de un Word (.docx) sin librerías: un .docx es un ZIP; se busca word/document.xml en el directorio central,
 * se descomprime con DecompressionStream («deflate-raw», en todos los navegadores actuales) y se sacan los párrafos.
 * Sirve para usar como plantilla la que manda el centro por correo.
 */
export async function docxText(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(buf.buffer);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('No parece un archivo de Word (.docx).');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  for (let n = 0; n < count; n++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl));
    if (name === 'word/document.xml') {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const raw = buf.subarray(start, start + csize);
      const data = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      return xmlToText(new TextDecoder().decode(data));
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error('El Word no tiene texto.');
}

export function xmlToText(xml: string): string {
  const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return xml.split(/<\/w:p>/).map((par) => {
    let line = '';
    for (const m of par.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>|<\/w:tc>/g)) {
      if (m[1] !== undefined) line += unesc(m[1]);
      else if (m[0] === '<w:br/>') line += '\n';
      else line += '\t';
    }
    return line.replace(/\t+$/, '');
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
