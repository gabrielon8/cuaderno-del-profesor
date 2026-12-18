import { useRef, useState } from 'react';
import {
  CHECKLIST_PRESETS, DEFAULT_STATES, STEPS, addItem, columnsOf, createChecklist, fillItem, itemSummary, listsOf, markOf, moveItem,
  nextState, patchChecklist, removeChecklist, removeItem, setMark, stateOf, updateItem,
} from '../model/checklists';
import { live } from '../model/grading';
import type { CheckItem, CheckState, Checklist, Doc, Student } from '../model/types';
import { ask } from './dialogs';
import { fullName } from './Grid';
import { Modal, PromptModal } from './Modal';

const KEY = 'cuaderno-lista-abierta';

/** Listas de control de un grupo: casillas por alumno (autorizaciones, material, excursiones…). */
export function ChecklistsView({ doc, groupId }: { doc: Doc; groupId: string }) {
  const lists = listsOf(doc, groupId);
  const students = live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  const [sel, setSelRaw] = useState<string | null>(() => localStorage.getItem(`${KEY}-${groupId}`));
  const setSel = (id: string | null) => { setSelRaw(id); if (id) localStorage.setItem(`${KEY}-${groupId}`, id); };
  const list = lists.find((l) => l.id === sel) ?? lists[0];
  const [creating, setCreating] = useState(false);
  const [settings, setSettings] = useState(false);
  const [newItemOpen, setNewItemOpen] = useState(false);
  const [editItem, setEditItem] = useState<CheckItem | null>(null);
  const [noteFor, setNoteFor] = useState<{ col: string; label: string; s: Student } | null>(null);
  const hasSteps = !!list?.items.some((it) => it.subs?.length);
  const press = useRef<number | null>(null);
  const pressed = useRef(false);

  return (
    <div className="panel checklists">
      <div className="toolbar wrap">
        {lists.map((l) => (
          <button key={l.id} className={list?.id === l.id ? 'chip on' : 'chip'} onClick={() => setSel(l.id)}>☑ {l.name}</button>
        ))}
        <button onClick={() => setCreating(true)}>+ Nueva lista</button>
        <span className="spacer" />
        {list && <>
          <button className="primary" onClick={() => setNewItemOpen(true)}>+ Casilla</button>
          <button onClick={() => setSettings(true)}>⚙ Lista</button>
        </>}
      </div>

      {!list && (
        <div className="empty-state">
          <p><b>Listas de control</b>: un ✓ por alumno para lo que vaya surgiendo (autorizaciones, material, excursiones, documentos…).</p>
          <p>Las casillas se añaden, se cambian de nombre o se quitan cuando quieras.</p>
          <button className="primary" onClick={() => setCreating(true)}>+ Crear la primera lista</button>
        </div>
      )}

      {list && !students.length && <p className="hint">Este grupo aún no tiene alumnos.</p>}

      {list && students.length > 0 && (
        <>
          <p className="hint legend">
            Toca una casilla para cambiarla: {list.states.map((s) => <span key={s.key} className="ck-legend" style={{ background: s.color }}>{s.symbol} {s.label}</span>)} · vacío.
            {' '}Mantén pulsado (o clic derecho) para añadir una nota.
          </p>
          <div className="table-wrap">
            <table className="list checklist">
              <thead>
                <tr>
                  <th className="name" rowSpan={hasSteps ? 2 : 1}>Alumno</th>
                  {list.items.map((it) => (
                    <th key={it.id} className="ck-head" colSpan={columnsOf(it).length} rowSpan={hasSteps && !it.subs?.length ? 2 : 1}>
                      <button className="head-btn" onClick={() => setEditItem(it)} title="Cambiar, pasos, mover, marcar a todos o quitar">
                        {it.name}{it.date && <small> · {it.date.split('-').reverse().slice(0, 2).join('/')}</small>}
                        {!it.subs?.length && <Count doc={doc} list={list} col={it.id} students={students} />}
                      </button>
                    </th>
                  ))}
                  <th rowSpan={hasSteps ? 2 : 1}><button className="small" onClick={() => setNewItemOpen(true)} title="Añadir casilla">＋</button></th>
                </tr>
                {hasSteps && <tr>
                  {list.items.filter((it) => it.subs?.length).flatMap((it) => columnsOf(it).map((c) => (
                    <th key={c.key} className="ck-sub">{c.label}<Count doc={doc} list={list} col={c.key} students={students} /></th>
                  )))}
                </tr>}
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id}>
                    <td className="name">{fullName(s)}</td>
                    {list.items.flatMap((it) => columnsOf(it).map((c) => {
                      const m = markOf(doc, c.key, s.id);
                      const st = stateOf(list, m?.value);
                      return (
                        <td key={c.key} className={`ck-cell${c.step > 0 ? ' step' : ''}`} style={st ? { background: st.color + '33' } : undefined}
                          title={[c.label, m?.note ?? st?.label].filter(Boolean).join(' · ')}>
                          <button
                            className="cell-btn"
                            style={st ? { color: st.color } : undefined}
                            onClick={() => { if (pressed.current) { pressed.current = false; return; } setMark(list.id, c.key, s.id, nextState(list, m?.value)); }}
                            onContextMenu={(e) => { e.preventDefault(); setNoteFor({ col: c.key, label: c.label ? `${it.name} (${c.label})` : it.name, s }); }}
                            onPointerDown={() => { pressed.current = false; press.current = window.setTimeout(() => { pressed.current = true; setNoteFor({ col: c.key, label: c.label ? `${it.name} (${c.label})` : it.name, s }); }, 550); }}
                            onPointerUp={() => press.current && clearTimeout(press.current)}
                            onPointerLeave={() => press.current && clearTimeout(press.current)}
                          >{st?.symbol ?? ''}</button>
                          {m?.note && <span className="mark" />}
                        </td>
                      );
                    }))}
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!list.items.length && <p className="hint">Esta lista no tiene casillas todavía. Pulsa «+ Casilla».</p>}
        </>
      )}

      {creating && <NewListModal groupId={groupId} onClose={() => setCreating(false)} onCreated={setSel} />}
      {newItemOpen && list && <ItemModal title="Nueva casilla" onClose={() => setNewItemOpen(false)}
        onSave={(name, date, subs) => addItem(list.id, name, date, subs)} />}
      {editItem && list && <ItemModal title="Casilla" item={editItem} list={list} students={students} doc={doc} onClose={() => setEditItem(null)}
        onSave={(name, date, subs) => updateItem(list.id, editItem.id, { name, date, subs })} />}
      {settings && list && <ListSettings list={list} onClose={() => setSettings(false)} onDeleted={() => setSel(null)} />}
      {noteFor && list && <PromptModal title={`Nota · ${noteFor.label} · ${noteFor.s.firstName}`} multiline
        initial={markOf(doc, noteFor.col, noteFor.s.id)?.note ?? ''}
        onOk={(t) => setMark(list.id, noteFor.col, noteFor.s.id, markOf(doc, noteFor.col, noteFor.s.id)?.value ?? null, t.trim() || null)}
        onClose={() => setNoteFor(null)} okLabel="Guardar" />}
    </div>
  );
}

