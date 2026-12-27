import { useSyncExternalStore } from 'react';

// Estado del modo privacidad de este dispositivo (se recuerda al recargar).
// «blur»: la app normal con las notas borrosas; lo que hay que tapar lleva la clase «pv-nota»
// o está en la lista de styles.css (html.pv-blur). Los demás modos pintan otra pantalla (Privacy.tsx).

export type PrivacyMode = 'blur' | 'clase' | 'notas' | 'alumno';
export const PRIVACY_MODES: { k: PrivacyMode; label: string; help: string }[] = [
  { k: 'blur', label: '🌫 Notas borrosas', help: 'La app de siempre, para moverte por donde quieras, con todas las notas desenfocadas. Si pinchas en un alumno, su ficha enseña solo las suyas.' },
  { k: 'clase', label: '📺 Solo la clase', help: 'Para proyectar: las clases de hoy con sus fotos, enlaces y deberes. Ningún dato de alumnos, salvo el nombre al sacar a uno al azar o hacer equipos.' },
  { k: 'notas', label: '🙈 Sin notas', help: 'Solo la clase, pasar lista y el cuaderno con los nombres y las notas tapadas.' },
  { k: 'alumno', label: '👤 Un solo alumno', help: 'Para enseñarle sus notas a un alumno en tu mesa sin que vea las de los demás.' },
];
const KEY = 'cuaderno-privacidad';
const read = (): PrivacyMode | null => { try { const v = localStorage.getItem(KEY); return PRIVACY_MODES.some((m) => m.k === v) ? (v as PrivacyMode) : null; } catch { return null; } };
let mode: PrivacyMode | null = read();
let held: (() => void)[] = [];
const subs = new Set<() => void>();
const paint = () => { if (typeof document !== 'undefined') document.documentElement.classList.toggle('pv-blur', mode === 'blur'); };
paint();
export const isPrivate = () => mode !== null;
export const isBlurred = () => mode === 'blur';
export function setPrivacy(m: PrivacyMode | null) {
  mode = m;
  try { if (m) localStorage.setItem(KEY, m); else localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ }
  paint();
  subs.forEach((s) => s());
  if (!m) { const h = held; held = []; h.forEach((f) => f()); }
}
/** Avisos que pueden llevar notas o datos de alumnos: con la privacidad puesta esperan a que se quite. */
export function whenPublic(f: () => void) { if (mode) held.push(f); else f(); }
export const usePrivacy = () => useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => mode);
