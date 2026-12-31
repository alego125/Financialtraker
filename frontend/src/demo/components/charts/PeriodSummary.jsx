import { formatCurrency, formatVariation } from '../../utils/format';
import Icon from '../../../components/ui/Icon';

export default function PeriodSummary({ kpis, currency, preferred, comparison = 'período anterior' }) {
  const code = currency || preferred || 'ARS';
  const suffix = code === 'USD' ? 'USD' : '';
  const secondary = code === 'USD' ? 'ARS' : 'USD';
  const amount = (key, tail) => key === 'savings'
    ? kpis['totalIncome' + tail] - kpis['totalExpense' + tail] : kpis[key + tail];
  const metrics = [
    ['Ingresos', 'totalIncome', 'down', 'income'],
    ['Gastos', 'totalExpense', 'up', 'expense'],
    ['Ahorro neto', 'savings', 'layers', 'primary'],
  ];
  return <div className="period-summary">
    {metrics.map(([label, key, icon, tone]) => {
      const trend = kpis[tone + 'Variation' + suffix];
      const good = tone === 'expense' ? trend < 0 : trend > 0;
      return <section className="card metric" key={label} style={{ '--tone': 'var(--' + tone + ')' }}>
        <div><span className="metric-icon"><Icon name={icon} size={17} /></span><h3>{label}</h3>
          {trend != null && <span className="metric-trend" title="Cambio respecto al período anterior" style={{color: trend === 0 ? 'var(--muted)' : good ? 'var(--income)' : 'var(--expense)'}}>
            {formatVariation(trend)}<span className="metric-note"> vs. {comparison}</span>
          </span>}
          {key === 'savings' && kpis['totalIncome' + suffix] > 0 &&
            <span className="metric-trend">{kpis['savingsRate' + suffix]?.toLocaleString('es-AR')}%<span className="metric-note"> de ingresos</span></span>}
        </div>
        <strong>{formatCurrency(amount(key, suffix), code)}</strong>
        {!currency && <small>{formatCurrency(amount(key, secondary === 'USD' ? 'USD' : ''), secondary)}</small>}
      </section>;
    })}
  </div>;
}
