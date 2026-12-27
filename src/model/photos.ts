// Fotos de una clase (páginas del libro, fichas): van como enlaces de la sesión «foto:<id del archivo>».
// El archivo se guarda aparte (files.ts) y, con Drive conectado, llega a los demás dispositivos.
import { saveSession, sessionAt } from './planner';
import { getDoc } from './store';
import type { SessionLink } from './types';

export const PHOTO_SCHEME = 'foto:';
export const photoIdOf = (l: SessionLink) => (l.url.startsWith(PHOTO_SCHEME) ? l.url.slice(PHOTO_SCHEME.length) : null);
export const photoLink = (fileId: string, name?: string): SessionLink => ({ url: `${PHOTO_SCHEME}${fileId}`, title: name?.trim() || 'Foto' });

/** Añade fotos a una clase, mirando lo que tiene guardado en ese momento (subirlas tarda). */
export function addSessionPhotos(date: string, periodId: string, links: SessionLink[]) {
  if (!links.length) return;
  saveSession(date, periodId, { links: [...(sessionAt(getDoc(), date, periodId)?.links ?? []), ...links] });
}
