import { useEffect, useMemo, useState } from 'react';
import { applyAcciones, type Accion } from '../model/claudeActions';
import { claudeGuide } from '../model/claudeGuide';
import { docxText } from '../model/docx';
import { mailSettings, markMail, planMail, safeAuto, setMailAuto, unmarkMail, type MailMsg, type MailPlan } from '../model/mail';
import { getDoc, transact } from '../model/store';
import type { Doc } from '../model/types';
import { clientId, downloadAttachment, fetchMail, gmailOff, MAIL_LABEL, mailMsgs, useMail } from '../sync/gmail';
import { today } from './Attendance';
import { notify } from './dialogs';

const dmy = (d?: string) => (d ? d.split('-').reverse().join('/') : '');

/** Lo que haría la app, dicho en una línea. */
export function describeAccion(a: Accion): string {
  const x = a as any;
  switch (a.tipo) {
    case 'evento': return `📅 ${x.clase === 'tutoria' ? 'Tutoría' : 'Evento'} en el calendario: «${x.titulo}» el ${dmy(x.fecha)}${x.inicio ? ` a las ${x.inicio}` : ''}${x.lugar ? ` · ${x.lugar}` : ''}`;
    case 'tarea': return `✅ Tarea: «${x.texto}»${x.fecha ? ` para el ${dmy(x.fecha)}` : ''}`;
    case 'documento': return `🖨 Documento en Imprimir: ${x.clase === 'absentismo' ? 'informe de absentismo' : `«${x.titulo ?? 'documento'}»`} de ${x.alumno}`;
    default: return `${a.tipo}`;
  }
}

/** Contador del menú: correos de la etiqueta sin atender. */
export function usePendingMail(doc: Doc): number {
  const m = useMail();
  const seen = mailSettings(doc).seen;
  return m.msgs.filter((x) => !seen[x.id]).length;
}

/** Al abrir la app (y cada 30 min con ella abierta), trae el correo si ya se dio permiso; hace solo lo seguro si se pidió. */
export function startMail() {
  const run = async () => {
    await fetchMail(false);
    autoApply();
  };
  setTimeout(run, 4000);
  setInterval(run, 30 * 60 * 1000);
}

function autoApply() {
  const doc = getDoc();
  const st = mailSettings(doc);
  if (!st.auto) return;
  const t = today();
  for (const m of mailMsgs()) {
    if (st.seen[m.id]) continue;
    const p = planMail(m, doc, t);
    if (safeAuto(p)) applyAcciones(p.acciones, `correo-${m.id}`);
  }
}

