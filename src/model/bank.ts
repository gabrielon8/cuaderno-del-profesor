// Extracto del banco: leer el archivo (CSV, Excel o el «.xls» que en realidad es una tabla web), clasificar cada
// gasto y guardarlo sin duplicar. Todo pasa en el dispositivo.
import { live } from './grading';
import { getDoc, transact } from './store';
import type { Doc, Expense } from './types';

export interface Movement { date: string; amount: number; text: string } // amount < 0: gasto
export type Rows = unknown[][];

export const CATS = ['Supermercado', 'Comer fuera', 'Transporte', 'Casa y recibos', 'Suscripciones', 'Compras', 'Salud y deporte', 'Ocio y viajes', 'Efectivo', 'Bizum y transferencias', 'Otros'] as const;

const RULES: [string, RegExp][] = [
  ['Efectivo', /cajero|reintegro|retirada/],
  ['Supermercado', /mercadona|carrefour|lidl|aldi|\bdia\b|ahorramas|alcampo|eroski|consum\b|supermerc|hipercor|froiz|bonarea/],
  ['Comer fuera', /restaur|\bbar\b|cafeter|mc ?donald|burger|telepizza|domino|kfc|glovo|just ?eat|uber ?eats|cerveceria|taberna|meson|pizzeria|starbucks|vips\b/],
  ['Transporte', /repsol|cepsa|galp|shell|\bbp\b|gasolin|carburant|petro|renfe|metro de|\bemt\b|cabify|uber|bolt|parking|aparcam|peaje|autopista|itv\b|taller/],
  ['Suscripciones', /netflix|spotify|disney|hbo|\bmax\.com|prime video|amazon prime|icloud|google (one|storage|play)|youtube|apple\.com|dazn|filmin|claude|anthropic|openai|patreon/],
  ['Casa y recibos', /alquiler|hipoteca|comunidad|iberdrola|endesa|naturgy|totalenergies|canal de isabel|\bagua\b|\bluz\b|\bgas\b|movistar|vodafone|orange|digi\b|masmovil|yoigo|pepephone|seguro|mapfre|mutua|allianz|recibo|ayuntamiento|leroy|ikea/],
  ['Salud y deporte', /farmacia|clinica|dental|dentista|fisio|optica|gimnasio|\bgym\b|basic.?fit|decathlon|deporte|hospital|sanitas|adeslas/],
  ['Ocio y viajes', /cine|teatro|entradas|ticketmaster|booking|airbnb|hotel|ryanair|iberia|vueling|steam|playstation|nintendo|libreria|fnac/],
  ['Compras', /amazon|zara|primark|pull ?&? ?bear|bershka|corte ingles|aliexpress|shein|temu|mediamarkt|worten|action\b|wallapop|vinted/],
  ['Bizum y transferencias', /bizum|transferencia|traspaso/],
];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Lo que identifica a un comercio: el concepto sin fechas, números ni relleno del banco. */
export const conceptKey = (text: string) => norm(text).replace(/\b(compra|pago|con|en|la|el|de|del|tarjeta|recibo|movil|adeudo|tpv|comercio)\b/g, ' ')
  .replace(/[^a-z ]+/g, ' ').replace(/\b[a-z]\b/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

export const catRules = (doc: Doc): Record<string, string> => ((doc.settings?.['gastos-cat'] as any)?.map ?? {}) as Record<string, string>;
const customCats = (doc: Doc): string[] => (doc.settings?.['gastos-cat'] as any)?.custom ?? [];

/** Las secciones de gastos: las de siempre y las que crees. */
export const categories = (doc: Doc): string[] => [...CATS.slice(0, -1), ...customCats(doc), 'Otros'];

export function addCategory(name: string): string | null {
  const n = name.trim();
  if (!n) return null;
  const same = categories(getDoc()).find((c) => norm(c) === norm(n));
  if (same) return same;
  transact(`Nueva sección de gastos «${n}»`, (tx) => tx.put('settings', { id: 'gastos-cat', map: catRules(getDoc()), custom: [...customCats(getDoc()), n] } as any));
  return n;
}

export function categoryOf(doc: Doc, e: { text: string; cat?: string }): string {
  if (e.cat) return e.cat;
  const learned = catRules(doc)[conceptKey(e.text)];
  if (learned) return learned;
  const t = norm(e.text);
  return RULES.find(([, re]) => re.test(t))?.[0] ?? 'Otros';
}

/** Cambia la categoría de un gasto y se acuerda para los del mismo comercio. */
export function setCategory(id: string, cat: string) {
  transact('Cambiar categoría del gasto', (tx) => {
    const e = tx.get('expenses', id) as Expense | undefined;
    if (!e) return;
    const key = conceptKey(e.text);
    if (key) {
      tx.put('settings', { id: 'gastos-cat', map: { ...catRules(getDoc()), [key]: cat }, custom: customCats(getDoc()) } as any);
      for (const x of live(getDoc().expenses)) if (x.cat && x.id !== id && conceptKey(x.text) === key) { const { cat: _, ...rest } = x; tx.put('expenses', rest as Expense); }
    }
    const { cat: _, ...rest } = e;
    tx.put('expenses', (key ? rest : { ...rest, cat }) as Expense);
  });
}

// ---------- Leer el archivo ----------

export function parseAmount(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '').replace(/(eur|€)/gi, '').replace(/[\s\u00a0]/g, '').replace(/−/g, '-');
  if (!/^[+-]?[\d.,]+[+-]?$/.test(s) || !/\d/.test(s)) return null;
  const neg = s.includes('-');
  s = s.replace(/[+-]/g, '');
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = s.replace(/,(?=\d{3}(\D|$).*,)/g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

export function parseDate(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let y: number, m: number, d: number;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const es = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?!\d)/);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (es) [d, m, y] = [Number(es[1]), Number(es[2]), Number(es[3])];
  else return null;
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Quita del concepto números de cuenta y de tarjeta: no hacen falta para saber en qué se gastó. */
const clean = (s: string) => s.replace(/\b[A-Z]{2}\d{2}(?: ?[0-9A-Z]{4}){3,}(?: ?[0-9A-Z]{1,4})?\b/g, '').replace(/(?:\b\d{4,6}[ -]?)?(?:[*Xx]{2,}[ -]?)+\d{2,4}|\b\d{8,}\b/g, '').replace(/\s+/g, ' ').trim();

/** Busca la fila de cabeceras y saca los movimientos. Lanza un error si no reconoce el archivo. */
export function readMovements(rows: Rows): Movement[] {
  const head = (c: unknown) => norm(String(c ?? '')).trim();
  for (let h = 0; h < Math.min(rows.length, 40); h++) {
    const cols = (rows[h] ?? []).map(head);
    const find = (re: RegExp) => cols.findIndex((c) => re.test(c));
    const date = find(/^(f\.? ?|fecha)(.*(operacion|contable))?/) >= 0 ? find(/^(f\.? ?|fecha)(.*(operacion|contable))?/) : find(/fecha/);
    const amount = find(/^(importe|cantidad|monto)/);
    const debit = find(/^(cargo|debe|gasto)/), credit = find(/^(abono|haber|ingreso)/);
    const texts = cols.map((c, i) => (/concepto|descripcion|detalle|^movimiento$|mas datos|observaciones|comercio/.test(c) ? i : -1)).filter((i) => i >= 0);
    if (date < 0 || (amount < 0 && debit < 0) || !texts.length) continue;
    const out: Movement[] = [];
    for (const r of rows.slice(h + 1)) {
      const d = parseDate(r?.[date]);
      let n = amount >= 0 ? parseAmount(r?.[amount]) : null;
      if (amount < 0) {
        const de = parseAmount(r?.[debit]), cr = credit >= 0 ? parseAmount(r?.[credit]) : null;
        n = de ? -Math.abs(de) : cr ? Math.abs(cr) : null;
      }
      const text = clean(texts.map((i) => String(r?.[i] ?? '').trim()).filter((x, i, a) => x && a.indexOf(x) === i).join(' · '));
      if (d && n) out.push({ date: d, amount: Math.round(n * 100) / 100, text: text || 'Movimiento' });
    }
    return out;
  }
  throw new Error('No reconozco las columnas. Necesito una fila con «Fecha», «Concepto» e «Importe».');
}

/** El «.xls» de algunos bancos es una página web con una tabla. */
export function htmlRows(html: string): Rows {
  const ent = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&euro;/g, '€').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&([aeiou])acute;/gi, '$1').replace(/&ntilde;/g, 'ñ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  return [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((tr) => [...tr[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => ent(c[1])));
}

