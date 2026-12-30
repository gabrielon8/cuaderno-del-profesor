import { colMax, columnsInOrder, courseValue, fmt, gradeId, live, numericValue, roundGrade, termValue } from './grading';
import type { Doc, Node, Notebook } from './types';
import { profileOf } from './profile';
import { isNativeApp, nativeError, nativePrint, nativeSave } from '../native';
import {
  achievementShort, areaById, competenciaGrades, competenciaOf, criteriaFor, criteriaGrades, curriculumOf, linkedColumns,
  type Curriculum,
} from './curriculum';
import {
  addDays, DAY_NAMES, dayOffNote, isDayOff, longDate, notebookAt, periodsOf, sessionAt, shortDate, slotAt, weekStart, weekday, type DiaryEntry,
} from './planner';
import {
  blockMeans, calInfo, CALS, groupSheet, juntaId, juntaRow, pct, statsOf, type Period as JPeriod,
} from './junta';

/** Mientras está activo, los PDF no se descargan: se abre directamente la ventana de imprimir (🖨 Imprimir). */
let printMode = false;
/** Hace `f` (que crea un PDF) y, en vez de descargarlo, abre la ventana de imprimir. */
export async function printing(f: () => Promise<void>) {
  printMode = true;
  try { await f(); } finally { printMode = false; }
}

/** Mientras está activo, los PDF no se descargan ni se imprimen: se recogen aquí (📥 Descargar todo junto). */
let captured: Blob[] | null = null;
/** Hace `f` (que crea PDF) y devuelve lo que habría descargado. */
export async function capturing(f: () => Promise<void>): Promise<Blob[]> {
  const mine: Blob[] = [];
  captured = mine;
  try { await f(); } finally { captured = null; }
  return mine;
}

