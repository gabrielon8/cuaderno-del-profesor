import { useRef, useState } from 'react';
import { driveNow } from '../sync/sync';
import { importTickets, type Ticket } from '../model/tickets';
import { addCategory, categories, categoryOf, importMovements, readBankFile, setCategory, type Movement } from '../model/bank';
import { live } from '../model/grading';
import { addExpense, euros, monthExpenses, parseExpense, removeExpense, total } from '../model/midia';
import type { Doc } from '../model/types';
import { budgets, fixedExpenses, setBudget } from '../model/vida';
import { today } from './today';
import { Fold } from './Fold';
import { Modal } from './Modal';

const shift = (month: string, n: number) => { const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
const short = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

export function Gastos({ doc }: { doc: Doc }) {
  const t = today();
  const [month, setMonth] = useState(t.slice(0, 7));
  const [spend, setSpend] = useState('');
  const [msg, setMsg] = useState('');
  const [period, setPeriod] = useState<'mes' | 'año' | 'todo'>('mes');
  const [open_, setOpen] = useState<string[]>([]);
  const [preview, setPreview] = useState<Movement[] | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const year = month.slice(0, 4);
  const list = monthExpenses(doc, period === 'mes' ? month : period === 'año' ? year : '');
  const cats = categories(doc);
  const sections = cats.map((c) => { const items = list.filter((x) => categoryOf(doc, x) === c); return { c, items, sum: total(items) }; })
    .filter((x) => x.items.length).sort((a, b) => b.sum - a.sum);
  const sum = total(list);
  const limits = period === 'mes' ? budgets(doc) : {};
  const fixed = fixedExpenses(doc, t).slice(0, 6);
  const limit = (c: string) => {
    const v = window.prompt(`Tope al mes para «${c}» en euros (vacío para quitarlo):`, budgets(doc)[c] ? String(budgets(doc)[c]) : '');
    if (v !== null) setBudget(c, Number(v.replace(',', '.')) || 0);
  };
  const prev = period === 'mes' ? total(monthExpenses(doc, shift(month, -1))) : 0;
  const move = (n: number) => setMonth(shift(month, period === 'año' ? 12 * n : n));
  const change = (id: string, value: string) => {
    if (value !== '+') { setCategory(id, value); return; }
    const name = addCategory(window.prompt('Nombre de la sección (por ejemplo, Perro o Regalos):') ?? '');
    if (name) setCategory(id, name);
  };
  const save = () => {
    const x = parseExpense(spend);
    if (x) { addExpense(x.amount, x.text, t); setSpend(''); setMsg(''); setMonth(t.slice(0, 7)); } else setMsg('Pon el importe, por ejemplo «12,50 café».');
  };
  const open = async (f: File) => {
    setMsg('');
    try {
      const m = await readBankFile(f);
      if (m.length) setPreview(m); else setMsg('No hay movimientos en ese archivo.');
    } catch (e: any) { setMsg(e?.message ?? 'No he podido leer el archivo.'); }
  };
  const confirm = () => {
    const r = importMovements(preview!);
    const last = preview!.map((x) => x.date).sort().pop()!;
    setMonth(last.slice(0, 7)); setPreview(null); setPeriod('mes');
    setMsg(`${r.added} gastos nuevos.${r.repeated ? ` ${r.repeated} ya estaban.` : ''}${r.byHand ? ` ${r.byHand} ya los habías apuntado a mano.` : ''}`);
  };
  const spent = preview?.filter((x) => x.amount < 0) ?? [];
  const dates = spent.map((x) => x.date).sort();

  const tickets = async () => {
    const api = driveNow();
    if (!api?.findByName) { setMsg('Conecta Google Drive en «Copias y datos».'); return; }
    setMsg('Buscando en «Mis tickets»…');
    try {
      const f = await api.findByName('Lista de Mis tickets (no borrar).json');
      if (!f) { setMsg('No encuentro la lista de «Mis tickets». Si usa otro correo, comparte ese archivo con la cuenta de Google de esta app.'); return; }
      const d = await api.readJson(f.id) as { tickets?: Ticket[] };
      const n = importTickets(d.tickets ?? []);
      setMsg(n ? `Traídos ${n} gastos.` : 'No hay tickets nuevos.');
    } catch (e) { setMsg(`No he podido leerlo: ${(e as Error).message}`); }
  };

  return (
    <Fold id="gastos" className="midia-money c-money" title={<>💶 Gastos <small>{euros(sum)}</small></>}>
      <div className="seg">
        {(['mes', 'año', 'todo'] as const).map((p) => <button key={p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{p === 'mes' ? 'Mes' : p === 'año' ? 'Año' : 'Todo'}</button>)}
      </div>
      <div className="toolbar">
        {period !== 'todo' && <>
          <button onClick={() => move(-1)}>◀</button>
          <b>{period === 'mes' ? monthName(month) : year}</b>
          <button onClick={() => move(1)}>▶</button>
        </>}
        <button onClick={() => file.current?.click()}>📄 Subir extracto</button>
        <button onClick={tickets}>🧾 Traer de Mis tickets</button>
        <input ref={file} type="file" accept=".pdf,.csv,.xlsx,.xls,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = ''; }} />
      </div>
      {msg && <p className="midia-msg">{msg}</p>}
      {prev > 0 && list.length > 0 && <p className="hint">El mes anterior: {euros(prev)}.</p>}
      {!list.length && <p className="hint">Sin gastos. Apunta uno o sube el extracto del banco (PDF, Excel o CSV).</p>}
      {sections.map(({ c, items, sum: s }) => (
        <div key={c}>
          <button className={open_.includes(c) ? 'midia-cat on' : 'midia-cat'} aria-expanded={open_.includes(c)}
            onClick={() => setOpen(open_.includes(c) ? open_.filter((x) => x !== c) : [...open_, c])}>
            <span>{open_.includes(c) ? '▾' : '▸'} {c} <small>· {items.length} · {Math.round((s / sum) * 100)} %</small></span><b>{euros(s)}</b>
            {limits[c]
              ? <><i className={s > limits[c] ? 'over' : s > limits[c] * 0.8 ? 'near' : ''} style={{ width: `${Math.min(100, Math.round((s / limits[c]) * 100))}%` }} />
                  <small className="of">{s > limits[c] ? `Te has pasado ${euros(total([{ amount: s - limits[c] } as any]))}` : `Te quedan ${euros(total([{ amount: limits[c] - s } as any]))}`} de {euros(limits[c])}</small></>
              : <i style={{ width: `${Math.round((s / sections[0].sum) * 100)}%` }} />}
          </button>
          {open_.includes(c) && <div className="midia-sec">
            <button className="link" onClick={() => limit(c)}>{budgets(doc)[c] ? `Cambiar tope (${euros(budgets(doc)[c])})` : 'Poner tope al mes'}</button>
            {items.map((x) => (
              <div key={x.id} className="midia-row midia-mov">
                <span className="when">{short(x.date)}</span>
                <span className="grow">{x.text}
                  <select aria-label="Sección" value={c} onChange={(e) => change(x.id, e.target.value)}>
                    {cats.map((o) => <option key={o}>{o}</option>)}
                    <option value="+">+ Nueva sección…</option>
                  </select>
                </span>
                <b>{euros(x.amount)}</b>
                <button className="link" title="Borrar" onClick={() => removeExpense(x.id)}>✕</button>
              </div>
            ))}
          </div>}
        </div>
      ))}
      {fixed.length > 0 && <>
        <h4>Gastos fijos que vienen</h4>
        {fixed.map((f) => <div key={f.key} className="midia-row"><span className="when">{short(f.next)}</span><span className="grow">{f.text}</span><b>{euros(f.amount)}</b></div>)}
      </>}
      <input value={spend} placeholder="Gasto: «12,50 café» (Intro)" onChange={(e) => setSpend(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && spend.trim() && save()} />

      {preview && (
        <Modal title="Extracto del banco" onClose={() => setPreview(null)} actions={<>
          <button onClick={() => setPreview(null)}>Cancelar</button>
          <button className="primary" disabled={!spent.length} onClick={confirm}>Guardar los gastos</button>
        </>}>
          {spent.length ? (
            <>
              <p><b>{spent.length} gastos</b> del {short(dates[0])} al {short(dates[dates.length - 1])}: <b>{euros(total(spent.map((x) => ({ amount: -x.amount }) as any)))}</b>.</p>
              <p className="hint">Los ingresos ({preview.length - spent.length}) no se guardan. Comprueba que estos se ven bien:</p>
              {spent.slice(0, 6).map((x, i) => (
                <div key={i} className="midia-row"><span className="when">{short(x.date)}</span><span className="grow">{x.text}</span><b>{euros(-x.amount)}</b></div>
              ))}
              {live(doc.expenses).some((x) => x.bank) && <p className="hint">Lo que ya subiste antes no se repite.</p>}
            </>
          ) : <p>En este archivo no veo ningún gasto (importes en negativo o columna de cargos).</p>}
        </Modal>
      )}
    </Fold>
  );
}
