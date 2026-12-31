import { useState, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { categories, sampleMonths, samples, simulate, demoBalances, validateDemo, localDate } from '../utils/demo';
import { formatMonth } from '../utils/format';
import PositionCard from '../components/charts/PositionCard';
import { OverviewCharts } from '../components/charts/OverviewCharts';
import PeriodSummary from '../components/charts/PeriodSummary';
import TransactionModal from '../components/ui/TransactionModal';
import TransactionTable from '../components/ui/TransactionTable';
import Modal from '../components/ui/Modal';
import Icon from '../components/ui/Icon';
import { generateExcel } from '../utils/excelExport';
import useTheme from '../hooks/useTheme';

export default function DemoPage({ portable = false }) {
  const [now] = useState(() => new Date());
  const today = localDate(now);
  const [months] = useState(() => sampleMonths(now));
  const [month, setMonth] = useState(months.at(-1));
  const [transactions, setTransactions] = useState(() => samples(months, today));
  const nextId = useRef(1000);
  const [currency, setCurrency] = useState('ARS');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState('');
  const [undo, setUndo] = useState(null);
  const [sort, setSort] = useState({ sortBy: 'date', sortOrder: 'desc' });
  const [dark, toggle] = useTheme();
  const { kpis, charts, balances, totals, movements } = simulate(transactions, months, month, currency, today);
  movements.sort((a, b) => {
    const order = sort.sortBy === 'amount' ? a.amount - b.amount : a[sort.sortBy].localeCompare(b[sort.sortBy]);
    return (sort.sortOrder === 'desc' ? -order : order) || b.id - a.id;
  });

  const simulation = useMemo(() => {
    const end = new Date(month + '-01T00:00:00Z');
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    const max = month === today.slice(0, 7) ? today : end.toISOString().slice(0, 10);
    const ars = demoBalances(transactions, 'ARS', today);
    const usd = demoBalances(transactions, 'USD', today);
    const accounts = [
      { id: 'bank', name: 'Banco', accountType: 'REGULAR', currentBalance: ars.cash, currentBalanceUSD: usd.cash },
      { id: 'card', name: 'Tarjeta', accountType: 'CREDIT', currentBalance: -ars.creditDebt, currentBalanceUSD: -usd.creditDebt },
    ];
    return {
      categories, min: month + '-01', max, accounts,
      defaults: { date: max, currency, accountId: 'bank' },
      save(payload) {
        const account = accounts.find(a => a.id === payload.accountId);
        const category = categories.find(c => c.id === payload.categoryId);
        const movement = { ...payload, category, account: { name: account.name }, id: editing?.id ?? nextId.current++ };
        const rows = [...transactions.filter(row => row.id !== movement.id), movement];
        validateDemo(rows, today);
        setUndo({ transactions, currency, message: editing ? 'Movimiento actualizado' : 'Movimiento creado' });
        setTransactions(rows);
        setCurrency(payload.currency);
      },
    };
  }, [month, currency, transactions, editing, today]);

  function remove() {
    const rows = transactions.filter(row => row.id !== deleting.id);
    try { validateDemo(rows, today); }
    catch (err) { setError(err.message); return; }
    setUndo({ transactions, currency, message: 'Movimiento eliminado' });
    setTransactions(rows);
    setDeleting(null);
  }

  const brand = <><img src="/pulso.svg" alt="" /><strong>FinTrack</strong></>;
  return <main className="bank-main demo">
    <header className="demo-header">
      {portable ? <div className="bank-brand">{brand}</div> : <Link className="bank-brand" to="/login">{brand}</Link>}
      <button className="bank-icon-button" onClick={toggle} aria-label={dark ? 'Activar modo claro' : 'Activar modo oscuro'}><Icon name={dark ? 'sun' : 'moon'} /></button>
      {!portable && <>
        <Link to="/login" className="demo-exit">Salir de la demo</Link>
        <Link to="/register" className="btn-primary">Crear cuenta</Link>
      </>}
    </header>
    <div className="overview-page p-4 sm:p-6 lg:p-8">
      <header className="summary-head">
        <div><h1>Resumen de ejemplo</h1><p>Datos ficticios. Los cambios se pierden al salir o recargar.</p></div>
        <button className="btn-primary" onClick={() => { setEditing(null); setOpen(true); }}><Icon name="plus" size={18} />Nuevo movimiento</button>
      </header>
      <PositionCard demo today={today} currency={currency} onChange={setCurrency} balances={balances} totals={totals} />
      <div className="flex items-center justify-between gap-3">
        <select className="input w-auto" aria-label="Mes" value={month} onChange={e => setMonth(e.target.value)}>
          {months.slice(-6).reverse().map(key => <option key={key} value={key}>{formatMonth(key)}</option>)}
        </select>
        <button type="button" className="text-sm text-accent-light" onClick={() => {
          setUndo({ transactions, currency, message: 'Datos restablecidos' });
          setTransactions(samples(months, today));
        }}>Restablecer datos</button>
      </div>
      <PeriodSummary comparison="mes anterior" kpis={kpis} currency={currency} />
      <OverviewCharts filters={{ month }} local charts={charts} currency={currency} />
      <div className="flex items-center justify-between gap-3">
        <h2>Transacciones</h2>
        <button className="btn-secondary" onClick={() => generateExcel({ transactions: movements, kpis, filters: { month, currency } })}>
          <Icon name="download" size={16} />CSV
        </button>
      </div>
      <TransactionTable data={movements} {...sort} onSort={(sortBy, sortOrder) => setSort({ sortBy, sortOrder })}
        onEdit={tx => { setEditing(tx); setOpen(true); }} onDelete={tx => { setError(''); setDeleting(tx); }} />
      {undo && !open && !deleting && <div className="demo-undo" role="status">
        {undo.message}
        <button onClick={() => { setTransactions(undo.transactions); setCurrency(undo.currency); setUndo(null); }}>Deshacer</button>
        <button aria-label="Cerrar aviso" onClick={() => setUndo(null)}><Icon name="close" size={16} /></button>
      </div>}
      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Eliminar movimiento">
        <p>¿Querés eliminar el movimiento de {deleting?.category.name} del {deleting?.date}?</p>
        {error && <p role="alert" className="text-expense">{error}</p>}
        <div className="flex justify-end gap-3 mt-4">
          <button className="btn-secondary" onClick={() => setDeleting(null)}>Cancelar</button>
          <button className="btn-primary" onClick={remove}>Eliminar</button>
        </div>
      </Modal>
      <TransactionModal transaction={editing} open={open} onClose={() => setOpen(false)} simulation={simulation} />
    </div>
  </main>;
}
