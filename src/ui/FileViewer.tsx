import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Modal } from './Modal';

// Visor de archivos dentro de la app. Abrir un archivo en una pestaña nueva salía en blanco
// en algunos navegadores (Chrome en Android y tabletas, o Chrome configurado para descargar
// los PDF): aquí se ven siempre, y quedan los botones para descargarlo o abrirlo fuera.

type View = { blob: Blob; name: string; n: number };
let cur: View | null = null;
let n = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

/** Enseña un archivo (PDF, foto, texto) en el visor; los demás se ofrecen para descargar. */
export function viewFile(blob: Blob, name: string) { cur = { blob, name, n: ++n }; emit(); }

const ext = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');
const MIME: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  txt: 'text/plain', csv: 'text/csv', json: 'application/json',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
/** Tipo del archivo: el que trae o, si no trae (o es genérico), el de su extensión. */
export function mimeFor(blob: Blob, name: string) {
  return blob.type && blob.type !== 'application/octet-stream' ? blob.type : MIME[ext(name)] ?? 'application/octet-stream';
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60_000);
}

export function FileViewerHost() {
  const v = useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => cur);
  if (!v) return null;
  return <Viewer key={v.n} v={v} onClose={() => { cur = null; emit(); }} />;
}

function Viewer({ v, onClose }: { v: View; onClose: () => void }) {
  const type = mimeFor(v.blob, v.name);
  const blob = useMemo(() => (v.blob.type === type ? v.blob : new Blob([v.blob], { type })), [v.blob, type]);
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const kind = type === 'application/pdf' ? 'pdf' : type.startsWith('image/') ? 'img' : /^text\/|json$/.test(type) ? 'txt' : 'otro';
  return (
    <Modal top wide title={v.name} onClose={onClose} actions={<>
      <button onClick={() => download(blob, v.name)}>⬇️ Descargar</button>
      {kind !== 'otro' && <button onClick={() => window.open(url, '_blank')}>↗️ Abrir fuera</button>}
      <button className="primary" onClick={onClose}>Cerrar</button>
    </>}>
      {kind === 'pdf' && <PdfPages blob={blob} />}
      {kind === 'img' && <img src={url} alt={v.name} style={{ maxWidth: '100%', display: 'block', margin: '0 auto' }} />}
      {kind === 'txt' && <TextFile blob={blob} />}
      {kind === 'otro' && <p>Este tipo de archivo no se puede ver dentro de la app. Pulsa <b>Descargar</b> y ábrelo con su programa (Word, Excel…).</p>}
    </Modal>
  );
}

function TextFile({ blob }: { blob: Blob }) {
  const [t, setT] = useState('');
  useEffect(() => { let on = true; blob.text().then((s) => on && setT(s)); return () => { on = false; }; }, [blob]);
  return <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{t}</pre>;
}

const MAX_PAGES = 40;

function PdfPages({ blob }: { blob: Blob }) {
  const box = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState('Cargando…');
  useEffect(() => {
    let on = true;
    let pdf: any = null;
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const { default: worker } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
        const el = box.current;
        if (!on || !el) return;
        const total = Math.min(pdf.numPages, MAX_PAGES);
        const width = Math.max(300, el.clientWidth || 600);
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        for (let p = 1; p <= total && on; p++) {
          const page = await pdf.getPage(p);
          const base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: (width / base.width) * dpr });
          const c = document.createElement('canvas');
          c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
          c.style.width = '100%'; c.style.display = 'block'; c.style.margin = '0 auto 10px'; c.style.boxShadow = '0 1px 4px #0003';
          c.setAttribute('aria-label', `Página ${p}`);
          el.appendChild(c);
          await page.render({ canvasContext: c.getContext('2d')!, viewport: vp }).promise;
          if (p === 1) setMsg('');
        }
        if (on) setMsg(pdf.numPages > MAX_PAGES ? `Se ven las ${MAX_PAGES} primeras páginas de ${pdf.numPages}. Para verlo entero, pulsa «Abrir fuera» o «Descargar».` : '');
      } catch (e: any) {
        if (on) setMsg(e?.name === 'PasswordException' ? 'El PDF tiene contraseña: descárgalo para abrirlo.' : 'No he podido enseñar el PDF aquí. Prueba con «Abrir fuera» o «Descargar».');
      }
    })();
    return () => { on = false; pdf?.destroy?.(); };
  }, [blob]);
  return <>{msg && <p className="hint">{msg}</p>}<div ref={box} /></>;
}
