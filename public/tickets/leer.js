// Entiende el texto de un ticket con reglas (cuando no hay clave de Gemini). Sin dependencias.
export const CATS = ['Electrodomésticos', 'Tecnología', 'Alimentación', 'Ropa y calzado', 'Hogar y muebles', 'Bricolaje y jardín', 'Farmacia y salud', 'Coche y transporte', 'Gasolina', 'Restaurantes', 'Deporte', 'Libros y material escolar', 'Ocio y viajes', 'Regalos y juguetes', 'Mascotas', 'Suministros y recibos', 'Seguros e impuestos', 'Reparaciones y servicios', 'Otros'];
export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Productos: palabra que se busca (sin acentos) → [nombre, categoría, meses de garantía, otras palabras]. */
const PROD = [
  ['lavavajillas|lavaplatos', 'Lavavajillas', 0, 36, 'lavaplatos'], ['lavadora|lavasecadora', 'Lavadora', 0, 36, 'lavar ropa'], ['secadora', 'Secadora', 0, 36, 'secar ropa'],
  ['frigorifico|nevera|combi', 'Frigorífico', 0, 36, 'nevera'], ['congelador', 'Congelador', 0, 36, ''], ['microondas', 'Microondas', 0, 36, ''], ['horno', 'Horno', 0, 36, ''],
  ['vitroceramica|placa induccion', 'Placa de cocina', 0, 36, 'vitrocerámica, inducción'], ['aspirador|aspiradora', 'Aspirador', 0, 36, 'aspiradora'], ['cafetera', 'Cafetera', 0, 36, 'café'],
  ['freidora|airfryer', 'Freidora', 0, 36, 'freidora de aire'], ['aire acondicionado', 'Aire acondicionado', 0, 36, 'clima'], ['ventilador', 'Ventilador', 0, 36, ''], ['batidora', 'Batidora', 0, 36, ''], ['plancha', 'Plancha', 0, 36, ''], ['termo electrico|calentador|caldera', 'Calentador', 0, 36, 'agua caliente, caldera'],
  ['televisor|smart tv|television', 'Televisor', 1, 36, 'tele, televisión'], ['portatil|laptop|notebook', 'Ordenador portátil', 1, 36, 'ordenador'], ['iphone|smartphone|telefono movil|galaxy s\\d+', 'Teléfono móvil', 1, 36, 'móvil'], ['tablet|ipad', 'Tablet', 1, 36, ''], ['auriculares|airpods', 'Auriculares', 1, 36, 'cascos'], ['impresora', 'Impresora', 1, 36, ''], ['monitor', 'Monitor', 1, 36, 'pantalla'], ['altavoz', 'Altavoz', 1, 36, ''], ['smartwatch|garmin', 'Reloj deportivo', 1, 36, 'reloj'], ['disco duro|ssd|pendrive', 'Memoria', 1, 36, 'disco'],
  ['zapatillas|deportivas', 'Zapatillas', 3, 36, 'calzado'], ['zapatos|botas|sandalias', 'Zapatos', 3, 36, 'calzado'], ['pantalon|vaquero', 'Pantalón', 3, 36, 'ropa'], ['camiseta|camisa|sudadera|jersey|chaqueta|abrigo|vestido', 'Ropa', 3, 36, 'ropa'],
  ['sofa', 'Sofá', 4, 36, ''], ['colchon', 'Colchón', 4, 36, 'cama'], ['estanteria', 'Estantería', 4, 36, ''], ['armario', 'Armario', 4, 36, ''], ['escritorio', 'Escritorio', 4, 36, 'mesa'], ['lampara', 'Lámpara', 4, 36, 'luz'], ['sillas?', 'Silla', 4, 36, ''],
  ['taladro|atornillador', 'Taladro', 5, 36, 'herramienta'], ['pintura', 'Pintura', 5, 0, ''], ['neumaticos?', 'Neumáticos', 7, 36, 'ruedas, coche'], ['bicicleta', 'Bicicleta', 10, 36, 'bici'],
  ['gasoleo|diesel|sin plomo|gasolina', 'Gasolina', 8, 0, 'combustible, repostar'], ['gafas|lentillas', 'Gafas', 6, 36, 'óptica'], ['pienso', 'Pienso', 14, 0, 'mascota'],
];
/** Tiendas: [cómo se busca, nombre, categoría habitual, nombre de la compra]. */
const TIENDAS = [
  ['mercadona', 'Mercadona', 2], ['carrefour', 'Carrefour', 2], ['lidl', 'Lidl', 2], ['aldi', 'Aldi', 2], ['alcampo', 'Alcampo', 2], ['ahorramas|ahorra mas', 'Ahorramas', 2], ['hipercor', 'Hipercor', 2], ['consum', 'Consum', 2], ['eroski', 'Eroski', 2], ['supermercados dia|dia retail|tiendas dia', 'Dia', 2], ['bm supermercados', 'BM', 2],
  ['media ?markt', 'MediaMarkt', 1], ['pc ?componentes', 'PcComponentes', 1], ['fnac', 'Fnac', 1], ['worten', 'Worten', 0], ['apple', 'Apple', 1], ['el corte ingles', 'El Corte Inglés', 18], ['amazon', 'Amazon', 18],
  ['ikea', 'Ikea', 4], ['leroy merlin', 'Leroy Merlin', 5], ['bricomart|obramat', 'Obramat', 5], ['bauhaus', 'Bauhaus', 5], ['bricodepot|brico depot', 'Brico Depôt', 5], ['conforama', 'Conforama', 4], ['zara home', 'Zara Home', 4],
  ['zara', 'Zara', 3], ['h ?& ?m', 'H&M', 3], ['primark', 'Primark', 3], ['mango', 'Mango', 3], ['pull ?& ?bear', 'Pull&Bear', 3], ['bershka', 'Bershka', 3], ['cortefiel', 'Cortefiel', 3], ['decathlon', 'Decathlon', 10], ['sprinter', 'Sprinter', 10],
  ['repsol', 'Repsol', 8], ['cepsa|moeve', 'Moeve', 8], ['galp', 'Galp', 8], ['ballenoil', 'Ballenoil', 8], ['plenoil', 'Plenoil', 8], ['farmacia', 'Farmacia', 6], ['norauto', 'Norauto', 7], ['midas', 'Midas', 7], ['kiwoko', 'Kiwoko', 14], ['tiendanimal', 'Tiendanimal', 14],
  ['mcdonald', "McDonald's", 9], ['burger king', 'Burger King', 9], ['restaurante|cafeteria|cerveceria', '', 9], ['casa del libro', 'Casa del Libro', 11], ['papeleria|libreria', '', 11], ['juguettos|toys', '', 13], ['renfe', 'Renfe', 7], ['iberdrola', 'Iberdrola', 15], ['endesa', 'Endesa', 15], ['naturgy', 'Naturgy', 15], ['canal de isabel', 'Canal de Isabel II', 15], ['movistar', 'Movistar', 15], ['vodafone', 'Vodafone', 15], ['orange', 'Orange', 15], ['mapfre', 'Mapfre', 16], ['agencia tributaria', 'Agencia Tributaria', 16],
];
const COMPRA = ['Electrodoméstico', 'Compra de tecnología', 'Compra de alimentación', 'Ropa', 'Compra para casa', 'Compra de bricolaje', 'Farmacia', 'Transporte', 'Gasolina', 'Comida fuera', 'Compra de deporte', 'Libros y papelería', 'Ocio', 'Regalo', 'Compra de mascotas', 'Recibo', 'Seguro o impuesto', 'Servicio', 'Compra'];
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const hay = (t, p) => new RegExp('(^|[^a-z0-9])(' + p + ')(?=$|[^a-z0-9])').exec(t);

