import { downloadBlob, HEAD, newPdf } from './export';
import {
  attendanceMonths, byWeek, classesBetween, DOC_KINDS, docGroups, docNotebooks, docStudentName, isCiclo, isClaustro, isPlanned,
  meetingNotes, meetings, months, progressTable, type DocKind, type DocOpts,
} from './practicas';
import { addDays, DAY_NAMES, linkLabel, shortDate, termRanges, weekday } from './planner';
import { profileOf } from './profile';
import type { Doc } from './types';

const dmy = (d: string) => d.split('-').reverse().join('/');
const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = (d: string) => `${DAY_NAMES[weekday(d) - 1] ?? ''} ${Number(d.slice(8))}`;
const M = 14;

/** Uno o varios documentos en un solo PDF, cada uno con su portada. */
export async function exportPracticasPdf(doc: Doc, kinds: DocKind[], o: DocOpts) {
  const { pdf, autoTable } = await newPdf('portrait');
  const p = profileOf(doc);
  const labels: { page: number; label: string }[] = [];
  const covers = new Set<number>();
  let y = 0;
  const W = () => pdf.internal.pageSize.getWidth();
  const H = () => pdf.internal.pageSize.getHeight();
  const newPage = (land = false) => { pdf.addPage('a4', land ? 'landscape' : 'portrait'); y = 18; };
  const need = (mm: number, land = false) => { if (y + mm > H() - 16) newPage(land); };
  const text = (s: string, size = 10, bold = false) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(30, 40, 50);
    for (const l of pdf.splitTextToSize(s, W() - 2 * M) as string[]) { need(size * 0.5); pdf.text(l, M, y); y += size * 0.48; }
  };
  const h1 = (s: string) => { need(24); text(s, 14, true); pdf.setDrawColor(31, 78, 121); pdf.line(M, y - 3, W() - M, y - 3); y += 3; };
  const h2 = (s: string) => { need(26); y += 2; text(s, 11, true); y += 0.5; };
  const table = (head: any[], body: any[], extra: any = {}) => {
    autoTable(pdf, {
      head, body, startY: y, margin: { left: M, right: M, top: 18, bottom: 16 }, rowPageBreak: 'avoid',
      styles: { fontSize: 9, cellPadding: 1.8, valign: 'top', lineColor: [190, 200, 210], lineWidth: 0.15 }, headStyles: HEAD, ...extra,
    });
    y = (pdf as any).lastAutoTable.finalY + 6;
  };
  const empty = (s: string) => { text(s, 10); y += 3; };

  const cover = (label: string, first: boolean) => {
    if (!first) newPage();
    const page = pdf.getNumberOfPages();
    covers.add(page); labels.push({ page, label });
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(30); pdf.setTextColor(31, 78, 121);
    let cy = 105;
    for (const l of pdf.splitTextToSize(label, W() - 50) as string[]) { pdf.text(l, W() / 2, cy, { align: 'center' }); cy += 14; }
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(13); pdf.setTextColor(70, 80, 90);
    pdf.text(`Del ${dmy(o.from)} al ${dmy(o.to)}`, W() / 2, cy + 4, { align: 'center' });
    pdf.setFontSize(12); pdf.setTextColor(30, 40, 50);
    const who = [p.school && `Centro: ${p.school}${p.town ? ` (${p.town})` : ''}`, p.name && `Maestro/a: ${p.name}`].filter(Boolean) as string[];
    who.forEach((l, i) => pdf.text(l, M, H() - 40 + i * 7));
  };

  const programacion = () => {
    const all = classesBetween(doc, o).filter(isPlanned);
    if (!all.length) { newPage(); empty('No hay sesiones planificadas en estas fechas.'); }
    for (const nb of docNotebooks(doc, o)) {
      const list = all.filter((c) => c.notebookId === nb.id);
      if (!list.length) continue;
      newPage();
      h1(`${nb.subject} · ${doc.groups[nb.groupId]?.name ?? ''}`);
      for (const m of months(o.from, o.to)) {
        const inMonth = list.filter((c) => c.date.startsWith(m));
        if (!inMonth.length) continue;
        h2(monthName(m).replace(/^./, (x) => x.toUpperCase()));
        const body: any[] = [];
        for (const w of byWeek(inMonth)) {
          body.push([{ content: `Semana del ${shortDate(w.monday)} al ${shortDate(addDays(w.monday, 4))}`, colSpan: 3, styles: { fillColor: [222, 234, 246], fontStyle: 'bold' } }]);
          for (const c of w.items) body.push([
            `${dayName(c.date)}${c.time ? `\n${c.time}` : ''}`,
            [c.session?.title, c.session?.plan].filter(Boolean).join('\n'),
            [c.session?.homework && `Deberes: ${c.session.homework}`, ...(c.session?.links ?? []).map((l) => `Recurso: ${linkLabel(l)}`)].filter(Boolean).join('\n'),
          ]);
        }
        table([['Sesión', 'Qué se trabaja', 'Deberes y recursos']], body, { columnStyles: { 0: { cellWidth: 28 }, 2: { cellWidth: 48 } } });
      }
    }
  };

  const diario = () => {
    const all = classesBetween(doc, o).filter((c) => c.session?.diary?.trim());
    if (!all.length) { newPage(); empty('Todavía no hay nada escrito en el diario en estas fechas.'); }
    for (const nb of docNotebooks(doc, o)) {
      const list = all.filter((c) => c.notebookId === nb.id);
      if (!list.length) continue;
      newPage();
      h1(`${nb.subject} · ${doc.groups[nb.groupId]?.name ?? ''}`);
      table([['Sesión', 'Previsto', 'Qué se hizo y cómo fue']], list.map((c) => [
        `${dayName(c.date)} (${dmy(c.date)})${c.time ? `\n${c.time}` : ''}`, [c.session?.title, c.session?.plan].filter(Boolean).join('\n'), c.session!.diary!.trim(),
      ]), { columnStyles: { 0: { cellWidth: 34 }, 1: { cellWidth: 50 } } });
    }
  };

  const asistencia = () => {
    let any = false;
    for (const g of docGroups(doc, o)) {
      const ms = attendanceMonths(doc, g.id, o).filter((m) => m.rows.length);
      for (const m of ms) {
        any = true;
        newPage(true);
        h1(`${g.name} · ${monthName(m.month)}`);
        table([['Alumnado', ...m.days.map((d) => String(Number(d.slice(8)))), 'X', 'J', 'R']],
          m.rows.map((r) => [docStudentName(r.student, o.initials), ...r.marks, r.F || '', r.FJ || '', r.R || '']), {
            styles: { fontSize: 7.5, cellPadding: 1.1, halign: 'center', lineColor: [190, 200, 210], lineWidth: 0.15 },
            columnStyles: { 0: { halign: 'left', cellWidth: 62 } },
          });
        text('X: falta sin justificar · J: falta justificada · R: retraso. Solo salen los días en que se pasó lista; las tres últimas columnas son los totales del mes.', 8);
      }
    }
    if (!any) { newPage(); empty('No se ha pasado lista en estas fechas.'); }
  };

  const reuniones = () => {
    const all = meetings(doc, o.from, o.to);
    newPage();
    if (!all.length) empty('No hay reuniones apuntadas en estas fechas.');
    for (const m of months(o.from, o.to)) {
      const list = all.filter((e) => e.date.startsWith(m));
      if (!list.length) continue;
      h2(`Reuniones de ${monthName(m)}`);
      table([['Fecha', 'Reunión', 'Qué se trató y acuerdos']], list.map((e) => [
        `${dmy(e.date)}${e.start ? `\n${e.start}` : ''}`, [e.title, e.place].filter(Boolean).join('\n'), meetingNotes(e),
      ]), { columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 52 } } });
    }
    for (const [name, f] of [['Reuniones de claustro', isClaustro], ['Reuniones de ciclo', isCiclo]] as const) {
      const list = all.filter(f);
      if (!list.length) continue;
      h2(name);
      text(list.map((e) => dmy(e.date)).join(' · '), 10);
      y += 3;
    }
  };

  const progreso = () => {
    let any = false;
    const terms = termRanges(o.from);
    for (const nb of docNotebooks(doc, o)) for (let i = 0; i < 3; i++) {
      if (terms[i].to < o.from || terms[i].from > o.to) continue;
      const t = progressTable(doc, nb.id, i, o);
      if (!t) continue;
      any = true;
      newPage(true);
      h1(`${nb.subject} · ${doc.groups[nb.groupId]?.name ?? ''} · ${t.term}`);
      table([['Alumnado', ...t.topics.map((n) => n.name)]], t.rows.map((r) => [docStudentName(r.student, o.initials), ...r.cells]), {
        styles: { fontSize: t.topics.length > 7 ? 7 : 8.5, cellPadding: 1.2, halign: 'center', valign: 'middle', lineColor: [190, 200, 210], lineWidth: 0.15 },
        columnStyles: { 0: { halign: 'left', cellWidth: 62 } },
        didParseCell: (d: any) => {
          if (d.section !== 'body' || !d.column.index) return;
          const v = d.cell.raw;
          if (v === 'Conseguido') d.cell.styles.fillColor = [223, 242, 225];
          else if (v === 'En proceso') d.cell.styles.fillColor = [255, 244, 209];
          else if (v === 'Iniciado') d.cell.styles.fillColor = [253, 226, 226];
        },
      });
      text('Según las notas de cada tema: Conseguido, 7 o más; En proceso, de 5 a 6,9; Iniciado, menos de 5. En blanco, sin evaluar.', 8);
    }
    if (!any) { newPage(); empty('No hay notas en estas fechas.'); }
  };

  const make: Record<DocKind, () => void> = { programacion, diario, asistencia, reuniones, progreso };
  kinds.forEach((k, i) => { cover(DOC_KINDS.find((x) => x.k === k)!.label, i === 0); make[k](); });
  // Pie: documento, maestro y página.
  const n = pdf.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    if (covers.has(i)) continue;
    pdf.setPage(i); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(110, 120, 130);
    const l = [...labels].reverse().find((x) => x.page <= i)?.label ?? '';
    pdf.text([l, p.name, p.school].filter(Boolean).join(' · '), M, H() - 8);
    pdf.text(`${i} / ${n}`, W() - M, H() - 8, { align: 'right' });
  }
  downloadBlob(pdf.output('blob'), `${kinds.length > 1 ? 'documentacion' : kinds[0]}_${o.from}_${o.to}.pdf`);
}