// ---------- PDF ----------

export interface PdfWord { x: number; end: number; str: string }

const AMOUNT = /^[+-−]?\d{1,3}(?:\.?\d{3})*,\d{2}[-+]?(?:€|EUR)?$/;
const DAY = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/;

/** Saca los movimientos de las líneas de un extracto en PDF (fecha, concepto, importe y, si lo hay, saldo). */
export function movementsFromLines(lines: PdfWord[][], today: string): Movement[] {
  const all = lines.map((l) => l.map((w) => w.str).join(' ')).join('\n');
  const year = Number(all.match(/\b20[2-9]\d\b/)?.[0] ?? today.slice(0, 4));
  let cargo: number | undefined, abono: number | undefined;
  const found: { date: string; text: string; amount: number; signed: boolean; side?: 'c' | 'a'; saldo?: number }[] = [];
  for (const line of lines) {
    const words = line.flatMap((w) => {
      const parts = w.str.trim().split(/\s+/).filter(Boolean);
      return parts.map((str, i) => ({ str, end: w.x + ((w.end - w.x) * (i + 1)) / parts.length }));
    });
    const c = words.find((w) => /^(cargos?|debe)$/i.test(w.str)), a = words.find((w) => /^(abonos?|haber)$/i.test(w.str));
    if (c && a) { cargo = c.end; abono = a.end; continue; }
    const first = words[0]?.str.match(DAY);
    if (!first) continue;
    let y = first[3] ? Number(first[3]) : year;
    if (y < 100) y += 2000;
    let date = parseDate(`${first[1]}/${first[2]}/${y}`);
    if (!date) continue;
    if (!first[3] && Date.parse(date) > Date.parse(today) + 31 * 864e5) date = `${y - 1}${date.slice(4)}`;
    const nums: { n: number; end: number; minus: boolean }[] = [];
    const text: string[] = [];
    words.slice(1).forEach((w, i) => {
      if (AMOUNT.test(w.str)) nums.push({ n: parseAmount(w.str)!, end: w.end, minus: /[-−]/.test(w.str) });
      else if (!(i === 0 && DAY.test(w.str)) && !/^(€|EUR)$/i.test(w.str)) text.push(w.str);
    });
    if (!nums.length) continue;
    const m = nums.length > 1 ? nums[nums.length - 2] : nums[0];
    const side = cargo !== undefined && abono !== undefined ? (Math.abs(m.end - cargo) <= Math.abs(m.end - abono) ? 'c' : 'a') : undefined;
    found.push({ date, text: clean(text.join(' ')) || 'Movimiento', amount: Math.abs(m.n), signed: m.minus, side, saldo: nums.length > 1 ? nums[nums.length - 1].n : undefined });
  }
  // ¿Cuáles son gastos? Por el signo, por la columna o por cómo cambia el saldo.
  const signed = found.some((f) => f.signed);
  const diff = (i: number, j: number) => {
    const a = found[i]?.saldo, b = found[j]?.saldo;
    if (a === undefined || b === undefined) return undefined;
    return Math.abs(Math.abs(a - b) - found[i].amount) < 0.011 ? a - b : undefined;
  };
  const older = found.filter((_, i) => diff(i, i - 1) !== undefined).length >= found.filter((_, i) => diff(i, i + 1) !== undefined).length ? -1 : 1;
  return found.map((f, i) => {
    let out = true;
    if (signed) out = f.signed;
    else if (f.side) out = f.side === 'c';
    else {
      const d = diff(i, i + older);
      // Sin fila con la que comparar el saldo, se mira el concepto.
      out = d !== undefined ? d < 0 : !/nomina|abono|ingreso|devoluc|reintegro a favor|bizum de |transf\w* (recibida|de )/.test(norm(f.text));
    }
    return { date: f.date, text: f.text, amount: out ? -f.amount : f.amount };
  }).filter((m) => m.amount);
}

