import LoadingIndicator from '../ui/LoadingIndicator';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { formatCurrency } from '../../utils/format';

export default function DashboardPosition({compact, liquidity, refreshKey }) {
  const [currency, setCurrency] = useState('ARS');
  const [portfolio, setPortfolio] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/planning/health', { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) {
        setPortfolio(data.position);
        setFailed(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [refreshKey, attempt]);

  const format = value => formatCurrency(value, currency);
  const balances = portfolio?.[currency];
  if (failed || liquidity.error) return <section className="card finance-panel">
    <h2>Patrimonio neto</h2>
    <p role="alert">No se pudo consultar la posición actual.</p>
    <button className="btn-secondary" type="button" onClick={() => {
      if (failed) { setFailed(false); setAttempt(value => value + 1); }
      if (liquidity.error) liquidity.retry();
    }}>Reintentar</button>
  </section>;
  if (!balances || !portfolio) return <LoadingIndicator variant="panel" label="Cargando patrimonio…" />;

  const assets=balances.assets,cardDebt=balances.debt,share=balances.cashShare;
  return <section className="wealth-overview" aria-labelledby="wealth-title">
    <header className="wealth-overview-head">
      <div>
        <h2 id="wealth-title">Patrimonio neto</h2>
        <strong className="wealth-amount">{format(balances.withSharedDebt)}</strong>
        <p>Posición actual · incluye la deuda completa de tarjetas compartidas</p>
      </div>
      <label className="plan-month">Moneda
        <select className="input" value={currency} onChange={event => setCurrency(event.target.value)}>
          <option value="ARS">ARS</option><option value="USD">USD</option>
        </select>
      </label>
    </header>
    <div className={compact?"":"wealth-overview-grid"}>
      <section className="wealth-section">
        {!compact&&<h3>Composición de activos</h3>}
        {!compact&&assets > 0 && <div className="finance-allocation" role="img"
          aria-label={`Disponible ${Math.round(share)}%, otros activos ${100 - Math.round(share)}%`}>
          <span style={{ width: `${share}%` }} /><span style={{ width: `${100 - share}%` }} />
        </div>}
        <dl className="wealth-breakdown">
          <div><dt>Disponible</dt><dd>{format(balances.cash)}</dd></div>
          <div><dt>Otros activos</dt><dd>{format(balances.otherAssets)}</dd></div>
          <div><dt>Deuda personal</dt><dd className={cardDebt > 0 ? 'finance-negative' : undefined}>
            {format(cardDebt > 0 ? -cardDebt : 0)}
          </dd></div>
          {balances.sharedDebt>0&&<div><dt>Deuda compartida</dt><dd>{format(-balances.sharedDebt)}</dd></div>}
        </dl>
      </section>
      {(!compact||balances.unfunded)&&<section className="wealth-section">
        <h3>Resultado de la cartera</h3>
        <dl className="wealth-results">
          <div><dt>Resultado realizado</dt><dd>{format(balances.realized)}</dd></div>
          <div><dt>No realizado</dt><dd>{format(balances.gain)}</dd></div>
        </dl>
        <p>Patrimonio personal {format(balances.net)} · Cartera {format(balances.portfolio)}</p>
        {balances.unfunded&&<p role="alert">El capital invertido supera los fondos registrados. Revisá las cuentas vinculadas.</p>}
        <Link className="wealth-link" to="/investments/dashboard">Ver inversiones</Link>
      </section>}
    </div>
  </section>;
}