/** ¿Puede este navegador enseñar un PDF dentro de la página? (ordenador sí; móvil Android no). */
const canShowPdf = () => typeof navigator !== 'undefined' && (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled !== false;

/**
 * Abre la ventana de imprimir del navegador con un PDF o una foto, sin descargarlo.
 * Si el navegador no sabe enseñar PDF (móvil), lo abre en otra pestaña, donde se imprime desde el menú.
 */
export function printBlob(blob: Blob, name = 'documento.pdf') {
  if (isNativeApp()) { void nativePrint(blob, name).catch(nativeError); return; }
  const url = URL.createObjectURL(blob);
  const isImg = blob.type.startsWith('image/');
  if (!isImg && !canShowPdf()) {
    const w = window.open(url, '_blank');
    if (!w) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;';
  const go = () => setTimeout(() => {
    try { f.contentWindow?.focus(); f.contentWindow?.print(); }
    catch { window.open(url, '_blank'); }
  }, 300);
  f.onload = go;
  if (isImg) f.srcdoc = `<!doctype html><html><head><style>@page{margin:10mm}html,body{margin:0;height:100%}img{max-width:100%;max-height:100%;display:block;margin:auto}</style></head><body><img src="${url}"></body></html>`;
  else f.src = url;
  document.body.appendChild(f);
  // Se quita al rato (cerrar la ventana de imprimir no avisa en todos los navegadores).
  setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 10 * 60_000);
}

export function downloadBlob(blob: Blob, name: string) {
  if (captured) { captured.push(blob); return; }
  if (isNativeApp()) {
    const pdf = blob.type === 'application/pdf' || name.endsWith('.pdf');
    void (printMode && pdf ? nativePrint(blob, name) : nativeSave(blob, name)).catch(nativeError);
    return;
  }
  if (printMode && (blob.type === 'application/pdf' || name.endsWith('.pdf'))) return printBlob(blob, name);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

/** «Tema 1 › Exámenes › Examen unidad 1» */
function pathOf(doc: Doc, n: Node): string {
  const parts = [n.name];
  let p = n.parentId ? doc.nodes[n.parentId] : undefined;
  while (p) { parts.unshift(p.name); p = p.parentId ? doc.nodes[p.parentId] : undefined; }
  return parts.join(' › ');
}

function cellText(doc: Doc, col: Node, studentId: string): string | number | null {
  const g = doc.grades[gradeId(col.id, studentId)];
  if (!g || g._del || g.value === null || g.value === '') return null;
  if (col.type === 'color') return col.options?.find((o) => o.key === g.value)?.label ?? String(g.value);
  return g.value;
}

const studentsOf = (doc: Doc, nb: Notebook) =>
  live(doc.students).filter((s) => s.groupId === nb.groupId).sort((a, b) => a.order - b.order);
const r2 = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100);
const fileBase = (doc: Doc, nb: Notebook) =>
  `${doc.groups[nb.groupId]?.name ?? 'grupo'} ${nb.subject}`.replace(/[\\/:*?"<>|.º]+/g, '').replace(/\s+/g, '_');

/** Excel con una hoja por trimestre (todas las columnas) y una hoja «Final». */
export async function exportNotebookXlsx(doc: Doc, nb: Notebook) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const terms = live(doc.terms).filter((t) => t.notebookId === nb.id).sort((a, b) => a.order - b.order);
  const students = studentsOf(doc, nb);
  const bold = (v: string) => ({ value: v, fontWeight: 'bold' as const, wrap: true });
  const val = (v: string | number | null) => (v === null ? null : typeof v === 'number' ? { value: v } : { value: v });

  const sheets = terms.map((t) => {
    const cols = columnsInOrder(doc, t.id);
    const scaled = (c: Node) => (c.type ?? 'number') === 'number' && colMax(c) !== 10;
    const header = [bold('Apellidos'), bold('Nombre'), ...cols.flatMap((c) => scaled(c)
      ? [bold(`${pathOf(doc, c)} (sobre ${fmt(colMax(c))})`), bold(`${c.name} (sobre 10)`)] : [bold(pathOf(doc, c))]),
      bold(`Nota final ${t.name}`), bold('Redondeada')];
    const data = students.map((s) => {
      const fin = termValue(doc, t.id, s.id);
      return [val(s.lastName), val(s.firstName), ...cols.flatMap((c) => scaled(c)
        ? [val(cellText(doc, c, s.id)), val(r2(numericValue(c, doc.grades[gradeId(c.id, s.id)])))] : [val(cellText(doc, c, s.id))]),
        val(r2(fin)), val(roundGrade(fin, nb.rounding))];
    });
    const width = cols.reduce((n, c) => n + (scaled(c) ? 2 : 1), 0);
    return { sheet: t.name.slice(0, 31), data: [header, ...data] as any, columns: [{ width: 22 }, { width: 14 }, ...Array.from({ length: width }, () => ({ width: 14 })), { width: 14 }, { width: 12 }] };
  });
  sheets.push({
    sheet: 'Final',
    data: [
      [bold('Apellidos'), bold('Nombre'), ...terms.map((t) => bold(t.name)), bold('Nota final curso'), bold('Redondeada')],
      ...students.map((s) => {
        const fin = courseValue(doc, nb.id, s.id);
        return [val(s.lastName), val(s.firstName), ...terms.map((t) => val(r2(termValue(doc, t.id, s.id)))), val(r2(fin)), val(roundGrade(fin, nb.rounding))];
      }),
    ] as any,
    columns: [{ width: 22 }, { width: 14 }, ...terms.map(() => ({ width: 14 })), { width: 16 }, { width: 12 }],
  });
  const blob = await writeXlsxFile(sheets as any).toBlob();
  downloadBlob(blob, `${fileBase(doc, nb)}.xlsx`);
}

/** PDF de una pestaña (o de la nota final si termId = 'final'), en horizontal. */
export async function exportPdf(doc: Doc, nb: Notebook, termId: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const students = studentsOf(doc, nb);
  const group = doc.groups[nb.groupId]?.name ?? '';
  let head: string[]; let body: string[][]; let title: string;
  if (termId === 'final') {
    const terms = live(doc.terms).filter((t) => t.notebookId === nb.id).sort((a, b) => a.order - b.order);
    title = `${group} · ${nb.subject} · Nota final del curso`;
    head = ['Alumno', ...terms.map((t) => t.name), 'Final (decimal)', 'Final'];
    body = students.map((s) => {
      const fin = courseValue(doc, nb.id, s.id);
      return [`${s.lastName}, ${s.firstName}`, ...terms.map((t) => fmt(termValue(doc, t.id, s.id))), fmt(fin), fmt(roundGrade(fin, nb.rounding))];
    });
  } else {
    const t = doc.terms[termId];
    const cols = columnsInOrder(doc, termId);
    title = `${group} · ${nb.subject} · ${t.name}`;
    head = ['Alumno', ...cols.map((c) => c.name), 'Final (decimal)', 'Final'];
    body = students.map((s) => {
      const fin = termValue(doc, termId, s.id);
      return [`${s.lastName}, ${s.firstName}`, ...cols.map((c) => {
        const g = doc.grades[gradeId(c.id, s.id)];
        if (c.type === 'icon' && g && !g._del && g.value) return c.options?.find((o) => o.key === g.value)?.label ?? '';
        const v = cellText(doc, c, s.id);
        if (typeof v === 'number' && (c.type ?? 'number') === 'number' && colMax(c) !== 10) {
          return `${fmt(v)} (${fmt(r2(numericValue(c, g)))})`;
        }
        return v === null ? '' : typeof v === 'number' ? fmt(v) : String(v);
      }), fmt(fin), fmt(roundGrade(fin, nb.rounding))];
    });
  }
  pdf.setFontSize(13);
  pdf.text(title, 12, 12);
  pdf.setFontSize(8);
  pdf.text(new Date().toLocaleDateString('es-ES'), 285, 12, { align: 'right' });
  autoTable(pdf, {
    head: [head], body, startY: 17, margin: { left: 10, right: 10 },
    styles: { fontSize: head.length > 14 ? 6.5 : 8, cellPadding: 1.2, halign: 'center' },
    headStyles: { fillColor: [31, 78, 121] },
    columnStyles: { 0: { halign: 'left', cellWidth: 45 } },
  });
  downloadBlob(pdf.output('blob'), `${fileBase(doc, nb)}_${termId === 'final' ? 'final' : doc.terms[termId].name.replace(/[^\wáéíóúñ]+/gi, '_')}.pdf`);
}

// ---------- Currículo, planificador y cuaderno de clase ----------

export async function newPdf(orientation: 'landscape' | 'portrait') {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  return { pdf: new jsPDF({ orientation, unit: 'mm', format: 'a4' }), autoTable };
}
export const HEAD = { fillColor: [31, 78, 121] as [number, number, number] };

/** Notas por competencia específica y criterio (pestaña «Competencias»). */
export async function exportCriteriaPdf(doc: Doc, nb: Notebook, cur: Curriculum, period: string) {
  const { area, level } = curriculumOf(doc, nb);
  const a = areaById(cur, area);
  if (!a || !level) return;
  const cols = linkedColumns(doc, nb.id, period);
  const used = new Set(cols.flatMap((c) => c.criteria ?? []));
  const crit = criteriaFor(cur, a.id, level).filter((c) => used.has(c.code));
  const ces = a.competencias.filter((ce) => crit.some((c) => competenciaOf(c.code) === ce.n));
  const { pdf, autoTable } = await newPdf('landscape');
  const group = doc.groups[nb.groupId]?.name ?? '';
  const when = period === 'all' ? 'Todo el curso' : doc.terms[period]?.name ?? '';
  pdf.setFontSize(13);
  pdf.text(`${group} · ${nb.subject} · Competencias específicas (${when})`, 12, 12);
  const head = ['Alumno', ...ces.flatMap((ce) => [...crit.filter((c) => competenciaOf(c.code) === ce.n).map((c) => c.code), `CE ${ce.n}`])];
  const body = studentsOf(doc, nb).map((s) => {
    const byCrit = criteriaGrades(doc, cols, s.id);
    const byCe = competenciaGrades(byCrit);
    return [`${s.lastName}, ${s.firstName}`, ...ces.flatMap((ce) => [
      ...crit.filter((c) => competenciaOf(c.code) === ce.n).map((c) => fmt(byCrit.get(c.code) ?? null)),
      `${fmt(byCe.get(ce.n) ?? null)} ${achievementShort(byCe.get(ce.n))}`.trim(),
    ])];
  });
  autoTable(pdf, {
    head: [head], body, startY: 17, margin: { left: 10, right: 10 },
    styles: { fontSize: head.length > 18 ? 6.5 : 8, cellPadding: 1.2, halign: 'center' }, headStyles: HEAD,
    columnStyles: { 0: { halign: 'left', cellWidth: 45 } },
  });
  // Leyenda con los textos.
  autoTable(pdf, {
    head: [['Código', `${a.name} · ${level}.º — competencias específicas y criterios evaluados`]],
    body: ces.flatMap((ce) => [[`CE ${ce.n}`, ce.text], ...crit.filter((c) => competenciaOf(c.code) === ce.n).map((c) => [c.code, c.text])]),
    styles: { fontSize: 7.5, cellPadding: 1 }, headStyles: HEAD, columnStyles: { 0: { cellWidth: 16, fontStyle: 'bold' } },
    margin: { left: 10, right: 10 },
  });
  pdf.setFontSize(7);
  pdf.text(cur.source, 10, pdf.internal.pageSize.getHeight() - 6);
  downloadBlob(pdf.output('blob'), `${fileBase(doc, nb)}_competencias.pdf`);
}

export const notebookLabel = (doc: Doc, id?: string) => {
  const nb = id ? doc.notebooks[id] : undefined;
  return nb && !nb._del ? `${doc.groups[nb.groupId]?.name ?? ''} · ${nb.subject}` : '';
};

/** Planificación de una semana (lunes a viernes) en horizontal. */
/** Cuadrícula de una semana (franjas × días). Con notebookId, solo esa asignatura. */
function weekBody(doc: Doc, days: string[], notebookId?: string, from?: string, to?: string) {
  return periodsOf(doc).map((p) => {
    if (p.label) return [{ content: `${p.start}–${p.end}  ${p.label}`, colSpan: 6, styles: { fillColor: [238, 243, 248], halign: 'center' } }];
    return [`${p.start}\n${p.end}`, ...days.map((d, i) => {
      if ((from && d < from) || (to && d > to)) return '';
      if (isDayOff(doc, d)) return `No lectivo${dayOffNote(doc, d) ? `: ${dayOffNote(doc, d)}` : ''}`;
      const nbId = notebookAt(doc, d, p.id);
      if (notebookId && nbId !== notebookId) return '';
      const slot = slotAt(doc, i + 1, p.id);
      const s = sessionAt(doc, d, p.id);
      const title = nbId ? notebookLabel(doc, nbId) : slot?.text ?? '';
      return [title, s?.title ? `» ${s.title}` : '', s?.plan, s?.homework ? `Deberes: ${s.homework}` : '', ...(s?.links ?? []).map((l) => `· ${l.title || l.url}`)].filter(Boolean).join('\n');
    })];
  });
}

export async function exportWeekPdf(doc: Doc, monday: string) {
  return exportPlannerPdf(doc, { from: monday, to: addDays(monday, 4), layout: 'weeks', title: 'Planificación semanal' });
}

export interface PlannerPdfOpts { from: string; to: string; layout: 'weeks' | 'list'; notebookId?: string; title?: string; includeEmpty?: boolean }

/**
 * Planificación de un periodo (semana, mes, trimestre o entre fechas):
 * una cuadrícula por semana (apaisado) o una lista por días (vertical).
 */
export async function exportPlannerPdf(doc: Doc, o: PlannerPdfOpts) {
  const nbName = o.notebookId ? notebookLabel(doc, o.notebookId) : '';
  const title = `${o.title ?? 'Planificación'}${nbName ? ` · ${nbName}` : ''} · ${shortDate(o.from)} – ${shortDate(o.to)}`;
  const file = `planificacion_${o.from}_${o.to}.pdf`;
  if (o.layout === 'weeks') {
    const { pdf, autoTable } = await newPdf('landscape');
    let first = true;
    for (let monday = weekStart(o.from); monday <= o.to; monday = addDays(monday, 7)) {
      const days = [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
      if (!first) pdf.addPage();
      first = false;
      pdf.setFontSize(12);
      pdf.text(`${title}`, 10, 10);
      pdf.setFontSize(10);
      pdf.text(`Semana del ${shortDate(days[0])} al ${shortDate(days[4])}`, 10, 15);
      autoTable(pdf, {
        head: [['', ...days.map((d, i) => `${DAY_NAMES[i]} ${shortDate(d)}`)]], body: weekBody(doc, days, o.notebookId, o.from, o.to) as any, startY: 18,
        margin: { left: 8, right: 8 }, styles: { fontSize: 8, cellPadding: 1.5, valign: 'top' }, headStyles: HEAD,
        columnStyles: { 0: { cellWidth: 14, halign: 'center' } },
      });
    }
    return downloadBlob(pdf.output('blob'), file);
  }
  const { pdf, autoTable } = await newPdf('portrait');
  pdf.setFontSize(12);
  pdf.text(title, 10, 12);
  const body: any[] = [];
  for (let d = o.from; d <= o.to; d = addDays(d, 1)) {
    if (weekday(d) > 5) continue;
    if (isDayOff(doc, d)) { body.push([{ content: `${longDate(d)} · No lectivo${dayOffNote(doc, d) ? `: ${dayOffNote(doc, d)}` : ''}`, colSpan: 5, styles: { fillColor: [245, 245, 245], fontStyle: 'italic' } }]); continue; }
    const rows = periodsOf(doc).filter((p) => !p.label).map((p) => {
      const nbId = notebookAt(doc, d, p.id);
      if (!nbId || (o.notebookId && nbId !== o.notebookId)) return null;
      const s = sessionAt(doc, d, p.id);
      if (!o.includeEmpty && !s?.title && !s?.plan && !s?.homework) return null;
      return [`${p.start}`, o.notebookId ? '' : notebookLabel(doc, nbId), s?.title ?? '', s?.plan ?? '', s?.homework ?? ''];
    }).filter(Boolean) as string[][];
    if (!rows.length) continue;
    body.push([{ content: longDate(d), colSpan: 5, styles: { fillColor: [222, 234, 246], fontStyle: 'bold' } }]);
    body.push(...rows);
  }
  autoTable(pdf, {
    head: [['Hora', o.notebookId ? '' : 'Asignatura', 'Título', 'Detalle', 'Deberes']], body, startY: 16,
    margin: { left: 8, right: 8 }, styles: { fontSize: 8, cellPadding: 1.5, valign: 'top' }, headStyles: HEAD,
    columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: o.notebookId ? 1 : 38 }, 2: { cellWidth: 35 } },
  });
  downloadBlob(pdf.output('blob'), file);
}

/** Cuaderno de clase de una asignatura: sesiones con lo planificado y lo que se hizo. */
export async function exportDiaryPdf(doc: Doc, nb: Notebook, entries: DiaryEntry[]) {
  const { pdf, autoTable } = await newPdf('portrait');
  pdf.setFontSize(13);
  pdf.text(`${notebookLabel(doc, nb.id)} · Cuaderno de clase`, 12, 12);
  const body = [...entries].reverse()
    .filter((e) => e.session && (e.session.title || e.session.plan || e.session.diary || e.session.homework))
    .map((e) => [`${longDate(e.date)}\n${e.time}`, [e.session?.title, e.session?.plan].filter(Boolean).join('\n'), e.session?.diary ?? '', e.session?.homework ?? '']);
  autoTable(pdf, {
    head: [['Sesión', 'Planificado', 'Qué se hizo', 'Deberes']], body, startY: 17,
    margin: { left: 8, right: 8 }, styles: { fontSize: 8, cellPadding: 1.5, valign: 'top' }, headStyles: HEAD,
    columnStyles: { 0: { cellWidth: 32 } },
  });
  downloadBlob(pdf.output('blob'), `${fileBase(doc, nb)}_cuaderno_de_clase.pdf`);
}

// ---------- Junta de evaluación ----------

const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];

