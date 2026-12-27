import { useState } from 'react';
import { prepareTutoria, prepText } from '../model/tutoriaPrep';
import { useStore } from '../model/store';
import { Modal } from './Modal';

const dmy = (d: string) => d.split('-').reverse().join('/');

/** «Preparar tutoría»: lo importante del alumno para hablar con la familia, sin notas numéricas. */
export function TutoriaPrepModal({ studentId, onClose }: { studentId: string; onClose: () => void }) {
  const { doc } = useStore();
  const p = prepareTutoria(doc, studentId);
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(prepText(p)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* sin portapapeles */ } };
  const List = ({ xs, empty }: { xs: string[]; empty?: string }) =>
    xs.length ? <ul>{xs.map((x, i) => <li key={i}>{x}</li>)}</ul> : empty ? <p className="hint">{empty}</p> : null;
  return (
    <Modal wide title={`🗒 Preparar tutoría · ${p.name}`} onClose={onClose} actions={<>
      <button onClick={copy}>{copied ? '✓ Copiado' : '📋 Copiar el guion'}</button>
      <span className="spacer" />
      <button className="primary" onClick={onClose}>Cerrar</button>
    </>}>
      <p className="hint">Sale de lo que tienes apuntado (puntos fuertes, a mejorar, anotaciones, comentarios de los exámenes, junta, asistencia, listas y tutorías anteriores). Sin notas numéricas. Si quieres un informe redactado, pídeselo a Claude en el chat: «prepárame la tutoría de {p.name.split(' ')[0]}».</p>
      <div className="prep pv-nota">
        <section className="good"><h4>1. Empezar por lo que va bien</h4><List xs={p.good} empty="No hay puntos fuertes apuntados: piensa uno antes de la reunión." /></section>
        {p.subjects.length > 0 && <section><h4>2. Cómo va en cada área</h4><List xs={p.subjects.map((x) => `${x.subject}: ${x.how}${x.comp ? ' (compensatoria)' : ''}`)} /></section>}
        {p.repeated.length > 0 && <section className="work"><h4>3. Lo que se repite (lo más importante)</h4><List xs={p.repeated} /></section>}
        <section className="work"><h4>{p.repeated.length ? 'Otras cosas a trabajar' : '3. Lo que hay que trabajar'}</h4><List xs={p.work} empty="Nada apuntado." /></section>
        <section><h4>4. Actitud y asistencia</h4><List xs={[p.behaviour, p.attendance].filter(Boolean) as string[]} /></section>
        {p.lastAgreements && <section><h4>5. Acuerdos de la última tutoría ({dmy(p.lastAgreements.date)})</h4><p className="pre">{p.lastAgreements.text}</p></section>}
        {p.pending.length > 0 && <section><h4>Pendiente de entregar</h4><List xs={p.pending} /></section>}
        <section><h4>Preguntas y propuestas para la familia</h4><List xs={p.questions} /></section>
        {p.other.length > 0 && <section><h4>Otros datos</h4><List xs={p.other} /></section>}
        {p.private.length > 0 && <section className="private"><h4>🔒 Solo para ti (no leer tal cual)</h4><List xs={p.private} /></section>}
      </div>
    </Modal>
  );
}
