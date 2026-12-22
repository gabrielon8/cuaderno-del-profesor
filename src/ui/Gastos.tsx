import { useRef, useState } from 'react';
import { CATS, categoryOf, importMovements, readBankFile, setCategory, type Movement } from '../model/bank';
import { live } from '../model/grading';
import { addExpense, euros, monthExpenses, parseExpense, removeExpense, total } from '../model/midia';
import type { Doc } from '../model/types';
import { today } from './Attendance';
import { Modal } from './Modal';

const shift = (month: string, n: number) => { const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
const short = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

export function Gastos({ doc }: { doc: Doc }) {
  const t = today();
  const [month, setMonth] = useState(t.slice(0, 7));
  const [spend, setSpend] = useState('');
  const [msg, setMsg] = useState('');
  const [all, setAll] = useState(false);
  const [cat, setCat] = useState('');
  const [preview, setPreview] = useState<Movement[] | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const list = monthExpenses(doc, month);
  const byCat = CATS.map((c) => ({ c, sum: total(list.filter((x) => categoryOf(doc, x) === c)) })).filter((x) => x.sum > 0).sort((a, b) => b.sum - a.sum);
  const prev = total(monthExpenses(doc, shift(month, -1)));
  const shown = cat ? list.filter((x) => categoryOf(doc, x) === cat) : list;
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
    setMonth(last.slice(0, 7)); setPreview(null); setCat('');
    setMsg(`${r.added} gastos nuevos.${r.repeated ? ` ${r.repeated} ya estaban.` : ''}${r.byHand ? ` ${r.byHand} ya los habías apuntado a mano.` : ''}`);
  };
  const spent = preview?.filter((x) => x.amount < 0) ?? [];
  const dates = spent.map((x) => x.date).sort();

  return (
    <section className="card midia-money">
      <h3>💶 Gastos <small>{euros(total(list))}</small></h3>
      <div className="toolbar">
        <button onClick={() => { setMonth(shift(month, -1)); setCat(''); }}>◀</button>
        <b>{monthName(month)}</b>
        <button onClick={() => { setMonth(shift(month, 1)); setCat(''); }}>▶</button>
        <button onClick={() => file.current?.click()}>📄 Subir extracto</button>
        <input ref={file} type="file" accept=".csv,.xlsx,.xls,.txt,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = ''; }} />
      </div>
      {msg && <p className="midia-msg">{msg}</p>}
      {prev > 0 && list.length > 0 && <p className="hint">El mes anterior: {euros(prev)}.</p>}
      {byCat.map(({ c, sum }) => (
        <button key={c} className={cat === c ? 'midia-cat on' : 'midia-cat'} onClick={() => setCat(cat === c ? '' : c)}>
          <span>{c}</span><b>{euros(sum)}</b>
          <i style={{ width: `${Math.round((sum / byCat[0].sum) * 100)}%` }} />
        </button>
      ))}
      {!list.length && <p className="hint">Sin gastos este mes. Apunta uno o sube el extracto del banco (Excel o CSV).</p>}
      {(all || cat ? shown : shown.slice(0, 5)).map((x) => (
        <div key={x.id} className="midia-row midia-mov">
          <span className="when">{short(x.date)}</span>
          <span className="grow">{x.text}
            <select aria-label="Categoría" value={categoryOf(doc, x)} onChange={(e) => setCategory(x.id, e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select>
          </span>
          <b>{euros(x.amount)}</b>
          <button className="link" title="Borrar" onClick={() => removeExpense(x.id)}>✕</button>
        </div>
      ))}
      {!cat && list.length > 5 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver los ${list.length}`}</button>}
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
    </section>
  );
}