/** Pinta «6̶ 4»: la nota real tachada en gris y la de junta en negrita (compensatoria o nota a mano). */
function drawStruck(pdf: any, cell: any, real: string, junta: string) {
  const fs = cell.styles.fontSize;
  pdf.setFontSize(fs);
  const wr = pdf.getTextWidth(real), gap = 1.5;
  pdf.setFont(undefined, 'bold');
  const wj = pdf.getTextWidth(junta);
  pdf.setFont(undefined, 'normal');
  const x0 = cell.x + (cell.width - (wr + gap + wj)) / 2;
  const y = cell.y + cell.height / 2 + fs * 0.12;
  pdf.setTextColor(140, 150, 160);
  pdf.text(real, x0, y);
  pdf.setDrawColor(140, 150, 160);
  pdf.line(x0 - 0.3, y - fs * 0.12, x0 + wr + 0.3, y - fs * 0.12);
  pdf.setTextColor(0, 0, 0);
  pdf.setFont(undefined, 'bold');
  pdf.text(junta, x0 + wr + gap, y);
  pdf.setFont(undefined, 'normal');
}
const struckOf = (g: { comp: boolean; override: boolean; rounded: number | null; junta: number | null } | null | undefined) =>
  g && g.junta !== null && (g.comp || g.override) && g.rounded !== null && g.rounded !== g.junta ? [fmt(g.rounded), fmt(g.junta)] as const : null;

