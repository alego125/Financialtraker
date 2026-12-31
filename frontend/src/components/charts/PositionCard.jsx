import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../ui/Icon';
import { formatCurrency, formatDate } from '../../utils/format';
import { cardLiabilities } from '../../utils/overview';

export function CurrencySwitch({ value, onChange, label }) {
  return <div className="currency-switch" role="group" aria-label={label}>
    {['ARS', 'USD'].map(code => <button key={code} type="button" aria-pressed={value === code}
      onClick={() => onChange(code)}>{code}</button>)}
  </div>;
}

export default function PositionCard({ currency, onChange, balances, totals, today, demo }) {
  const [hidden, setHidden] = useState(false);
  const format = value => hidden ? '••••••' : formatCurrency(value, currency);
  const credit = balances.cardCredit || 0;
  const available = balances.cash - (totals.committedCash || 0);
  const liquid = available + (totals.investmentCash || 0) + credit;
  const assets = liquid + totals.value;
  const cards = cardLiabilities(balances);
  const other = balances.otherDebt ?? 0;
  const parts = [
    [totals.committedCash ? 'Disponible sin invertir' : 'Disponible', available],
    ...(totals.investmentCash ? [['Sin invertir en cartera', totals.investmentCash]] : []),
    ['Invertido', totals.value],
    ...(credit ? [['A favor en tarjetas', credit]] : []),
    ['Deuda de tarjetas', -cards || 0],
  ];
  if (other) parts.push(['Otras deudas', -other]);
  return <section className="position" aria-label="Patrimonio actual">
    <div className="position-cover">
      <div className="position-heading">
        <h2>Patrimonio neto</h2>
        <button type="button" onClick={() => setHidden(!hidden)} aria-label={hidden ? 'Mostrar patrimonio' : 'Ocultar patrimonio'}>
          <Icon name={hidden ? 'eye-off' : 'eye'} size={18} />
        </button>
        <CurrencySwitch label="Moneda principal del resumen" value={currency} onChange={onChange} />
      </div>
      <span className="position-date">Al {formatDate(today)}</span>
      <strong className="wealth-amount">{format(assets - cards - other)}</strong>
      <dl className="position-parts">{parts.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{format(value)}</dd></div>)}</dl>
    </div>
    <div className="card position-side">
      <div className="flex justify-between items-center gap-2">
        <h2>Composición de activos</h2>
        {!demo && <Link to="/investments/dashboard" aria-label="Ver inversiones"><Icon name="up" size={18} /></Link>}
      </div>
      <div className="finance-allocation" aria-hidden="true">
        {!hidden && assets > 0 && <><span style={{ width: liquid / assets * 100 + '%' }} /><span style={{ flex: 1 }} /></>}
      </div>
      <div className="position-key">
        {assets > 0 ? <>
          <span>{credit ? 'Sin invertir' : 'Efectivo'} {hidden ? '' : Math.round(liquid / assets * 100) + '%'}</span>
          <span>Invertido {hidden ? '' : 100 - Math.round(liquid / assets * 100) + '%'}</span>
        </> : <span>Sin activos registrados</span>}
      </div>
      <dl className="position-results">
        <div><dt>Total de activos</dt><dd>{format(assets)}</dd></div>
        <div><dt>Ganancia o pérdida realizada</dt><dd>{format(totals.realized)}</dd></div>
        <div><dt>Ganancia o pérdida latente</dt><dd>{format(totals.unrealized)}</dd></div>
      </dl>
    </div>
  </section>;
}
