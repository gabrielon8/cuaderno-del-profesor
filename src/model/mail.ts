import { getDoc, transact } from './store';
import type { Doc } from './types';

/**
 * Correos de EducaMadrid ya atendidos. Los lee Claude (tarea programada o chat) desde la etiqueta «EducaMadrid» de la
 * Gmail del cuaderno y deja las órdenes con `correo: <id del mensaje>` (src/model/claudeActions.ts): los ids de lo que
 * se crea salen de ese id, así que aplicarlo dos veces no duplica nada.
 */

// ---------- Qué correos se han atendido (se guarda con el cuaderno, para todos los dispositivos) ----------

export type MailState = 'hecho' | 'ignorado';
export interface MailSettings { seen: Record<string, { st: MailState; at: string }>; auto?: boolean }
const SID = 'correo';

export function mailSettings(doc: Doc = getDoc()): MailSettings {
  const s = doc.settings?.[SID]?.mail;
  return { seen: s?.seen ?? {}, auto: s?.auto ?? false };
}

/** Apunta que ese correo ya está atendido (o descartado). Se olvidan los de hace más de 90 días. */
export function markMail(ids: string[], st: MailState, today: string) {
  if (!ids.length) return;
  const cur = mailSettings();
  const limit = new Date(Date.parse(today + 'T12:00:00Z') - 90 * 864e5).toISOString().slice(0, 10);
  const seen = Object.fromEntries(Object.entries(cur.seen).filter(([, v]) => v.at >= limit));
  for (const id of ids) seen[id] = { st, at: today };
  const exists = !!getDoc().settings?.[SID];
  transact(st === 'hecho' ? 'Correo atendido' : 'Correo descartado', (tx) => {
    if (exists) tx.patch('settings', SID, { mail: { ...cur, seen } });
    else tx.put('settings', { id: SID, mail: { ...cur, seen } } as any);
  }, { auto: true });
}