/** Informe de una asignatura para la junta (decimal, redondeada, nota de junta, calificación, observaciones). */
export async function exportJuntaPdf(doc: Doc, nb: Notebook, p: JPeriod) {
  const { pdf, autoTable } = await newPdf('portrait');
  const rows = studentsOf(doc, nb).map((s) => juntaRow(doc, nb, p, s));
  const st = statsOf(rows.map((r) => r.junta));
  const W = pdf.internal.pageSize.getWidth();
  pdf.setFontSize(14);
  pdf.text(`${notebookLabel(doc, nb.id)} · ${p.label} · Junta de evaluación`, 10, 13);
  pdf.setFontSize(8);
  pdf.text(new Date().toLocaleDateString('es-ES'), W - 10, 13, { align: 'right' });
  autoTable(pdf, {
    startY: 18, margin: { left: 10, right: 10 }, headStyles: HEAD, styles: { fontSize: 8.5, halign: 'center' },
    head: [['Alumnos', 'Aprobados', 'Suspensos', ...CALS.map((c) => c.label), 'Media']],
    body: [[String(st.n), `${st.pass} (${pct(st.pass, st.graded)})`, `${st.fail} (${pct(st.fail, st.graded)})`, ...CALS.map((c) => String(st.byCal[c.k])), fmt(st.mean, 2)]],
  });
  const fails = rows.filter((r) => r.junta !== null && r.junta < 5);
  let y = (pdf as any).lastAutoTable.finalY + 5;
  if (fails.length) {
    pdf.setFontSize(9);
    const t = pdf.splitTextToSize(`Suspensos (${fails.length}): ${fails.map((r) => `${r.s.firstName} ${r.s.lastName} (${r.junta})`).join(', ')}.`, W - 20);
    pdf.text(t, 10, y);
    y += t.length * 4 + 2;
  }
  autoTable(pdf, {
    startY: y, margin: { left: 10, right: 10 }, headStyles: HEAD, styles: { fontSize: 8, cellPadding: 1.2, valign: 'middle' },
    head: [['Nº', 'Alumno', 'Decimal', 'Redondeada', 'Nota junta', 'Calificación', 'Observaciones']],
    body: rows.map((r, i) => [String(i + 1), `${r.s.lastName}, ${r.s.firstName}`, fmt(r.decimal, 2), fmt(r.rounded),
      r.junta === null ? '' : struckOf(r) ? ' ' : fmt(r.junta),
      calInfo(r.junta)?.label ?? '', [r.obs ?? (r.comp ? 'Compensatoria.' : ''), r.obs ? '' : r.comments.join('; ')].filter(Boolean).join(' ')]),
    columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 46 }, 2: { halign: 'center', cellWidth: 15 }, 3: { halign: 'center', cellWidth: 20 }, 4: { halign: 'center', cellWidth: 18 }, 5: { cellWidth: 22 } },
    didDrawCell: (d: any) => {
      const st = d.section === 'body' && d.column.index === 4 && struckOf(rows[d.row.index]);
      if (st) drawStruck(pdf, d.cell, st[0], st[1]);
    },
    didParseCell: (d: any) => {
      if (d.section === 'body' && d.column.index === 5) {
        const c = calInfo(rows[d.row.index].junta);
        if (c) { d.cell.styles.fillColor = hex(c.bg); d.cell.styles.textColor = hex(c.color); }
      }
    },
  });
  const blocks = blockMeans(doc, nb, p);
  if (blocks.length) {
    autoTable(pdf, {
      margin: { left: 10, right: 10 }, headStyles: HEAD, styles: { fontSize: 8, cellPadding: 1 },
      head: [['Bloque', 'Media del grupo']], body: blocks.map((b) => [(b.depth ? '    ' : '') + b.label, fmt(b.mean, 2)]),
      columnStyles: { 1: { halign: 'center', cellWidth: 30 } },
    });
  }
  const v = doc.juntas[juntaId(nb.id, p.key)];
  if (v && !v._del && v.text) {
    let yy = (pdf as any).lastAutoTable.finalY + 7;
    const lines = pdf.splitTextToSize(v.text, W - 20);
    if (yy + 10 > pdf.internal.pageSize.getHeight() - 10) { pdf.addPage(); yy = 15; }
    pdf.setFontSize(11); pdf.text('Valoración para la junta', 10, yy);
    pdf.setFontSize(9);
    for (const l of lines) {
      yy += 4.5;
      if (yy > pdf.internal.pageSize.getHeight() - 10) { pdf.addPage(); yy = 15; }
      pdf.text(l, 10, yy);
    }
  }
  downloadBlob(pdf.output('blob'), `${fileBase(doc, nb)}_junta_${p.key}.pdf`);
}

/** Hoja de notas del grupo con todas las asignaturas y los resúmenes. */
export async function exportGroupSheetPdf(doc: Doc, groupId: string, period: string, label: string) {
  const { pdf, autoTable } = await newPdf('landscape');
  const sh = groupSheet(doc, groupId, period);
  pdf.setFontSize(14);
  pdf.text(`${doc.groups[groupId]?.name ?? ''} · ${label} · Hoja de notas para la junta`, 10, 13);
  autoTable(pdf, {
    startY: 18, margin: { left: 10, right: 10 }, headStyles: HEAD, styles: { fontSize: 8.5, cellPadding: 1.2, halign: 'center' },
    head: [['Nº', 'Alumno', ...sh.nbs.map((n) => n.subject), 'Media', 'Susp.', 'Observaciones']],
    body: sh.rows.map((r, i) => [String(i + 1), `${r.s.lastName}, ${r.s.firstName}`,
      ...r.grades.map((g) => (g?.junta == null ? '' : struckOf(g) ? ' ' : fmt(g.junta))),
      fmt(r.mean, 2), r.grades.some((g) => g?.junta != null) ? String(r.fails) : '', r.obs ?? '']),
    columnStyles: { 0: { cellWidth: 8 }, 1: { halign: 'left', cellWidth: 55 }, [sh.nbs.length + 4]: { halign: 'left', cellWidth: 70 } },
    didParseCell: (d: any) => {
      const k = d.column.index - 2;
      if (d.section === 'body' && k >= 0 && k < sh.nbs.length) {
        const c = calInfo(sh.rows[d.row.index].grades[k]?.junta);
        if (c) d.cell.styles.fillColor = hex(c.bg);
      }
    },
    didDrawCell: (d: any) => {
      const k = d.column.index - 2;
      const st = d.section === 'body' && k >= 0 && k < sh.nbs.length && struckOf(sh.rows[d.row.index].grades[k]);
      if (st) drawStruck(pdf, d.cell, st[0], st[1]);
    },
  });
  autoTable(pdf, {
    margin: { left: 10, right: 10 }, headStyles: HEAD, styles: { fontSize: 8.5, cellPadding: 1, halign: 'center' }, tableWidth: 'wrap',
    head: [['', ...sh.nbs.map((n) => n.subject)]],
    body: [...CALS.map((c) => [c.label, ...sh.bySubject.map((st) => String(st.byCal[c.k]))]),
      ['Aprobados', ...sh.bySubject.map((st) => `${st.pass} (${pct(st.pass, st.graded)})`)],
      ['Suspensos', ...sh.bySubject.map((st) => String(st.fail))]],
    columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
  });
  autoTable(pdf, {
    margin: { left: 10, right: 10 }, headStyles: HEAD, styles: { fontSize: 8.5, cellPadding: 1 }, tableWidth: 'wrap',
    head: [['Alumnos que…', '']],
    body: [['Aprueban todo', String(sh.byFails[0])], ['Suspenden 1', String(sh.byFails[1])], ['Suspenden 2', String(sh.byFails[2])], ['Suspenden 3 o más', String(sh.byFails[3])]],
  });
  downloadBlob(pdf.output('blob'), `${(doc.groups[groupId]?.name ?? 'grupo').replace(/[\\/:*?"<>|.º]+/g, '').replace(/\s+/g, '_')}_hoja_junta_${period}.pdf`);
}

