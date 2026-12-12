import { formatCurrency, formatDate } from '../../utils/format';
import Icon from './Icon';

const paymentLabels = { EFECTIVO: 'Efectivo', DEBITO: 'Débito', CREDITO: 'Crédito', TRANSFERENCIA: 'Transferencia' };
const sortable = { date: 'Fecha', type: 'Tipo', amount: 'Monto' };

function TransactionActions({ transaction, onEdit, onDelete }) {
  const close = (details) => {
    details.open = false;
    details.querySelector('summary')?.focus();
  };
  const select = (event, action) => {
    close(event.currentTarget.closest('details'));
    action(transaction);
  };
  return (
    <details name="transaction-ledger-actions" className="relative ml-auto w-fit text-left"
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.preventDefault();
        event.stopPropagation();
        close(event.currentTarget);
      }}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 whitespace-nowrap border border-[var(--field-border)] px-2 text-xs hover:bg-surface3 [&::-webkit-details-marker]:hidden">
        <Icon name="more" size={16} /> Acciones
      </summary>
      <div className="mt-1 min-w-40 border border-[var(--text)] bg-surface2 md:absolute md:right-0 md:top-full md:z-20 md:shadow-[var(--card-shadow2)]">
        <button type="button" className="flex min-h-11 w-full items-center gap-2 px-3 text-xs hover:bg-surface3" onClick={event => select(event, onEdit)}>
          <Icon name="edit" size={16} /> Editar movimiento
        </button>
        <button type="button" className="flex min-h-11 w-full items-center gap-2 border-t border-[var(--border)] px-3 text-xs text-expense hover:bg-surface3" onClick={event => select(event, onDelete)}>
          <Icon name="trash" size={16} /> Eliminar movimiento
        </button>
      </div>
    </details>
  );
}

function TypeLabel({ tx }) {
  if (tx.isReimbursement) return <span className="text-[var(--transfer-ink)]">Reembolso</span>;
  return <span className={tx.type === 'INCOME' ? 'text-income' : 'text-expense'}>{tx.type === 'INCOME' ? 'Ingreso' : 'Gasto'}</span>;
}

function Entry({ tx }) {
  return <div className="min-w-0 break-words">
    <div className="font-semibold">{tx.category?.name || 'Sin categoría'}</div>
    {tx.comment && <p className="mt-1 text-xs text-[var(--muted)]">{tx.comment}</p>}
  </div>;
}

function Account({ tx }) {
  const account = tx.sharedAccount || tx.account;
  const payment = paymentLabels[tx.paymentType] || tx.paymentType;
  return <div className="min-w-0 break-words">
    <div>{account?.name || 'Sin cuenta'}</div>
    {(tx.sharedAccount || payment) && (
      <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-[var(--muted)]">
        {tx.sharedAccount && <span>Compartida</span>}
        {payment && <span>{payment}</span>}
      </div>
    )}
  </div>;
}

function Amount({ tx }) {
  const tone = tx.isReimbursement ? 'text-[var(--transfer-ink)]' : tx.type === 'INCOME' ? 'text-income' : 'text-expense';
  return <span className={`font-semibold tabular-nums [overflow-wrap:anywhere] ${tone}`}>
    {tx.type === 'INCOME' ? '+' : '−'}{formatCurrency(tx.amount, tx.currency || 'ARS').replace(/\s/g, ' ')}
  </span>;
}

export default function TransactionLedger({ data, sortBy, sortOrder, onSort, onEdit, onDelete }) {
  const sortHeader = field => (
    <th scope="col" aria-sort={sortBy === field ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-3 text-xs ${field === 'amount' ? 'text-right' : 'text-left'}`}>
      <button type="button" className="min-h-11 whitespace-nowrap" onClick={() => onSort(field, sortBy === field && sortOrder === 'desc' ? 'asc' : 'desc')}>
        {sortable[field]} <span aria-hidden="true">{sortBy === field ? (sortOrder === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button>
    </th>
  );
  const orderKey = `${sortBy}:${sortOrder}`;

  return <section className="card min-w-0" aria-labelledby="transaction-ledger-title">
    <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-4">
      <h2 id="transaction-ledger-title" className="text-xl">Movimientos</h2>
      <label className="flex items-center gap-2 text-xs md:hidden">Orden
        <select className="input w-auto" aria-label="Orden" value={orderKey} onChange={event => onSort(...event.target.value.split(':'))}>
          {Object.entries(sortable).flatMap(([field, label]) => ['desc', 'asc'].map(order => (
            <option key={`${field}:${order}`} value={`${field}:${order}`}>{label} {order === 'asc' ? 'ascendente' : 'descendente'}</option>
          )))}
        </select>
      </label>
    </div>
    {data.length === 0 && <p className="border-t border-[var(--border)] p-8 text-center text-sm text-[var(--muted)]">No hay transacciones</p>}
    {data.length > 0 && <>
      <table aria-labelledby="transaction-ledger-title" className="hidden w-full table-fixed text-sm md:table">
        <colgroup><col className="w-[13%]" /><col /><col className="w-[12%]" /><col className="w-[20%]" /><col className="w-[17%]" /><col className="w-[118px]" /></colgroup>
        <thead><tr>
          {sortHeader('date')}
          <th scope="col" className="px-3 text-left text-xs">Concepto</th>
          {sortHeader('type')}
          <th scope="col" className="px-3 text-left text-xs">Cuenta y pago</th>
          {sortHeader('amount')}
          <th scope="col" className="px-3 text-right text-xs">Acciones</th>
        </tr></thead>
        <tbody>{data.map(tx => (
          <tr key={tx.id} className="hover:bg-surface3/40">
            <td className="px-3 py-2 text-xs text-[var(--muted)]">{formatDate(tx.date)}</td>
            <td className="px-3 py-2"><Entry tx={tx} /></td>
            <td className="px-3 py-2 text-xs"><TypeLabel tx={tx} /></td>
            <td className="px-3 py-2 text-xs"><Account tx={tx} /></td>
            <td className="px-3 py-2 text-right"><Amount tx={tx} /></td>
            <td className="px-2 py-2"><TransactionActions transaction={tx} onEdit={onEdit} onDelete={onDelete} /></td>
          </tr>
        ))}</tbody>
      </table>
      <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)] md:hidden">
        {data.map(tx => (
          <li key={tx.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,42%)] gap-x-3 gap-y-2 p-3 text-sm">
            <div className="col-span-2 flex flex-wrap gap-x-2 text-xs text-[var(--muted)]"><time dateTime={tx.date?.slice(0, 10)}>{formatDate(tx.date)}</time><TypeLabel tx={tx} /></div>
            <Entry tx={tx} />
            <div className="min-w-0 text-right"><Amount tx={tx} /></div>
            <div className="col-span-2 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1 text-xs text-[var(--muted)]"><Account tx={tx} /></div>
              <TransactionActions transaction={tx} onEdit={onEdit} onDelete={onDelete} />
            </div>
          </li>
        ))}
      </ul>
    </>}
  </section>;
}