async function pdfLines(data: Uint8Array): Promise<PdfWord[][]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { default: worker } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  let pdf;
  try { pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise; }
  catch (e: any) { throw new Error(e?.name === 'PasswordException' ? 'El PDF tiene contraseña. Guárdalo sin ella (por ejemplo, imprimiéndolo como PDF).' : 'No he podido abrir el PDF.'); }
  const lines: PdfWord[][] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const items = ((await (await pdf.getPage(p)).getTextContent()).items as any[])
      .filter((i) => i.str?.trim()).map((i) => ({ x: i.transform[4] as number, y: i.transform[5] as number, end: i.transform[4] + i.width, str: i.str as string }))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    let y = Infinity;
    for (const i of items) {
      if (Math.abs(i.y - y) > 3) { lines.push([]); y = i.y; }
      lines[lines.length - 1].push(i);
    }
  }
  return lines.map((l) => l.sort((a, b) => a.x - b.x));
}

export async function readBankFile(file: File): Promise<Movement[]> {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0x50 && buf[1] === 0x4b) { // .xlsx
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    for (const s of await readXlsxFile(file)) {
      try { return readMovements(s.data as Rows); } catch { /* otra hoja */ }
    }
    return readMovements([]);
  }
  if (buf[0] === 0xd0 && buf[1] === 0xcf) throw new Error('Es un Excel antiguo (.xls). Ábrelo y guárdalo como .xlsx, o descárgalo del banco en CSV.');
  if (buf[0] === 0x25 && buf[1] === 0x50) {
    const list = movementsFromLines(await pdfLines(buf), new Date().toISOString().slice(0, 10));
    if (!list.length) throw new Error('No encuentro movimientos en el PDF (si es un escaneo o una foto, no se puede leer). Prueba con Excel o CSV.');
    return list;
  }
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('\ufffd')) text = new TextDecoder('windows-1252').decode(buf);
  if (/<table|<tr/i.test(text)) return readMovements(htmlRows(text));
  const { default: Papa } = await import('papaparse');
  return readMovements(Papa.parse<string[]>(text, { delimiter: text.includes(';') ? ';' : '', skipEmptyLines: true }).data);
}

