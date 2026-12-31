import { cardLiabilities } from '../../utils/overview';
import { formatCurrency, formatDate } from '../../utils/format';

export default function WealthPanel({ currency, data }) {
  const position = data.breakdown[currency];
  const { investmentCash, committedCash, value, cost, realized, unrealized } = position.portfolio;
  const cash = position.cash - committedCash + investmentCash + position.cardCredit;
  const assets = cash + value;
  const cashShare = assets > 0 ? (cash / assets) * 100 : 0;
  const debt = cardLiabilities(position) + position.otherDebt;
  const facts = [
    ['Costo de posiciones abiertas', cost],
    ['Resultado no realizado', unrealized],
    ['Resultado de ventas realizadas', realized],
  ];
  return <section className="finance-feature" aria-label="Patrimonio e inversiones">
    <div className="finance-feature-grid">
      <section className="card finance-panel">
        <h2>Patrimonio registrado en {currency}</h2>
        <div className="finance-feature-head"><div><strong>{formatCurrency(assets - debt, currency)}</strong>
          <p>Al {formatDate(data.today)}, con los precios de referencia registrados.</p></div></div>
        {assets > 0 && <div className="finance-allocation" role="img"
          aria-label={`${Math.round(cashShare)}% sin invertir y ${Math.round(100 - cashShare)}% invertido`}>
          <span style={{ width: `${cashShare}%` }} /><span style={{ width: `${100 - cashShare}%` }} />
        </div>}
        <ul className="finance-rows">
          <li><span>Saldo positivo de cuentas regulares</span><strong>{formatCurrency(position.cash, currency)}</strong></li>
          {committedCash > 0 && <li><span>Capital ya invertido desde cuentas regulares</span><strong>{formatCurrency(-committedCash, currency)}</strong></li>}
          <li><span>Sin invertir en cartera</span><strong>{formatCurrency(investmentCash, currency)}</strong></li>
          {position.cardCredit > 0 && <li><span>A favor en tarjetas</span><strong>{formatCurrency(position.cardCredit, currency)}</strong></li>}
          <li><span>Invertido a valor actual</span><strong>{formatCurrency(value, currency)}</strong></li>
          <li><span>Deuda registrada</span><strong>{formatCurrency(debt, currency)}</strong></li>
        </ul>
      </section>
      <section className="card finance-panel">
        <h2>Resultado de la cartera hoy</h2>
        <p>Valores de referencia y operaciones registradas en {currency}.</p>
        <ul className="finance-rows">
          {facts.map(([label, amount], index) => <li key={label}><span>{label}</span>
            <strong className={index > 0 && amount < 0 ? 'finance-negative' : undefined}>
              {index > 0 && amount > 0 ? '+' : ''}{formatCurrency(amount, currency)}
            </strong></li>)}
        </ul>
        <p>El efectivo sin invertir es el saldo de cada cuenta de inversión que supera el costo de sus posiciones abiertas en esta moneda. Las posiciones sin cuenta se suman por separado.</p>
      </section>
    </div>
  </section>;
}
