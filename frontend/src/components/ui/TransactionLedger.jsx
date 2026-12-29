import {useDaily} from '../layout/daily';
import { useId } from 'react';
import { formatCurrency, formatDate } from '../../utils/format';
import RowActions from './RowActions';

const paymentLabels = { EFECTIVO: 'Efectivo', DEBITO: 'Débito', CREDITO: 'Crédito', TRANSFERENCIA: 'Transferencia' };
const sortable = { date: 'Fecha', type: 'Tipo', amount: 'Monto' };

function TransactionActions({ transaction, onEdit, onDelete }) {
  const shortcuts=useDaily();
  const repeat=shortcuts&&!transaction.transferId&&!transaction.isReimbursement&&!transaction.investmentOperationId;
  return <RowActions name="transaction-ledger-actions" actions={[
    { label: 'Editar movimiento', icon: 'edit', action: () => onEdit(transaction) },
    ...(repeat ? [
      {label:'Duplicar',icon:'copy',action:()=>shortcuts.action('copy',transaction)},
      {label:'Guardar favorito',icon:'plus',action:()=>shortcuts.favorite(transaction)},
      {label:'Recordar cada mes',icon:'calendar',action:()=>shortcuts.favorite(transaction,+transaction.date.slice(8,10))},
    ]:[]),
    { label: 'Eliminar movimiento', icon: 'trash', danger: true, action: () => onDelete(transaction) },
  ]} />;
}

function TypeLabel({ tx }) {
  if (tx.isReimbursement) return <span className="text-[var(--transfer-ink)]">Reembolso</span>;
  return <span className={tx.type === 'INCOME' ? 'text-income' : 'text-expense'}>{tx.type === 'INCOME' ? 'Ingreso' : 'Gasto'}</span>;
}

function Entry({ tx, owner }) {
  return <div className="min-w-0 break-words">
    <div className="font-semibold">{tx.category?.name || 'Sin categoría'}</div>
    {owner && <p className="mt-0.5 text-xs text-[var(--muted)]">{owner}</p>}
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

export default function TransactionLedger({ data, sortBy, sortOrder, onSort, onEdit, onDelete,
  title = 'Movimientos', getOwner, canEdit, emptyMessage = 'No hay transacciones' }) {
  const titleId = useId();
  const editable = Boolean(onEdit && onDelete);
  const rowActions = tx => (!canEdit || canEdit(tx)) ?
    <TransactionActions transaction={tx} onEdit={onEdit} onDelete={onDelete} /> :
    <span className="text-xs text-[var(--muted)]">Solo lectura</span>;
  const sortHeader = field => (
    <th scope="col" aria-sort={sortBy === field ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-3 py-2 text-xs ${field === 'amount' ? 'text-right' : 'text-left'}`}>
      {onSort ? <button type="button" className="min-h-9 whitespace-nowrap" onClick={() => onSort(field, sortBy === field && sortOrder === 'desc' ? 'asc' : 'desc')}>
        {sortable[field]} <span aria-hidden="true">{sortBy === field ? (sortOrder === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button> : sortable[field]}
    </th>
  );
  const orderKey = `${sortBy}:${sortOrder}`;

  return <section className="card min-w-0" aria-labelledby={titleId}>
    <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-4">
      <h2 id={titleId} className="text-xl">{title}</h2>
      {onSort && <label className="flex items-center gap-2 text-xs md:hidden">Orden
        <select className="input w-auto" aria-label="Orden" value={orderKey} onChange={event => onSort(...event.target.value.split(':'))}>
          {Object.entries(sortable).flatMap(([field, label]) => ['desc', 'asc'].map(order => (
            <option key={`${field}:${order}`} value={`${field}:${order}`}>{label} {order === 'asc' ? 'ascendente' : 'descendente'}</option>
          )))}
        </select>
      </label>}
    </div>
    {data.length === 0 && <p className="border-t border-[var(--border)] p-8 text-center text-sm text-[var(--muted)]">{emptyMessage}</p>}
    {data.length > 0 && <>
      <table aria-labelledby={titleId} className="hidden w-full table-fixed text-sm md:table">
        <colgroup><col className="w-[13%]" /><col /><col className="w-[12%]" /><col className="w-[20%]" /><col className="w-[17%]" />{editable && <col className="w-[118px]" />}</colgroup>
        <thead><tr>
          {sortHeader('date')}
          <th scope="col" className="px-3 text-left text-xs">Concepto</th>
          {sortHeader('type')}
          <th scope="col" className="px-3 text-left text-xs">Cuenta y pago</th>
          {sortHeader('amount')}
          {editable && <th scope="col" className="px-3 text-right text-xs">Acciones</th>}
        </tr></thead>
        <tbody>{data.map(tx => (
          <tr key={`${tx.id}:${tx._owner ?? ""}`} className="hover:bg-surface3/40">
            <td className="px-3 py-2 text-xs text-[var(--muted)]">{formatDate(tx.date)}</td>
            <td className="px-3 py-2"><Entry tx={tx} owner={getOwner?.(tx)} /></td>
            <td className="px-3 py-2 text-xs"><TypeLabel tx={tx} /></td>
            <td className="px-3 py-2 text-xs"><Account tx={tx} /></td>
            <td className="px-3 py-2 text-right"><Amount tx={tx} /></td>
            {editable && <td className="px-2 py-2 text-right">{rowActions(tx)}</td>}
          </tr>
        ))}</tbody>
      </table>
      <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)] md:hidden">
        {data.map(tx => (
          <li key={`${tx.id}:${tx._owner ?? ""}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,42%)] gap-x-3 gap-y-2 p-3 text-sm">
            <div className="col-span-2 flex flex-wrap gap-x-2 text-xs text-[var(--muted)]"><time dateTime={tx.date?.slice(0, 10)}>{formatDate(tx.date)}</time><TypeLabel tx={tx} /></div>
            <Entry tx={tx} owner={getOwner?.(tx)} />
            <div className="min-w-0 text-right"><Amount tx={tx} /></div>
            <div className="col-span-2 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1 text-xs text-[var(--muted)]"><Account tx={tx} /></div>
              {editable && rowActions(tx)}
            </div>
          </li>
        ))}
      </ul>
    </>}
  </section>;
}
