import { useState } from 'react';
import { live } from '../model/grading';
import { transact, uid } from '../model/store';
import type { Doc } from '../model/types';
import { Modal } from './Modal';

/**
 * «Pedir a Claude»: el maestro escribe lo que quiere (crear columnas, rúbricas,
 * informes…). Se guarda en el cuaderno, llega a Drive, y Claude lo hace la próxima
 * vez que se le pida en un chat («revisa mis peticiones del cuaderno»).
 */
export function RequestsModal({ doc, groupId, notebookId, onClose }: { doc: Doc; groupId?: string; notebookId?: string; onClose: () => void }) {
  const [text, setText] = useState('');
  const where = notebookId ? `${doc.groups[doc.notebooks[notebookId]?.groupId]?.name ?? ''} · ${doc.notebooks[notebookId]?.subject}` : groupId ? doc.groups[groupId]?.name : '';
  const list = live(doc.requests)
    .filter((r) => (notebookId ? r.notebookId === notebookId : groupId ? r.groupId === groupId : true))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const send = () => {
    const t = text.trim();
    if (!t) return;
    transact('Petición a Claude', (tx) => tx.put('requests', {
      id: uid('q_'), text: t, createdAt: new Date().toISOString(), status: 'pendiente',
      groupId: groupId ?? (notebookId ? doc.notebooks[notebookId]?.groupId : undefined), notebookId,
    }));
    setText('');
  };
  return (
    <Modal wide title={`Pedir a Claude${where ? ' · ' + where : ''}`} onClose={onClose}>
      <p className="hint">Escribe lo que necesites, como se lo dirías a un compañero. Se guarda en tu cuaderno y en Drive.
        Luego abre un chat con Claude y dile «revisa mis peticiones del cuaderno»: lo hará y los cambios aparecerán aquí solos.</p>
      <label className="field">
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="Ej.: Crea en el Tema 2 de Inglés una columna de Speaking del 10 % con una rúbrica sobre el verbo to be."
          onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && send()} />
      </label>
      <div className="chips">
        {[
          'Prepárame el informe para la junta de evaluación de este trimestre.',
          'Redacta un comentario para el boletín de cada alumno.',
          'Hazme una valoración del grupo con puntos fuertes y débiles.',
          'Crea una rúbrica de expresión escrita para 3.º.',
        ].map((t) => <button key={t} className="chip" onClick={() => setText(t)}>{t}</button>)}
      </div>
      <div className="row"><button className="primary" disabled={!text.trim()} onClick={send}>Guardar petición</button></div>
      <h4>Peticiones</h4>
      <ul className="requests">
        {list.map((r) => (
          <li key={r.id} className={`req ${r.status === 'pendiente' ? 'pend' : r.status === 'hecho' ? 'done' : 'fail'}`}>
            <div className="row">
              <span className="req-status">{r.status === 'pendiente' ? '⏳ Pendiente' : r.status === 'hecho' ? '✓ Hecho' : '✕ No se pudo'}</span>
              <small className="hint">{new Date(r.createdAt).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
              <span className="spacer" />
              {r.status === 'pendiente' && <button onClick={() => transact('Quitar petición', (tx) => tx.remove('requests', r.id))}>Quitar</button>}
            </div>
            <p>{r.text}</p>
            {r.answer && <p className="answer">Claude: {r.answer}</p>}
          </li>
        ))}
        {!list.length && <li className="hint">Aún no hay peticiones.</li>}
      </ul>
    </Modal>
  );
}
