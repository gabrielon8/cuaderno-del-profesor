import { columnsInOrder, courseValue, fmt, gradeId, live, roundGrade, termValue } from './grading';
import type { Doc, Node, Notebook } from './types';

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
    const header = [bold('Apellidos'), bold('Nombre'), ...cols.map((c) => bold(pathOf(doc, c))), bold(`Nota final ${t.name}`), bold('Redondeada')];
    const data = students.map((s) => {
      const fin = termValue(doc, t.id, s.id);
      return [val(s.lastName), val(s.firstName), ...cols.map((c) => val(cellText(doc, c, s.id))), val(r2(fin)), val(roundGrade(fin, nb.rounding))];
    });
    return { sheet: t.name.slice(0, 31), data: [header, ...data] as any, columns: [{ width: 22 }, { width: 14 }, ...cols.map(() => ({ width: 14 })), { width: 14 }, { width: 12 }] };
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
