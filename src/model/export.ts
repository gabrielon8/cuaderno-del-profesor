import { colMax, columnsInOrder, courseValue, fmt, gradeId, live, numericValue, roundGrade, termValue } from './grading';
import type { Doc, Node, Notebook } from './types';
import {
  achievementShort, areaById, competenciaGrades, competenciaOf, criteriaFor, criteriaGrades, curriculumOf, linkedColumns,
  type Curriculum,
} from './curriculum';
import {
  addDays, DAY_NAMES, isDayOff, longDate, notebookAt, periodsOf, sessionAt, shortDate, slotAt, type DiaryEntry,
} from './planner';

export function downloadBlob(blob: Blob, name: string) {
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

async function newPdf(orientation: 'landscape' | 'portrait') {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  return { pdf: new jsPDF({ orientation, unit: 'mm', format: 'a4' }), autoTable };
}
const HEAD = { fillColor: [31, 78, 121] as [number, number, number] };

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
export async function exportWeekPdf(doc: Doc, monday: string) {
  const { pdf, autoTable } = await newPdf('landscape');
  const days = [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
  pdf.setFontSize(13);
  pdf.text(`Planificación semanal · ${shortDate(days[0])} – ${shortDate(days[4])}`, 12, 12);
  const body = periodsOf(doc).map((p) => {
    if (p.label) return [{ content: `${p.start}–${p.end}  ${p.label}`, colSpan: 6, styles: { fillColor: [238, 243, 248], halign: 'center' } }];
    return [`${p.start}\n${p.end}`, ...days.map((d, i) => {
      if (isDayOff(doc, d)) return `No lectivo${doc.days[d]?.note ? `: ${doc.days[d].note}` : ''}`;
      const nbId = notebookAt(doc, d, p.id);
      const slot = slotAt(doc, i + 1, p.id);
      const s = sessionAt(doc, d, p.id);
      const title = nbId ? notebookLabel(doc, nbId) : slot?.text ?? '';
      return [title, s?.plan, s?.homework ? `Deberes: ${s.homework}` : ''].filter(Boolean).join('\n');
    })];
  });
  autoTable(pdf, {
    head: [['', ...days.map((d, i) => `${DAY_NAMES[i]} ${shortDate(d)}`)]], body: body as any, startY: 17,
    margin: { left: 8, right: 8 }, styles: { fontSize: 8, cellPadding: 1.5, valign: 'top' }, headStyles: HEAD,
    columnStyles: { 0: { cellWidth: 14, halign: 'center' } },
  });
  downloadBlob(pdf.output('blob'), `planificacion_${monday}.pdf`);
}

/** Cuaderno de clase de una asignatura: sesiones con lo planificado y lo que se hizo. */
export async function exportDiaryPdf(doc: Doc, nb: Notebook, entries: DiaryEntry[]) {
  const { pdf, autoTable } = await newPdf('portrait');
  pdf.setFontSize(13);
  pdf.text(`${notebookLabel(doc, nb.id)} · Cuaderno de clase`, 12, 12);
  const body = [...entries].reverse()
    .filter((e) => e.session && (e.session.plan || e.session.diary || e.session.homework))
    .map((e) => [`${longDate(e.date)}\n${e.time}`, e.session?.plan ?? '', e.session?.diary ?? '', e.session?.homework ?? '']);
  autoTable(pdf, {
    head: [['Sesión', 'Planificado', 'Qué se hizo', 'Deberes']], body, startY: 17,
    margin: { left: 8, right: 8 }, styles: { fontSize: 8, cellPadding: 1.5, valign: 'top' }, headStyles: HEAD,
    columnStyles: { 0: { cellWidth: 32 } },
  });
  downloadBlob(pdf.output('blob'), `${fileBase(doc, nb)}_cuaderno_de_clase.pdf`);
}