function fecha(t, hoy) {
  const p2 = n => String(n).padStart(2, '0'), out = [];
  const pon = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; const x = new Date(y, m - 1, +d); if (y > 1999 && x.getMonth() === m - 1 && x.getDate() === +d) { const s = `${y}-${p2(m)}-${p2(d)}`; if (s <= hoy) out.push(s); } };
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?!\d)/g)) pon(m[3], m[2], m[1]);
  for (const m of t.matchAll(/(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/g)) pon(m[1], m[2], m[3]);
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})[ \-]+(?:de )?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?[ \-]+(?:de |del )?(\d{4})/g)) pon(m[3], MES.indexOf(m[2]) + 1, m[1]);
  return out[0] || null;
}
const IMP = /(?<![\d,.])(\d{1,3}(?:[. ]\d{3})+|\d+)[,.](\d{2})(?![\d,.]*\d|\s*%)/g;
const importes = l => [...l.matchAll(IMP)].map(m => +(m[1].replace(/[. ]/g, '') + '.' + m[2]));
function total(lineas) {
  let mejor = null, nota = 0;
  lineas.forEach((l, i) => {
    if (!/total|importe|a pagar/.test(l) || /sub ?total|total (iva|base|articulos|dto|descuento|ahorr)|base imponible|entregado|cambio/.test(l)) return;
    let v = importes(l);
    for (let k = 1; !v.length && k < 4 && lineas[i + k]; k++) v = importes(lineas[i + k]);
    if (!v.length) return;
    const n = /total (a pagar|factura|compra|eur|€)|a pagar/.test(l) ? 3 : /total/.test(l) ? 2 : 1;
    if (n > nota || (n === nota && v.at(-1) > mejor)) { nota = n; mejor = v.at(-1); }
  });
  return mejor;
}

