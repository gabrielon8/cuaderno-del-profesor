import { COLLECTIONS, SCHEMA_ID, type Doc, type Meta, emptyDoc } from './types';

/** ¿Gana a sobre b? Más reciente gana; en empate decide el id de dispositivo (determinista). */
export function newer(a: Meta, b: Meta): boolean {
  return a._ts !== b._ts ? a._ts > b._ts : a._dev > b._dev;
}

/**
 * Fusiona dos copias del cuaderno registro a registro. Es conmutativa e
 * idempotente: da igual en qué orden se sincronicen los dispositivos.
 * Si en dos dispositivos se cambia la MISMA nota sin conexión, gana la última.
 */
export function mergeDocs(a: Doc, b: Doc): Doc {
  const out = emptyDoc();
  for (const c of COLLECTIONS) {
    const res: Record<string, any> = { ...(a[c] ?? {}) };
    for (const [id, rb] of Object.entries(b[c] ?? {})) {
      const ra = res[id];
      if (!ra || newer(rb as Meta, ra)) res[id] = rb;
    }
    (out as any)[c] = res;
  }
  return out;
}

/** Comprueba la forma mínima de un archivo antes de aceptarlo. */
export function validateDoc(x: unknown): Doc {
  if (!x || typeof x !== 'object') throw new Error('El archivo no es un objeto JSON.');
  const d = x as any;
  if (d.schema !== SCHEMA_ID) throw new Error(`Esquema desconocido: ${d.schema ?? '(ninguno)'}`);
  const out = emptyDoc();
  for (const c of COLLECTIONS) {
    const coll = d[c] ?? {};
    if (typeof coll !== 'object' || Array.isArray(coll)) throw new Error(`«${c}» debe ser un objeto id → registro.`);
    for (const [id, r] of Object.entries<any>(coll)) {
      if (!r || r.id !== id) throw new Error(`En «${c}», el registro ${id} no tiene id igual a su clave.`);
      if (typeof r._ts !== 'number') throw new Error(`En «${c}», el registro ${id} no tiene _ts numérico.`);
      if (typeof r._dev !== 'string') r._dev = 'desconocido';
    }
    (out as any)[c] = coll;
  }
  return out;
}

/** Borra definitivamente los registros borrados hace más de `days` días. */
export function compact(doc: Doc, days = 90, now = Date.now()): Doc {
  const limit = now - days * 864e5;
  const out = { ...doc };
  for (const c of COLLECTIONS) {
    out[c] = Object.fromEntries(
      Object.entries(doc[c]).filter(([, r]) => !(r._del && r._ts < limit)),
    ) as any;
  }
  return out;
}
