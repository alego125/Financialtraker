import { useId } from 'react';
import { formatCurrency, formatQuantity } from '../../utils/format';

function signed(amount, currency) {
  return `${amount >= 0 ? '+' : ''}${formatCurrency(amount, currency)}`;
}

export default function InvestmentPositions({ title, positions, showAccount = false, bestId, worstId }) {
  const titleId = useId();

  const fields = position => [
    ['Cantidad', formatQuantity(position.quantity)],
    ...(showAccount ? [['Costo promedio', formatCurrency(position.avgCost, position.currency, 4)]] : []),
    ['Invertido', formatCurrency(position.invested, position.currency)],
    ['Valor actual', formatCurrency(position.currentValue, position.currency)],
    ['Resultado no realizado', `${signed(position.unrealizedGain, position.currency)} (${position.unrealizedGain >= 0 ? '+' : ''}${position.unrealizedGainPct.toFixed(1)}%)`,
      position.unrealizedGain >= 0 ? 'text-income' : 'text-expense'],
    ['Resultado realizado', position.realizedGain !== 0 ? signed(position.realizedGain, position.currency) : '—'],
  ];

  const identity = position => (
    <>
      <div className="font-semibold">{position.assetName}</div>
      <div className="flex flex-wrap gap-x-2 text-xs text-[var(--muted)]">
        {showAccount && <span>{position.accountName}</span>}
        {bestId && position.assetId === bestId && <span className="text-income">Mejor</span>}
        {worstId && position.assetId === worstId && <span className="text-expense">Peor</span>}
      </div>
    </>
  );

  return <section className="card min-w-0" aria-labelledby={titleId}>
    <h2 id={titleId} className="px-3 py-4 text-lg sm:px-4">{title}</h2>
    {positions.length === 0 ? <p className="border-t border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">Sin posiciones activas</p> : <>
      <table aria-labelledby={titleId} className="hidden w-full table-fixed text-sm lg:table">
        <thead><tr>
          <th scope="col" className="w-[20%] px-3 py-3 text-left text-xs">{showAccount ? 'Activo y cuenta' : 'Activo'}</th>
          {fields(positions[0]).map(([label]) => <th key={label} scope="col" className="px-3 py-3 text-right text-xs">{label}</th>)}
        </tr></thead>
        <tbody>{positions.map(position => <tr key={`${position.assetId}::${position.accountId}`}>
          <th scope="row" className="border-b border-[var(--border)] px-3 py-3 text-left [overflow-wrap:anywhere]">{identity(position)}</th>
          {fields(position).map(([label, value, tone]) => (
            <td key={label} className={`px-3 py-3 text-right tabular-nums [overflow-wrap:anywhere] ${tone ?? ''}`}>{value}</td>
          ))}
        </tr>)}</tbody>
      </table>
      <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)] lg:hidden">
        {positions.map(position => <li key={`${position.assetId}::${position.accountId}`} className="p-3 text-sm sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 [overflow-wrap:anywhere]">{identity(position)}</div>
            <div className="text-right tabular-nums"><div className="text-xs text-[var(--muted)]">Valor actual</div><strong>{formatCurrency(position.currentValue, position.currency)}</strong></div>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-2 sm:grid-cols-3">
            {fields(position).filter(([label]) => label !== 'Valor actual').map(([label, value, tone]) => <div key={label} className="min-w-0">
              <dt className="text-xs text-[var(--muted)]">{label}</dt>
              <dd className={`tabular-nums [overflow-wrap:anywhere] ${tone ?? ''}`}>{value}</dd>
            </div>)}
          </dl>
        </li>)}
      </ul>
    </>}
  </section>;
}