/** Ficha del alumno: notas de todas las asignaturas, asistencia, comentarios y anotaciones. */
/** Partes que se pueden meter o no en el PDF de la ficha. `sensitive`: datos personales o de salud. */
export const FICHA_PDF_PARTS = [
  { k: 'notas', label: 'Notas por asignatura y trimestre' },
  { k: 'obs', label: 'Observaciones de junta y comentarios de las notas' },
  { k: 'asist', label: 'Asistencia (resumen)' },
  { k: 'faltas', label: 'Faltas y retrasos día a día' },
  { k: 'anot', label: 'Anotaciones del día (👍 👎 familia, nota)' },
  { k: 'apuntes', label: 'Anotaciones de las carpetas en las que sale' },
  { k: 'extra', label: 'Más datos (ficha inicial, nivel de lectura…)' },
  { k: 'profes', label: 'Lo que cuentan otros profesores', sensitive: true },
  { k: 'datos', label: 'Datos personales (nacimiento, NIA, dirección, teléfonos)', sensitive: true },
  { k: 'familia', label: 'Familia, contactos y autorizados a recogerle', sensitive: true },
  { k: 'salud', label: 'Salud y alergias', sensitive: true },
  { k: 'situacion', label: 'Situación familiar', sensitive: true },
  { k: 'tut', label: 'Tutorías (resúmenes)', sensitive: true },
  { k: 'fotos', label: 'Fotos de las hojas de tutoría', sensitive: true },
] as const;
export type FichaPart = (typeof FICHA_PDF_PARTS)[number]['k'];

async function blobToImage(b: Blob): Promise<{ data: string; w: number; h: number }> {
  const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b); });
  const bm = await createImageBitmap(b);
  return { data, w: bm.width, h: bm.height };
}

export async function exportStudentPdf(doc: Doc, studentId: string, parts?: Partial<Record<FichaPart, boolean>>, getPhoto?: (id: string) => Promise<Blob | null>) {
  const on = (k: FichaPart) => (parts ? !!parts[k] : !FICHA_PDF_PARTS.find((p) => p.k === k && 'sensitive' in p));
  const { studentFile, ANNOTATION_KINDS } = await import('./student');
  const s = doc.students[studentId];
  const f = studentFile(doc, studentId);
  const { pdf, autoTable } = await newPdf('portrait');
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const opts = { margin: { left: 10, right: 10 }, headStyles: HEAD, styles: { fontSize: 8.5, cellPadding: 1.3 } };
  const dmy = (d?: string) => (d ? d.split('-').reverse().join('/') : '');
  pdf.setFontSize(14);
  pdf.text(`${s.firstName} ${s.lastName} · ${doc.groups[s.groupId]?.name ?? ''}`, 10, 13);
  pdf.setFontSize(8);
  pdf.text(new Date().toLocaleDateString('es-ES'), W - 10, 13, { align: 'right' });
  const tags = [s.dea && 'DEA', f.subjects.some((x) => x.comp) && `Compensatoria: ${f.subjects.filter((x) => x.comp).map((x) => x.nb.subject).join(', ')}`].filter(Boolean).join(' · ');
  if (tags) pdf.text(tags, 10, 18);
  let y = 21;
  const next = () => (y = (pdf as any).lastAutoTable.finalY + 4);
  const kv = (title: string, rows: [string, string | undefined][]) => {
    const body = rows.filter(([, v]) => v && v.trim()).map(([k, v]) => [k, v!]);
    if (!body.length) return;
    autoTable(pdf, { ...opts, startY: y, head: [[title, '']], body, columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold' } } });
    next();
  };
  if (on('datos')) {
    const age = s.birthDate ? Math.floor((Date.now() - Date.parse(s.birthDate)) / (365.25 * 864e5)) : null;
    kv('Datos del alumno', [['Fecha de nacimiento', s.birthDate ? `${dmy(s.birthDate)}${age !== null ? ` (${age} años)` : ''}` : undefined], ['NIA', s.nia], ['Nº de expediente', s.fileNo],
      ['Dirección', s.address], ['Teléfono', s.phone], ['Teléfono de urgencias', s.phoneUrgent], ['Correo', s.email]]);
  }
  if (on('salud')) kv('Salud y alergias', [['Salud / alergias', s.health]]);
  if (on('familia') && s.contacts?.length) {
    autoTable(pdf, {
      ...opts, startY: y, head: [['Contacto', 'Parentesco', 'Teléfono', 'Urgencias', 'Correo', '']],
      body: s.contacts.map((c) => [c.name, c.relation ?? '', c.phone ?? '', c.phone2 ?? '', c.email ?? '', [c.guardian && 'Tutor legal', c.canPickUp && 'Puede recogerle'].filter(Boolean).join(', ')]),
    });
    next();
  }
  if (on('situacion')) kv('Situación familiar', [['Situación familiar', s.family]]);
  if (on('extra')) {
    const fields = doc.groups[s.groupId]?.fichaFields ?? [];
    const ex = [...(s.extra ?? [])].sort((a, b) => { const i = (l: string) => { const k = fields.findIndex((x) => x.toLowerCase() === l.toLowerCase()); return k < 0 ? 99 : k; }; return i(a.label) - i(b.label); });
    kv('Más datos', ex.map((e) => [e.label, e.value]));
  }
  if (on('profes') && s.history?.length) {
    autoTable(pdf, { ...opts, startY: y, head: [['Lo que cuentan otros profesores', 'Quién / curso / fecha']], columnStyles: { 1: { cellWidth: 55 } },
      body: s.history.map((h) => [h.text, [h.author, h.course, dmy(h.date)].filter(Boolean).join(' · ')]) });
    next();
  }
  if (on('notas') && f.subjects.length) {
    const keys = f.subjects[0]?.periods.map((p) => p.label) ?? [];
    autoTable(pdf, {
      ...opts, startY: y,
      head: [['Asignatura', ...keys]],
      body: f.subjects.map((x) => [x.nb.subject + (x.comp ? ' (C)' : ''), ...x.periods.map((p) => p.junta === null ? '—' : `${fmt(p.junta)}  (${fmt(p.decimal, 2)})`)]),
      didParseCell: (d: any) => {
        if (d.section !== 'body' || d.column.index === 0) return;
        const p = f.subjects[d.row.index]?.periods[d.column.index - 1];
        const c = calInfo(p?.junta);
        if (c) { d.cell.styles.fillColor = hex(c.bg); d.cell.styles.textColor = hex(c.color); }
      },
    });
    next();
  }
  const a = f.attendance;
  if (on('asist')) {
    if (y > H - 20) { pdf.addPage(); y = 15; }
    pdf.setFontSize(10);
    pdf.text(`Asistencia: ${a.F} faltas, ${a.FJ} justificadas, ${a.R} retrasos (${a.P + a.F + a.FJ + a.R} días registrados).`, 10, y + 2);
    y += 6;
  }
  const obs = on('obs') ? [
    ...f.subjects.flatMap((x) => x.periods.filter((p) => p.obs).map((p) => [`Junta ${x.nb.subject} · ${p.label}`, p.obs!])),
    ...f.groupObs.map((o) => [`Junta del grupo · ${o.period}`, o.text]),
    ...f.subjects.flatMap((x) => x.comments.map((c) => [`${x.nb.subject} · ${c.term} · ${c.column}`, c.text])),
  ] : [];
  if (obs.length) { autoTable(pdf, { ...opts, startY: y, head: [['Observaciones y comentarios', '']], body: obs, columnStyles: { 0: { cellWidth: 70 } } }); next(); }
  if (on('anot') && f.annotations.length) {
    autoTable(pdf, {
      ...opts, startY: y, head: [['Fecha', 'Tipo', 'Anotación']], columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 32 } },
      body: f.annotations.map((n) => [dmy(n.date), ANNOTATION_KINDS[n.kind].label, n.text + (n.notebookId ? ` (${doc.notebooks[n.notebookId]?.subject ?? ''})` : '')]),
    });
    next();
  }
  if (on('apuntes')) {
    const ns = Object.values(doc.notes ?? {}).filter((n) => !n._del && n.studentIds?.includes(studentId)).sort((x, z) => z.date.localeCompare(x.date));
    if (ns.length) {
      autoTable(pdf, { ...opts, startY: y, head: [['Fecha', 'Carpeta', 'Anotación']], columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 32 } },
        body: ns.map((n) => [dmy(n.date), n.folder, (n.title ? `${n.title}\n` : '') + n.text]) });
      next();
    }
  }
  if (on('faltas') && f.absences.length) {
    const L: Record<string, string> = { F: 'Falta', FJ: 'Falta justificada', R: 'Retraso' };
    autoTable(pdf, {
      ...opts, startY: y, head: [['Fecha', 'Asistencia', 'Comentario']], columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 32 } },
      body: f.absences.map((x) => [dmy(x.date), L[x.status], x.comment ?? '']),
    });
    next();
  }
  const tuts = Object.values(doc.tutorias ?? {}).filter((t) => !t._del && t.studentId === studentId).sort((x, z) => z.date.localeCompare(x.date));
  if (on('tut') && tuts.length) {
    autoTable(pdf, { ...opts, startY: y, head: [['Fecha', 'Con', 'Tutoría']], columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 32 } },
      body: tuts.map((t) => [dmy(t.date), t.with ?? '', t.summary ?? (t.photos?.length ? '(ver foto)' : '')]) });
    next();
  }
  if (on('fotos') && getPhoto) {
    const photos = tuts.flatMap((t) => (t.photos ?? []).map((p) => ({ p, t })));
    for (const { p, t } of photos) {
      const b = await getPhoto(p).catch(() => null);
      if (!b) continue;
      const img = await blobToImage(b);
      const w = W - 20; const h = Math.min(H - 30, (img.h / img.w) * w);
      const ww = (img.w / img.h) * h;
      pdf.addPage();
      pdf.setFontSize(10);
      pdf.text(`Tutoría del ${dmy(t.date)}${t.with ? ` con ${t.with}` : ''}`, 10, 12);
      pdf.addImage(img.data, 'JPEG', 10, 16, Math.min(w, ww), h);
    }
  }
  downloadBlob(pdf.output('blob'), `ficha_${s.lastName}_${s.firstName}.pdf`.replace(/\s+/g, '_'));
}