function Count({ doc, list, col, students }: { doc: Doc; list: Checklist; col: string; students: Student[] }) {
  const sum = itemSummary(doc, list, col, students);
  return <span className={sum.total && sum.done === sum.total ? 'ck-count ok' : 'ck-count'} title={sum.missing.length ? `Faltan: ${sum.missing.map((s) => s.firstName).join(', ')}` : 'Todos'}>{sum.done}/{sum.total}</span>;
}

function NewListModal({ groupId, onClose, onCreated }: { groupId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [items, setItems] = useState('');
  const [steps, setSteps] = useState(false);
  const create = () => {
    if (!name.trim()) return;
    onCreated(createChecklist(groupId, name, items.split(/\n|,/).map((s) => s.trim()).filter(Boolean), undefined, steps ? STEPS : undefined));
    onClose();
  };
  return (
    <Modal title="Nueva lista de control" onClose={onClose} actions={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={create} disabled={!name.trim()}>Crear</button>
    </>}>
      <p className="hint">Para empezar rápido:</p>
      <div className="row wrap">
        {CHECKLIST_PRESETS.map((p) => <button key={p.name} className="chip" onClick={() => { setName(p.name); setItems(p.items.join('\n')); setSteps(!!p.steps); }}>{p.name}</button>)}
      </div>
      <label className="field"><span>Nombre</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Autorizaciones, Material, Excursión al museo…" /></label>
      <label className="field"><span>Casillas (una por línea; puedes añadir más luego)</span>
        <textarea rows={4} value={items} onChange={(e) => setItems(e.target.value)} placeholder={'Autorización\nPagado'} />
      </label>
      <StepsField on={steps} onChange={setSteps} />
      <small className="hint">Cada casilla se marca con ✓ Sí · ✗ No · ⏳ Pendiente. Los estados se cambian en «⚙ Lista».</small>
    </Modal>
  );
}

function ItemModal({ title, item, list, students, doc, onSave, onClose }: {
  title: string; item?: CheckItem; list?: Checklist; students?: Student[]; doc?: Doc;
  onSave: (name: string, date?: string, subs?: string[]) => void; onClose: () => void;
}) {
  const [name, setName] = useState(item?.name ?? '');
  const [date, setDate] = useState(item?.date ?? '');
  const [subs, setSubs] = useState<string[]>(item?.subs ?? []);
  const save = () => {
    if (!name.trim()) return;
    const clean = subs.map((x) => x.trim()).filter(Boolean);
    onSave(name.trim(), date || undefined, clean.length >= 2 ? clean : undefined); onClose();
  };
  const cols = item ? columnsOf(item) : [];
  const done = list?.states.find((s) => s.done) ?? list?.states[0];
  return (
    <Modal title={title} onClose={onClose} actions={<>
      {item && list && <button className="danger" onClick={async () => {
        if (await ask(`¿Quitar la casilla «${item.name}» y sus marcas? (Se puede deshacer con ↶)`)) { removeItem(list.id, item.id); onClose(); }
      }}>Quitar casilla</button>}
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save} disabled={!name.trim()}>Guardar</button>
    </>}>
      <label className="field"><span>Nombre</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="Autorización excursión, Libro de Inglés…" /></label>
      <label className="field"><span>Fecha (opcional: para cuándo)</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="field-inline"><input type="checkbox" checked={subs.length > 0} onChange={(e) => setSubs(e.target.checked ? [...STEPS] : [])} /> Con pasos (p. ej. <b>Entregada</b> y <b>Devuelta</b>, cada uno con su marca)</label>
      {subs.length > 0 && <div className="row wrap">
        {subs.map((x, i) => <input key={i} className="sub-name" value={x} onChange={(e) => setSubs(subs.map((y, j) => (j === i ? e.target.value : y)))} />)}
        <button className="small" onClick={() => setSubs([...subs, 'Otro paso'])}>+ Paso</button>
        {subs.length > 2 && <button className="small" onClick={() => setSubs(subs.slice(0, -1))}>− Paso</button>}
      </div>}
      {item && list && students && doc && <>
        <div className="row wrap">
          <button onClick={() => moveItem(list.id, item.id, -1)}>← Mover</button>
          <button onClick={() => moveItem(list.id, item.id, 1)}>Mover →</button>
        </div>
        {cols.map((c) => {
          const sum = itemSummary(doc, list, c.key, students);
          return (
            <div key={c.key} className="ck-sum">
              <p><b>{c.label || 'Casilla'}: {sum.done} de {sum.total}</b>{c.step > 0 && <small className="hint"> (de los que tienen «{cols[c.step - 1].label}»)</small>}.
                {sum.missing.length > 0 && <> Faltan: {sum.missing.map((s) => s.firstName).join(', ')}.</>}</p>
              <div className="row wrap">
                {done && <button className="small" onClick={() => fillItem(list.id, c.key, c.step > 0 ? students.filter((s) => list.states.find((x) => x.key === markOf(doc, cols[c.step - 1].key, s.id)?.value)?.done) : students, done.key)}>{done.symbol} a los que están vacíos</button>}
                <button className="small" onClick={async () => { if (await ask(`¿Vaciar «${c.label || item.name}» para toda la clase?`)) fillItem(list.id, c.key, students, null, false); }}>Vaciar</button>
              </div>
            </div>
          );
        })}
      </>}
    </Modal>
  );
}