// ---------- Guardar ----------

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

export interface ImportResult { added: number; repeated: number; byHand: number; income: number }

/** Guarda los gastos del extracto. No repite los ya subidos ni los que ya apuntaste a mano. */
export function importMovements(list: Movement[]): ImportResult {
  const out: ImportResult = { added: 0, repeated: 0, byHand: 0, income: 0 };
  const seen: Record<string, number> = {};
  transact('Subir extracto del banco', (tx) => {
    for (const m of list) {
      if (m.amount >= 0) { out.income++; continue; }
      const amount = -m.amount;
      const key = `${m.date}|${amount}|${norm(m.text)}`;
      seen[key] = (seen[key] ?? 0) + 1;
      const id = `ex_b_${hash(`${key}|${seen[key]}`)}`;
      if (getDoc().expenses[id]) { out.repeated++; continue; }
      // Si ya lo apuntaste a mano, se queda uno solo: el del banco, con tu nota delante.
      const hand = live(getDoc().expenses).find((x) => !x.bank && x.amount === amount && days(x.date, m.date) <= 2 && tx.get('expenses', x.id));
      const text = (hand && hand.text !== 'Gasto' ? `${hand.text} · ${m.text}` : m.text).slice(0, 120);
      tx.put('expenses', { id, date: m.date, amount, text, bank: true, ...(hand?.cat ? { cat: hand.cat } : {}) } as Expense);
      if (hand) { tx.remove('expenses', hand.id); out.byHand++; } else out.added++;
    }
  });
  return out;
}