// ---------- Informes por alumno y acta de la junta ----------

/** Escribe un texto con saltos de página; devuelve la y final. */
function writeText(pdf: any, text: string, y: number, size = 9.5, x = 12) {
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
  pdf.setFontSize(size);
  for (const l of pdf.splitTextToSize(text, W - x - 12)) {
    if (y > H - 12) { pdf.addPage(); y = 15; }
    pdf.text(l, x, y);
    y += size * 0.45;
  }
  return y;
}
const noEmoji = (t: string) => t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/ {2,}/g, ' ');

/** Informes de todos los alumnos: `junta` (todo seguido, con perfil y medidas) o `family` (una hoja por alumno, sin notas). */
export async function exportReportsPdf(doc: Doc, groupId: string, period: string, label: string, mode: 'junta' | 'family') {
  const { noteOf, templatesOf } = await import('./informe');
  const { pdf } = await newPdf('portrait');
  const g = doc.groups[groupId]?.name ?? '';
  const tpls = templatesOf(doc);
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  let y = 15, first = true, any = false;
  if (mode === 'junta') {
    pdf.setFontSize(14); pdf.text(`${g} · ${label} · Informes por alumno para la junta`, 12, y); y += 9;
  }
  for (const s of students) {
    const n = noteOf(doc, groupId, period, s.id);
    const text = mode === 'junta' ? n?.report : n?.family;
    if (!text?.trim() && !(mode === 'junta' && n?.measures?.length)) continue;
    any = true;
    if (mode === 'family') {
      if (!first) pdf.addPage();
      y = 18;
      pdf.setFontSize(10); pdf.setTextColor(90); pdf.text(`${g} · ${label}`, 12, y); pdf.setTextColor(0);
      y += 9; pdf.setFontSize(15); pdf.text(`${s.firstName} ${s.lastName}`, 12, y); y += 9;
      y = writeText(pdf, noEmoji(text!), y, 11);
      first = false;
      continue;
    }
    if (y > pdf.internal.pageSize.getHeight() - 40) { pdf.addPage(); y = 15; }
    const prof = (n?.profiles ?? []).map((id) => tpls.find((t) => t.id === id)?.name).filter(Boolean).join(', ');
    pdf.setFontSize(11.5); pdf.text(`${s.lastName}, ${s.firstName}`, 12, y);
    if (prof) { pdf.setFontSize(8.5); pdf.setTextColor(90); pdf.text(prof, pdf.internal.pageSize.getWidth() - 12, y, { align: 'right' }); pdf.setTextColor(0); }
    y += 5.5;
    if (text?.trim()) y = writeText(pdf, noEmoji(text), y);
    if (n?.measures?.length) y = writeText(pdf, 'Medidas: ' + n.measures.map((m) => `${m.text}${m.who ? ` (${m.who})` : ''}`).join('; ') + '.', y + 1);
    pdf.setDrawColor(210); pdf.line(12, y + 1, pdf.internal.pageSize.getWidth() - 12, y + 1);
    y += 7;
  }
  if (!any) throw new Error(mode === 'junta' ? 'todavía no hay informes para la junta en este periodo' : 'todavía no hay textos para las familias en este periodo');
  downloadBlob(pdf.output('blob'), `${g.replace(/[\\/:*?"<>|.º]+/g, '').replace(/\s+/g, '_')}_informes_${mode === 'junta' ? 'junta' : 'familias'}_${period}.pdf`);
}