function StepsField({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return <label className="field-inline"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /> Cada casilla con dos pasos: <b>Entregada</b> y <b>Devuelta</b> (se pueden cambiar luego)</label>;
}

function ListSettings({ list, onClose, onDeleted }: { list: Checklist; onClose: () => void; onDeleted: () => void }) {
  const [name, setName] = useState(list.name);
  const [states, setStates] = useState<CheckState[]>(list.states.map((s) => ({ ...s })));
  const set = (i: number, p: Partial<CheckState>) => setStates(states.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const save = () => {
    const clean = states.filter((s) => s.symbol.trim() || s.label.trim());
    patchChecklist(list.id, { name: name.trim() || list.name, states: clean.length ? clean : DEFAULT_STATES }, 'Cambiar la lista');
    onClose();
  };
  return (
    <Modal title="⚙ Lista de control" onClose={onClose} actions={<>
      <button className="danger" onClick={async () => {
        if (await ask(`¿Borrar la lista «${list.name}» con todas sus casillas y marcas? (Se puede deshacer con ↶)`)) { removeChecklist(list.id); onDeleted(); onClose(); }
      }}>Borrar lista</button>
      <span className="spacer" />
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" onClick={save}>Guardar</button>
    </>}>
      <label className="field"><span>Nombre</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <p><b>Estados de las casillas</b> <small className="hint">(al tocar una casilla pasa de uno a otro, en este orden)</small></p>
      <table className="list states">
        <thead><tr><th>Símbolo</th><th>Nombre</th><th>Color</th><th title="Cuenta como hecho en el recuento">Hecho</th><th /></tr></thead>
        <tbody>
          {states.map((s, i) => (
            <tr key={s.key}>
              <td><input className="sym" value={s.symbol} onChange={(e) => set(i, { symbol: e.target.value })} /></td>
              <td><input value={s.label} onChange={(e) => set(i, { label: e.target.value })} /></td>
              <td><input type="color" value={s.color} onChange={(e) => set(i, { color: e.target.value })} /></td>
              <td><input type="checkbox" checked={!!s.done} onChange={(e) => set(i, { done: e.target.checked })} /></td>
              <td><button className="small" onClick={() => setStates(states.filter((_, j) => j !== i))} title="Quitar">✕</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button onClick={() => setStates([...states, { key: `e${Date.now().toString(36)}`, symbol: '•', label: 'Nuevo estado', color: '#1565c0' }])}>+ Estado</button>
      <small className="hint">Ejemplos: «½ Pagado a medias», «📄 Falta firmar». Si quitas un estado, las casillas que lo tenían se ven vacías.</small>
    </Modal>
  );
}