/** Devuelve el mismo objeto que se le pide a Gemini. */
export function leerTexto(texto, hoy) {
  const lineas = String(texto).split(/\r?\n/).map(l => l.trim()).filter(l => /[\p{L}\d]/u.test(l));
  const t = norm(lineas.join('\n')), ln = lineas.map(norm);
  if (t.replace(/[^a-z0-9]/g, '').length < 8) return { tipo: 'producto', producto: '', etiquetas: [], categoria: 'Otros', seguro: false, duda: 'No hay texto en la foto. Escribe qué es, o activa el lector inteligente en Ajustes.' };
  const ti = TIENDAS.map(x => ({ x, m: hay(t, x[0]) })).filter(r => r.m).sort((a, b) => a.m.index - b.m.index)[0]?.x;
  // En un supermercado, «plancha» puede ser comida: solo vale lo que más cuesta.
  const comida = ti && [2, 9].includes(ti[2]);
  const pr = PROD.map(x => ({ x, m: hay(t, x[0]) })).filter(r => r.m && !comida).sort((a, b) => a.m.index - b.m.index).map(r => r.x);
  const cat = pr[0]?.[2] ?? ti?.[2] ?? 18, f = fecha(t, hoy), tot = total(ln);
  const tienda = ti?.[1] || (lineas[0] || '').slice(0, 40);
  const articulos = lineas.map((l, i) => { const v = importes(ln[i]); const n = l.replace(/[\d.,]+\s*€?/g, ' ').replace(/\s+/g, ' ').trim(); return v.length && n.length > 3 && !/total|iva|base|tarjeta|efectivo|cambio|importe|entreg|pagar|cuota/.test(ln[i]) ? { nombre: n.slice(0, 60), precio: v.at(-1) } : null; }).filter(Boolean).slice(0, 40);
  const g = /garantia[^\n]{0,30}?(\d{1,2}) ?(anos|meses)/.exec(t), d = /(?:devoluci|cambios)[^\n]{0,60}?(\d{1,3}) ?dias/.exec(t);
  let dev = null; if (d && f) { const [y, m, dd] = f.split('-').map(Number), x = new Date(y, m - 1, dd + +d[1]); dev = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
  const falta = [!pr.length && (!ti || cat === 18) && 'qué es', !f && 'la fecha', tot == null && 'el total'].filter(Boolean);
  return {
    tipo: /factura/.test(t) ? 'factura' : 'ticket', producto: pr[0]?.[1] || COMPRA[cat],
    etiquetas: [...new Set(pr.slice(0, 5).flatMap(p => [p[1], ...p[4].split(', ')]).concat(COMPRA[cat]).filter(Boolean))],
    categoria: CATS[cat], tienda, fecha: f, total: tot, moneda: 'EUR', iva: null,
    numero: /(?:factura|ticket|fra)[^\n\d]{0,20}([a-z]{0,4}[-\/]?\d[\w\-\/]{3,})/.exec(t)?.[1]?.toUpperCase() || '',
    articulos, garantiaMeses: g ? +g[1] * (g[2] === 'anos' ? 12 : 1) : pr[0]?.[3] ?? 0, garantiaImpresa: !!g, devolucionHasta: dev,
    seguro: !falta.length, duda: falta.length ? 'No estoy seguro de ' + falta.join(', ').replace(/, ([^,]*)$/, ' ni de $1') + '. Compruébalo.' : '',
  };
}