/** Acta de la junta del grupo: fecha, asistentes, resultados, valoración, acuerdos y alumnos con medidas. */
export async function exportActaPdf(doc: Doc, groupId: string, period: string, label: string) {
  const { actaOf, noteOf, templatesOf } = await import('./informe');
  const { pdf, autoTable } = await newPdf('portrait');
  const g = doc.groups[groupId]?.name ?? '';
  const a = actaOf(doc, groupId, period);
  const sh = groupSheet(doc, groupId, period);
  const tpls = templatesOf(doc);
  pdf.setFontSize(15); pdf.text(`Acta de la junta de evaluación · ${g} · ${label}`, 12, 15);
  let y = 23;
  pdf.setFontSize(10);
  if (a?.acta?.date) { pdf.text(`Fecha: ${a.acta.date.split('-').reverse().join('/')}`, 12, y); y += 5.5; }
  if (a?.acta?.who) y = writeText(pdf, `Asistentes: ${a.acta.who}`, y, 10) + 1;
  autoTable(pdf, {
    startY: y + 1, margin: { left: 12, right: 12 }, headStyles: HEAD, styles: { fontSize: 8.5, cellPadding: 1, halign: 'center' },
    head: [['', ...sh.nbs.map((n) => n.subject)]],
    body: [['Aprobados', ...sh.bySubject.map((st) => `${st.pass} (${pct(st.pass, st.graded)})`)],
      ['Suspensos', ...sh.bySubject.map((st) => String(st.fail))], ['Media', ...sh.bySubject.map((st) => fmt(st.mean, 2))]],
    columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
  });
  y = (pdf as any).lastAutoTable.finalY + 5;
  y = writeText(pdf, `Aprueban todo: ${sh.byFails[0]} · Suspenden 1: ${sh.byFails[1]} · Suspenden 2: ${sh.byFails[2]} · Suspenden 3 o más: ${sh.byFails[3]}`, y, 9.5) + 3;
  const section = (t: string, body?: string) => {
    if (!body?.trim()) return;
    if (y > pdf.internal.pageSize.getHeight() - 25) { pdf.addPage(); y = 15; }
    pdf.setFontSize(12); pdf.text(t, 12, y); y += 6;
    y = writeText(pdf, noEmoji(body), y) + 3;
  };
  section('Valoración del grupo', a?.text);
  section('Acuerdos', a?.acta?.agreements);
  const rows = sh.rows.map((r) => ({ s: r.s, n: noteOf(doc, groupId, period, r.s.id) })).filter((x) => x.n?.report?.trim() || x.n?.measures?.length);
  if (rows.length) {
    autoTable(pdf, {
      startY: y, margin: { left: 12, right: 12 }, headStyles: HEAD, styles: { fontSize: 8, cellPadding: 1.2, valign: 'top' },
      head: [['Alumno', 'Perfil', 'Valoración', 'Medidas (responsable)']],
      body: rows.map(({ s, n }) => [`${s.lastName}, ${s.firstName}`,
        (n!.profiles ?? []).map((id) => tpls.find((t) => t.id === id)?.name).filter(Boolean).join(', '),
        noEmoji(n!.report ?? ''), (n!.measures ?? []).map((m) => `${m.text}${m.who ? ` (${m.who})` : ''}`).join('\n')]),
      columnStyles: { 0: { cellWidth: 34 }, 1: { cellWidth: 26 }, 3: { cellWidth: 45 } },
    });
  }
  downloadBlob(pdf.output('blob'), `${g.replace(/[\\/:*?"<>|.º]+/g, '').replace(/\s+/g, '_')}_acta_junta_${period}.pdf`);
}

// ---------- Datos del alumnado (pestaña Alumnos) ----------

/** Partes que se pueden exportar de los alumnos. `sensitive`: datos personales, de familia o de salud. */
export const STUDENT_EXPORT_PARTS = [
  { k: 'nacimiento', label: 'Fecha de nacimiento' },
  { k: 'apoyos', label: 'DEA y compensatoria' },
  { k: 'juego', label: 'Usuario de «Aventura en el Cole»' },
  { k: 'obs', label: 'Observaciones de la ficha' },
  { k: 'extra', label: 'Más datos (ficha inicial, nivel de lectura…)' },
  { k: 'secretaria', label: 'Datos de secretaría (NIA, expediente, dirección, teléfonos, correo)', sensitive: true },
  { k: 'familia', label: 'Familia: contactos, tutores legales y autorizados a recoger', sensitive: true },
  { k: 'salud', label: 'Alergias y salud', sensitive: true },
  { k: 'situacion', label: 'Situación familiar', sensitive: true },
] as const;
export type StudentPart = (typeof STUDENT_EXPORT_PARTS)[number]['k'];

const dmyFull = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : d ?? '');

/** Tabla de alumnos de uno o varios grupos con las partes elegidas (cabecera + filas de texto). */
export function studentTable(doc: Doc, groupIds: string[], parts: Partial<Record<StudentPart, boolean>>) {
  const students = groupIds.flatMap((g) => live(doc.students).filter((s) => s.groupId === g).sort((a, b) => a.order - b.order));
  const extraLabels = parts.extra ? [...new Set(students.flatMap((s) => (s.extra ?? []).filter((e) => e.value?.trim()).map((e) => e.label)))] : [];
  const nbName = (id: string) => doc.notebooks[id]?.subject ?? '';
  const cols: [string, (s: (typeof students)[number]) => string][] = [
    ...(groupIds.length > 1 ? [['Grupo', (s) => doc.groups[s.groupId]?.name ?? ''] as [string, (s: any) => string]] : []),
    ['Apellidos', (s) => s.lastName], ['Nombre', (s) => s.firstName],
    ...(parts.nacimiento ? [['Fecha de nacimiento', (s) => dmyFull(s.birthDate)] as [string, (s: any) => string]] : []),
    ...(parts.apoyos ? [['DEA', (s) => (s.dea ? 'Sí' : '')], ['Compensatoria', (s) => (s.compensatoria ?? []).map(nbName).filter(Boolean).join(', ')]] as [string, (s: any) => string][] : []),
    ...(parts.juego ? [['Usuario juego', (s) => s.gameUser ?? '']] as [string, (s: any) => string][] : []),
    ...(parts.secretaria ? [['NIA', (s) => s.nia ?? ''], ['Nº expediente', (s) => s.fileNo ?? ''], ['Dirección', (s) => s.address ?? ''],
      ['Teléfono', (s) => s.phone ?? ''], ['Teléfono urgencias', (s) => s.phoneUrgent ?? ''], ['Correo', (s) => s.email ?? '']] as [string, (s: any) => string][] : []),
    ...(parts.familia ? [
      ['Contactos', (s) => (s.contacts ?? []).map((c: any) => [`${c.relation ? `${c.relation}: ` : ''}${c.name}`, c.phone, c.phone2, c.email, c.guardian && 'tutor legal'].filter(Boolean).join(' · ')).join('\n')],
      ['Autorizados a recoger', (s) => (s.contacts ?? []).filter((c: any) => c.canPickUp).map((c: any) => `${c.name}${c.relation ? ` (${c.relation})` : ''}`).join(', ')],
    ] as [string, (s: any) => string][] : []),
    ...(parts.salud ? [['Alergias y salud', (s) => s.health ?? '']] as [string, (s: any) => string][] : []),
    ...(parts.situacion ? [['Situación familiar', (s) => s.family ?? '']] as [string, (s: any) => string][] : []),
    ...(parts.obs ? [['Observaciones', (s) => s.notes ?? '']] as [string, (s: any) => string][] : []),
    ...extraLabels.map((l) => [l, (s: any) => (s.extra ?? []).find((e: any) => e.label === l)?.value ?? ''] as [string, (s: any) => string]),
  ];
  return { head: cols.map((c) => c[0]), rows: students.map((s) => cols.map((c) => c[1](s) ?? '')), students };
}

