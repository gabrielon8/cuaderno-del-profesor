// Datos del maestro y del curso (pantalla de bienvenida y «Mis datos y curso»).
import { getDoc, transact } from './store';
import type { Doc } from './types';

export interface Profile {
  /** Nombre del maestro o la maestra, para las firmas de los documentos. */
  name?: string;
  school?: string;
  town?: string;
  /** Fechas de los tres trimestres de un curso (si no, las de serie). */
  terms?: { from: string; to: string }[];
  /** Ya ha pasado por la pantalla de bienvenida. */
  setupDone?: boolean;
  /** Empezó con la pantalla de bienvenida (maestro nuevo): no lleva nada de serie de otro maestro. */
  fresh?: boolean;
}

export const PROFILE = 'perfil';

export const profileOf = (doc: Doc = getDoc()): Profile => ((doc.settings?.[PROFILE] as any)?.profile ?? {}) as Profile;

export function saveProfile(p: Partial<Profile>, label = 'Mis datos y curso') {
  const cur = profileOf();
  transact(label, (tx) => tx.put('settings', { id: PROFILE, profile: { ...cur, ...p } } as any));
}

/** «Firma del tutor/a:» con el nombre del maestro si lo ha puesto. */
export const firmaLine = (doc: Doc) => `Firma del tutor/a:${profileOf(doc).name ? ` ${profileOf(doc).name}` : ''}`;
/** Línea «Centro: …» para los documentos, o nada. */
export const centroLines = (doc: Doc): string[] => {
  const p = profileOf(doc);
  return p.school ? [`Centro: ${p.school}${p.town ? ` (${p.town})` : ''}`] : [];
};
