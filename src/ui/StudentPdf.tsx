import { useState } from 'react';
import { exportStudentPdf, FICHA_PDF_PARTS, type FichaPart } from '../model/export';
import { fileUrl } from '../model/files';
import type { Doc } from '../model/types';
import { Modal } from './Modal';

const KEY = 'cuaderno-pdf-ficha';
const load = (): Record<FichaPart, boolean> => {
  const all = Object.fromEntries(FICHA_PDF_PARTS.map((p) => [p.k, true])) as Record<FichaPart, boolean>;
  try { return { ...all, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return all; }
};

/** Elegir qué va en el PDF de la ficha del alumno (se recuerda para la próxima). */
export function StudentPdfDialog({ doc, studentId, onClose }: { doc: Doc; studentId: string; onClose: () => void }) {
  const [sel, setSel] = useState(load);
  const [busy, setBusy] = useState(false);
  const set = (k: FichaPart, v: boolean) => setSel({ ...sel, [k]: v });
  const all = (v: boolean, onlySensitive = false) => setSel(Object.fromEntries(FICHA_PDF_PARTS.map((p) => [p.k, onlySensitive && !('sensitive' in p) ? sel[p.k] : v])) as Record<FichaPart, boolean>);
  const go = async () => {
    setBusy(true);
    try {
      localStorage.setItem(KEY, JSON.stringify(sel));
      await exportStudentPdf(doc, studentId, sel, async (id) => { const u = await fileUrl(id); return u ? (await fetch(u)).blob() : null; });
      onClose();
    } finally { setBusy(false); }
  };
  const s = doc.students[studentId];
  return (
    <Modal title={`PDF de la ficha de ${s.firstName}`} onClose={onClose} actions={<>
      <button onClick={() => all(true)}>Todo</button>
      <button onClick={() => all(false, true)}>Quitar datos sensibles</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={busy || !Object.values(sel).some(Boolean)} onClick={go}>{busy ? 'Preparando…' : '⬇ Descargar PDF'}</button>
    </>}>
      <p className="hint">Marca lo que quieres que salga. Se recuerda para la próxima vez.</p>
      <div className="pdf-parts">
        {FICHA_PDF_PARTS.map((p) => (
          <label key={p.k} className="check"><input type="checkbox" checked={sel[p.k]} onChange={(e) => set(p.k, e.target.checked)} /> {p.label}{'sensitive' in p && <span className="tag warn-tag" title="Datos personales: cuidado con a quién se lo das">sensible</span>}</label>
        ))}
      </div>
      <p className="hint">⚠ Lo marcado como «sensible» son datos personales del alumno y su familia. Quítalo si el PDF es para otra persona (por ejemplo, para la junta).</p>
    </Modal>
  );
}