const groupsLabel = (doc: Doc, groupIds: string[]) => (groupIds.length === 1 ? doc.groups[groupIds[0]]?.name ?? 'grupo' : 'todos_los_grupos');
const safeName = (t: string) => t.replace(/[\\/:*?"<>|.º]+/g, '').replace(/\s+/g, '_');

export async function exportStudentsXlsx(doc: Doc, groupIds: string[], parts: Partial<Record<StudentPart, boolean>>) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const t = studentTable(doc, groupIds, parts);
  const bold = (v: string) => ({ value: v, fontWeight: 'bold' as const, wrap: true });
  const cell = (v: string) => (v ? { value: v, wrap: v.includes('\n') } : null);
  const sheets: any[] = [{ sheet: 'Alumnos', data: [t.head.map(bold), ...t.rows.map((r) => r.map(cell))], columns: t.head.map((h) => ({ width: /Contactos|Dirección|Observ|salud|Situación/.test(h) ? 40 : 16 })) }];
  if (parts.familia) {
    const head = ['Grupo', 'Alumno', 'Contacto', 'Parentesco', 'Teléfono', 'Teléfono 2', 'Correo', 'Tutor legal', 'Puede recoger', 'Observaciones'];
    const rows = t.students.flatMap((s) => (s.contacts ?? []).map((c) => [doc.groups[s.groupId]?.name ?? '', `${s.lastName}, ${s.firstName}`, c.name, c.relation ?? '', c.phone ?? '', c.phone2 ?? '', c.email ?? '', c.guardian ? 'Sí' : '', c.canPickUp ? 'Sí' : '', c.notes ?? '']));
    sheets.push({ sheet: 'Contactos', data: [head.map(bold), ...rows.map((r) => r.map(cell))], columns: head.map((_, i) => ({ width: i === 1 ? 26 : 16 })) });
  }
  const blob = await writeXlsxFile(sheets).toBlob();
  downloadBlob(blob, `${safeName(groupsLabel(doc, groupIds))}_alumnos.xlsx`);
}

export async function exportStudentsPdf(doc: Doc, groupIds: string[], parts: Partial<Record<StudentPart, boolean>>) {
  const { pdf, autoTable } = await newPdf('landscape');
  const t = studentTable(doc, groupIds, parts);
  pdf.setFontSize(14);
  pdf.text(`${groupIds.length === 1 ? doc.groups[groupIds[0]]?.name ?? '' : 'Todos los grupos'} · Alumnos`, 10, 13);
  pdf.setFontSize(8); pdf.text(new Date().toLocaleDateString('es-ES'), pdf.internal.pageSize.getWidth() - 10, 13, { align: 'right' });
  autoTable(pdf, {
    startY: 18, margin: { left: 10, right: 10 }, headStyles: HEAD, styles: { fontSize: t.head.length > 10 ? 6.5 : 8, cellPadding: 1.2, valign: 'top' },
    head: [['Nº', ...t.head]], body: t.rows.map((r, i) => [String(i + 1), ...r.map(noEmoji)]),
    columnStyles: { 0: { cellWidth: 8, halign: 'center' } },
  });
  downloadBlob(pdf.output('blob'), `${safeName(groupsLabel(doc, groupIds))}_alumnos.pdf`);
}

// ---------- 🖨 Imprimir: tutoría ----------

const dmyLong = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Guion de la tutoría (para el maestro) y, detrás, la hoja de acta para rellenar y firmar con la familia. */
export async function exportTutoriaPdf(doc: Doc, studentId: string, date: string, time: string | undefined, guion: string, parts: { guion: boolean; acta: boolean }) {
  const { pdf } = await newPdf('portrait');
  const s = doc.students[studentId];
  const g = s ? doc.groups[s.groupId]?.name ?? '' : '';
  const name = s ? `${s.firstName} ${s.lastName}` : '';
  const W = pdf.internal.pageSize.getWidth();
  const when = `${dmyLong(date)}${time ? `, ${time}` : ''}`;
  if (parts.guion) {
    pdf.setFontSize(9); pdf.setTextColor(110); pdf.text(`${g} · ${when} · Guion para el tutor (no se entrega)`, 12, 12); pdf.setTextColor(0);
    writeText(pdf, noEmoji(guion), 20, 10.5);
  }
  if (parts.acta) {
    if (parts.guion) pdf.addPage();
    let y = 18;
    pdf.setFontSize(15); pdf.text('Acta de tutoría con la familia', 12, y); y += 10;
    pdf.setFontSize(11);
    pdf.text(`Alumno/a: ${name}`, 12, y); pdf.text(`Grupo: ${g}`, W - 60, y); y += 7;
    pdf.text(`Fecha: ${dmyLong(date)}${time ? `   Hora: ${time}` : ''}`, 12, y); y += 7;
    pdf.text('Asisten: ', 12, y); pdf.setDrawColor(160); pdf.line(30, y + 1, W - 12, y + 1); y += 10;
    const block = (title: string, lines: number) => {
      pdf.setFontSize(11.5); pdf.text(title, 12, y); y += 4;
      for (let i = 0; i < lines; i++) { y += 8; pdf.line(12, y, W - 12, y); }
      y += 9;
    };
    block('Temas tratados', 8);
    block('Acuerdos', 6);
    pdf.setFontSize(11);
    pdf.text(`Firma del tutor/a${profileOf(doc).name ? `: ${profileOf(doc).name}` : ''}`, 30, y + 22); pdf.text('Firma de la familia', W - 75, y + 22);
    pdf.line(15, y + 17, 80, y + 17); pdf.line(W - 85, y + 17, W - 15, y + 17);
  }
  const safe = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_');
  downloadBlob(pdf.output('blob'), `tutoria_${safe}_${date}.pdf`);
}

/** Documento de texto de «🖨 Imprimir» (absentismo, un día, seguimiento…): la primera línea, como título. */
export async function exportTextPdf(text: string, fileName: string) {
  const { pdf } = await newPdf('portrait');
  const [first, ...rest] = noEmoji(text).split('\n');
  pdf.setFontSize(14); pdf.text(first.trim(), 12, 18);
  writeText(pdf, rest.join('\n').replace(/^\n+/, ''), 28, 10.5);
  downloadBlob(pdf.output('blob'), fileName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_') + '.pdf');
}