export function MailView({ doc, onGo }: { doc: Doc; onGo: (where: 'prints' | 'calendar' | 'todos') => void }) {
  const m = useMail();
  const t = today();
  const st = mailSettings(doc);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => { autoApply(); }, [m.msgs]);
  useEffect(() => { if (m.phase === 'needs-login' && !m.msgs.length && !m.error) void fetchMail(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const plans = useMemo(() => new Map(m.msgs.map((x) => [x.id, planMail(x, doc, t)])), [m.msgs, doc, t]);
  const pending = m.msgs.filter((x) => !st.seen[x.id]);
  const done = m.msgs.filter((x) => st.seen[x.id]);
  const list = showAll ? m.msgs : pending;

  if (!clientId()) {
    return <div className="panel"><h2>📥 Correo</h2><p>Primero conecta Google Drive en <b>💾 Copias y datos</b>. Después vuelve aquí.</p></div>;
  }
  return (
    <div className="panel">
      <div className="toolbar">
        <h2 style={{ margin: 0 }}>📥 Correo</h2>
        <span className="spacer" />
        {m.phase !== 'off' && <button onClick={() => void fetchMail(m.phase === 'needs-login')} disabled={m.phase === 'loading'}>{m.phase === 'loading' ? 'Mirando…' : '⟳ Mirar ahora'}</button>}
      </div>
      <p className="hint">
        Correos de los últimos 30 días de la etiqueta «{MAIL_LABEL}» de tu Gmail (los copia ahí tu móvil). La app lee cada uno <b>en este
        dispositivo</b> y te propone qué hacer: reuniones al calendario, tutorías y juntas con sus papeles en 🖨 Imprimir, documentos que te
        piden y tareas con su fecha de entrega. <b>No hace nada sin tu «Sí»</b>, salvo lo que marques abajo.
      </p>

      {(m.phase === 'off' || m.phase === 'needs-login') && (
        <div className="card">
          <p><b>{m.phase === 'off' ? 'Conectar Gmail (solo lectura)' : 'Hay que volver a dar permiso a Gmail'}</b></p>
          <p className="hint">Se abrirá la ventana de Google: elige la cuenta del cuaderno y marca la casilla de <b>ver tus correos</b>. La app solo puede leer, no borra ni envía nada.</p>
          <button className="primary" onClick={() => void fetchMail(true)}>Conectar Gmail</button>
          {m.error && <p className="error">{m.error}</p>}
        </div>
      )}
      {m.phase === 'error' && <p className="error">No se pudo leer el correo: {m.error} <button onClick={() => void fetchMail(true)}>Volver a intentarlo</button></p>}

      {m.phase !== 'off' && (
        <>
          <label className="check" style={{ display: 'block', margin: '8px 0' }}>
            <input type="checkbox" checked={!!st.auto} onChange={(e) => setMailAuto(e.target.checked)} />
            {' '}Apuntar solas en el calendario las reuniones, claustros y juntas (sin preguntar). Lo demás siempre te lo pregunta.
          </label>
          {m.msgs.length > 0 && (
            <p className="hint">
              {pending.length ? `${pending.length} sin atender` : 'Todo atendido ✓'} · {done.length} ya atendidos
              {pending.length > 3 && <>{' · '}<button className="link" onClick={() => markMail(pending.filter((x) => !plans.get(x.id)!.acciones.length).map((x) => x.id), 'hecho', t)}>Marcar como vistos los que no piden nada</button></>}
              {' · '}<button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Ver solo los pendientes' : 'Ver también los atendidos'}</button>
            </p>
          )}
          {m.phase === 'ok' && !m.msgs.length && <p>No hay correos en la etiqueta «{MAIL_LABEL}» de los últimos 30 días.</p>}
          <ul className="cards" style={{ listStyle: 'none', padding: 0 }}>
            {list.map((x) => <MailCard key={x.id} msg={x} plan={plans.get(x.id)!} state={st.seen[x.id]?.st} onGo={onGo} />)}
          </ul>
          {m.phase === 'ok' && <p className="hint"><button className="link" onClick={() => gmailOff()}>Desconectar Gmail en este dispositivo</button></p>}
        </>
      )}
    </div>
  );
}

function MailCard({ msg, plan, state, onGo }: { msg: MailMsg; plan: MailPlan; state?: 'hecho' | 'ignorado'; onGo: (w: 'prints' | 'calendar' | 'todos') => void }) {
  const [open, setOpen] = useState(false);
  const t = today();
  const yes = () => {
    const r = applyAcciones(plan.acciones, `correo-${msg.id}`);
    markMail([msg.id], 'hecho', t);
    notify([...r.hecho, ...r.problemas.map((p) => '⚠ ' + p)].join('\n') || 'Ya estaba hecho.');
  };
  const askClaude = async () => {
    const text = `${claudeGuide(getDoc(), { students: true, columns: false }, t)}\n\n---\nCorreo recibido (Id del correo: ${msg.id})\nDe: ${msg.from}\nFecha: ${dmy(msg.date)}\nAsunto: ${msg.subject}\n\n${msg.text.slice(0, 6000)}\n---\nDime qué hay que hacer con este correo y prepárame las órdenes (con "correo":"${msg.id}").`;
    try { await navigator.clipboard.writeText(text); notify('✓ Copiado. Pégalo en un chat con Claude. Lo que te devuelva, pégalo en «✦ Pegar lo que te dé Claude».'); }
    catch { notify('No se pudo copiar. Abre el correo y cópialo a mano.'); }
  };
  const openAtt = async (a: MailMsg['attachments'][number]) => {
    try {
      const blob = await downloadAttachment(msg.id, a);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = a.name; link.target = '_blank';
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { notify('No se pudo abrir el adjunto: ' + (e as Error).message); }
  };
  /** Usa el Word adjunto como texto del documento de cada alumno (o crea uno libre si aún no estaba). */
  const useAsTemplate = async (a: MailMsg['attachments'][number]) => {
    try {
      const text = await docxText(await downloadAttachment(msg.id, a));
      const docs = plan.acciones.filter((x) => x.tipo === 'documento');
      if (!docs.length) { notify('Este correo no nombra a ningún alumno. Prepara el documento en 🖨 Imprimir y pega allí el texto de la plantilla.'); return; }
      const clean = msg.id.replace(/[^A-Za-z0-9]/g, '');
      const withText = docs.map((d) => ({ ...d, texto: `${(d as any).alumno}\n\n${text}` }) as Accion);
      applyAcciones(withText, `correo-${msg.id}`);
      // Si ya estaban hechos, se les cambia el texto.
      docs.forEach((d, i) => {
        const id = `pr_c_m${clean}_documento${i ? i + 1 : ''}`;
        if (getDoc().prints?.[id]) transact('Plantilla del correo', (tx) => tx.patch('prints', id, { text: `${(d as any).alumno}\n\n${text}`, title: a.name.replace(/\.docx$/i, '') }));
      });
      markMail([msg.id], 'hecho', t);
      notify(`✓ La plantilla «${a.name}» está en 🖨 Imprimir, una por alumno, para que la completes.`);
    } catch (e) { notify('No se pudo leer el Word: ' + (e as Error).message); }
  };
  return (
    <li className="card" style={{ marginBottom: 10, opacity: state ? 0.75 : 1 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <b>{msg.subject || '(sin asunto)'}</b>
        <span className="hint">{msg.from} · {dmy(msg.date)}</span>
        {state && <span className="tag">{state === 'hecho' ? '✓ Atendido' : 'Descartado'}</span>}
      </div>
      <p style={{ margin: '6px 0' }}>{plan.acciones.length ? '✦ ' : '❔ '}{plan.summary}</p>
      {plan.acciones.length > 0 && <ul style={{ margin: '4px 0 6px 18px' }}>{plan.acciones.map((a, i) => <li key={i}>{describeAccion(a)}</li>)}</ul>}
      {plan.notes.map((n, i) => <p key={i} className="hint" style={{ margin: '2px 0' }}>⚠ {n}</p>)}
      {msg.attachments.length > 0 && (
        <p style={{ margin: '4px 0' }}>📎 {msg.attachments.map((a) => (
          <span key={a.attId} style={{ marginRight: 10 }}>
            <button className="link" onClick={() => void openAtt(a)}>{a.name}</button>
            {/\.docx$/i.test(a.name) && plan.acciones.some((x) => x.tipo === 'documento') && <> · <button className="link" onClick={() => void useAsTemplate(a)}>usar como plantilla</button></>}
          </span>
        ))}</p>
      )}
      <div className="toolbar" style={{ marginTop: 6 }}>
        {!state && plan.acciones.length > 0 && <button className="primary" onClick={yes}>✓ Sí, hazlo</button>}
        {!state && <button onClick={() => markMail([msg.id], plan.acciones.length ? 'ignorado' : 'hecho', t)}>{plan.acciones.length ? '✕ No hace falta' : '✓ Visto'}</button>}
        {!plan.acciones.length && !state && <button onClick={() => onGo('prints')}>🖨 Preparar documento</button>}
        <button onClick={() => void askClaude()}>✦ Preguntar a Claude</button>
        <button onClick={() => setOpen(!open)}>{open ? 'Ocultar correo' : 'Ver correo'}</button>
        {state && <button className="link" onClick={() => unmarkMail(msg.id)}>Marcar como pendiente</button>}
        {state === 'hecho' && plan.acciones.length > 0 && <button className="link" onClick={() => onGo(plan.acciones.some((a) => a.tipo === 'documento') ? 'prints' : plan.acciones.some((a) => a.tipo === 'evento') ? 'calendar' : 'todos')}>Ir a verlo →</button>}
      </div>
      {open && <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 360, overflow: 'auto', background: 'var(--bg2, #f6f6f6)', color: 'inherit', padding: 8, borderRadius: 6 }}>{msg.text}</pre>}
    </li>
  );
}
