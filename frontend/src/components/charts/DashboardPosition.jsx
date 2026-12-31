import PositionCard from './PositionCard';

export default function DashboardPosition({ liquidity, currency, onChange }) {
  const balances = liquidity.data?.breakdown?.[currency];
  if (liquidity.error || (balances && !balances.portfolio)) return <section className="card finance-panel">
    <h2>Patrimonio neto</h2>
    <p role="alert">No se pudo consultar la posición actual.</p>
    <button className="btn-secondary" type="button" onClick={liquidity.retry}>Reintentar</button>
  </section>;
  if (!balances) return <div className="overview-loading" role="status" aria-label="Cargando patrimonio" />;
  return <PositionCard balances={balances} totals={balances.portfolio} currency={currency}
    today={liquidity.data.today} onChange={onChange} />;
}
