import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { fileUrl, saveFile, shrinkImage } from '../model/files';
import { photoIdOf, photoLink } from '../model/photos';
import type { SessionLink } from '../model/types';
import { notify } from './dialogs';
import { viewFile } from './FileViewer';

// Fotos de una clase: botón para subirlas, miniaturas y visor a pantalla completa para proyectar.

const MISSING = 'Esta foto aún no está en este dispositivo ni en Drive. Abre la app donde la subiste y sincroniza.';
let cur: { links: SessionLink[]; i: number } | null = null;
const subs = new Set<() => void>();
const set = (v: typeof cur) => { cur = v; subs.forEach((s) => s()); };
const isPdf = (l: SessionLink) => /\.pdf$/i.test(photoIdOf(l) ?? '');

/** Abre las fotos en grande (los PDF, en el visor de archivos). */
export async function showPhotos(links: SessionLink[], i: number) {
  const l = links[i];
  if (!isPdf(l)) { const imgs = links.filter((x) => photoIdOf(x) && !isPdf(x)); set({ links: imgs, i: imgs.indexOf(l) }); return; }
  const u = await fileUrl(photoIdOf(l)!);
  if (!u) { notify(MISSING); return; }
  viewFile(await (await fetch(u)).blob(), `${(l.title ?? 'Página').replace(/\.pdf$/i, '')}.pdf`);
}

function useFile(id: string | null) {
  const [u, setU] = useState<string | null | undefined>(undefined);
  useEffect(() => { let on = true; setU(undefined); if (id) fileUrl(id).then((x) => on && setU(x), () => on && setU(null)); return () => { on = false; }; }, [id]);
  return u;
}

export function PhotoButton({ onAdd, small }: { onAdd: (l: SessionLink[]) => void; small?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (files: File[]) => {
    setBusy(true);
    const out: SessionLink[] = [], bad: string[] = [];
    for (const f of files) {
      try {
        const name = f.name.replace(/\.[^.]+$/, '');
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) out.push(photoLink(await saveFile(f, 'pdf'), name));
        // Más grande que las demás fotos: el texto del libro tiene que leerse proyectado.
        else out.push(photoLink(await saveFile(await shrinkImage(f, 2400, 0.82)), 'Foto'));
      } catch { bad.push(f.name); }
    }
    setBusy(false);
    if (out.length) onAdd(out);
    if (bad.length) notify(`No he podido leer: ${bad.join(', ')}. Prueba con JPG o PNG.`);
  };
  return <>
    <button type="button" className={small ? 'small' : ''} disabled={busy} title="Subir fotos para esta clase" onClick={(e) => { e.stopPropagation(); ref.current?.click(); }}>{busy ? 'Subiendo…' : '📷 Foto'}</button>
    <input ref={ref} type="file" accept="image/*,application/pdf" multiple hidden aria-label="Subir fotos"
      onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void pick(f); }} />
  </>;
}

function Thumb({ l, onOpen }: { l: SessionLink; onOpen: () => void }) {
  const u = useFile(isPdf(l) ? null : photoIdOf(l));
  return <button type="button" className="ph-thumb" title={`Abrir en grande: ${l.title ?? 'Foto'}`} aria-label="Abrir foto en grande" onClick={onOpen}>
    {isPdf(l) ? <>📄<br />PDF</> : u ? <img src={u} alt="" /> : u === null ? '⏳ Sin bajar' : '…'}</button>;
}

/** Miniaturas de las fotos de una clase. */
export function PhotoStrip({ links, big }: { links: SessionLink[]; big?: boolean }) {
  const ph = links.filter((l) => photoIdOf(l));
  if (!ph.length) return null;
  return <div className={big ? 'ph-strip big' : 'ph-strip'}>{ph.map((l, i) => <Thumb key={l.url} l={l} onOpen={() => void showPhotos(ph, i)} />)}</div>;
}

export function PhotoHost() {
  const v = useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => cur);
  return v && v.links[v.i] ? <PhotoView links={v.links} i={v.i} /> : null;
}

function PhotoView({ links, i }: { links: SessionLink[]; i: number }) {
  const u = useFile(photoIdOf(links[i]));
  const [zoom, setZoom] = useState(0); // 0 = entera; 1 = a lo ancho; más = ampliada
  const go = (d: number) => { if (links[i + d]) { setZoom(0); set({ links, i: i + d }); } };
  const z = (d: number) => setZoom((x) => Math.max(0, Math.min(4, x + d)));
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set(null);
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
      else if (e.key === '+') z(0.5);
      else if (e.key === '-') z(-0.5);
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });
  return (
    <div className="ph-view" role="dialog" aria-label="Foto en grande">
      <div className="ph-bar">
        <button disabled={!i} onClick={() => go(-1)} aria-label="Foto anterior">◀</button>
        <span>{i + 1} / {links.length}</span>
        <button disabled={i >= links.length - 1} onClick={() => go(1)} aria-label="Foto siguiente">▶</button>
        <span className="spacer" />
        <button disabled={!zoom} onClick={() => z(-0.5)} aria-label="Alejar">−</button>
        <button onClick={() => z(zoom ? 0.5 : 1)} aria-label="Acercar">＋</button>
        <button onClick={() => set(null)}>✕ Cerrar</button>
      </div>
      <div className={zoom ? 'ph-stage' : 'ph-stage fit'} onDoubleClick={() => setZoom(zoom ? 0 : 1)}>
        {u ? <img src={u} alt={links[i].title ?? 'Foto'} style={zoom ? { width: `${zoom * 100}%` } : undefined} /> : <p>{u === null ? MISSING : 'Cargando…'}</p>}
      </div>
    </div>
  );
}
