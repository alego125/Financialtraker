import { QuoteStatus } from '../components/AssetQuotes';
import LoadingStatus from '../components/ui/LoadingStatus';
import WealthPanel from '../components/charts/WealthPanel';
import Icon from '../components/ui/Icon';
import useLiquidity from '../hooks/useLiquidity';
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { portfolioInCurrency } from '../utils/portfolio';
import { formatCurrency, formatQuantity, formatMonth, formatDate } from '../utils/format';
import './investment-dashboard.css';

const round2 = (n) => Math.round(n * 100) / 100;
const monthKey = (d) => {
  const dt = new Date(d);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
};

const number = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const axisNumber = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });
const pct = value => number.format(round2(value)) + ' %';
const signed = (value, label) => (value > 0 ? '+' : '') + label;
const tone = value => value < 0 ? 'text-expense' : value > 0 ? 'text-income' : '';
const category = i => 'var(--chart-category-' + (i % 10 + 1) + ')';

function ActivityTooltip({ active, payload, label, currency }) {
  if (!active || !payload?.length) return null;
  return <div className="portfolio-tip">
    <strong>{formatMonth(label)}</strong>
    {payload.map(series => <div key={series.dataKey}>
      <span>{series.name}</span>
      <strong>{formatCurrency(series.value, currency)}</strong>
    </div>)}
  </div>;
}

function Activity({ monthlySeries, currency }) {
  return <section className="portfolio-panel portfolio-activity">
    <h2>Actividad mensual y capital acumulado ({currency})</h2>
    {monthlySeries.length ? <>
      <div className="portfolio-key">
        <span>Compras</span><span>Ventas</span>
        <span>Capital neto acumulado</span><span>Ganancia realizada acumulada</span>
      </div>
      <div className="portfolio-plot">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            accessibilityLayer aria-label={'Actividad mensual en ' + currency}>
            <CartesianGrid stroke="var(--chart-rule)" strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="month" tickFormatter={formatMonth} minTickGap={24} tickMargin={8}
              axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
            <YAxis tickFormatter={v => axisNumber.format(v)} width={56} tickCount={6}
              axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
            <Tooltip content={<ActivityTooltip currency={currency} />} cursor={{ fill: 'var(--rail-hover)' }} />
            <Bar dataKey="buy" fill="var(--chart-green)" radius={[4,4,0,0]} maxBarSize={20} name="Compras" isAnimationActive={false} />
            <Bar dataKey="sell" fill="var(--chart-red)" radius={[4,4,0,0]} maxBarSize={20} name="Ventas" isAnimationActive={false} />
            <Line dataKey="netCapital" stroke="var(--primary)" strokeWidth={3} dot={{ r: 3, fill: 'var(--surface2)' }} name="Capital neto acumulado" isAnimationActive={false} />
            <Line dataKey="cumRealized" stroke="var(--chart-secondary)" strokeWidth={2} strokeDasharray="5 3" dot={{ r: 2 }} name="Ganancia realizada acumulada" isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </> : <p className="portfolio-blank">Sin operaciones en {currency}</p>}
  </section>;
}

function Allocation({ rows, activePositions, currency }) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  let start = 0;
  return <section className="portfolio-panel portfolio-composition">
    <h2>Distribución por activo</h2>
    {!rows.length ? <p className="portfolio-blank">{activePositions ? 'Sin valor de referencia positivo' : 'Sin posiciones activas'}</p> : <>
      <div className="portfolio-ring">
        <svg viewBox="0 0 100 100" role="img" aria-label={'Distribución del valor de la cartera en ' + currency}>
          {rows.map((row, i) => {
            const fraction = row.value / total * 100;
            const offset = start;
            start += fraction;
            return <circle key={row.id} cx="50" cy="50" r="43" fill="none" stroke={category(i)}
              strokeWidth="12" pathLength="100" strokeDasharray={fraction + ' 100'} strokeDashoffset={-offset} />;
          })}
        </svg>
        <strong>{activePositions}</strong>
        <span>{activePositions === 1 ? 'Posición activa' : 'Posiciones activas'}</span>
      </div>
      <ul>{rows.map((row, i) => <li key={row.id}>
        <span className="portfolio-swatch" style={{ background: category(i) }} />
        <span>{row.name}</span>
        <span>{formatCurrency(row.value, currency)}</span>
        <strong>{pct(row.percentage)}</strong>
      </li>)}</ul>
    </>}
  </section>;
}

function Result({ gain, cost, currency }) {
  return <span className={tone(gain)}>
    {signed(gain, formatCurrency(gain, currency))}
    {cost > 0 && <small>{signed(gain, pct(gain / cost * 100))}</small>}
  </span>;
}

function Positions({ ranking, bestRate, worstRate, currency }) {
  return <section className="portfolio-panel portfolio-ranking">
    <h2>Ranking de rendimiento por activo</h2>
    {ranking.length === 0 ? <p className="portfolio-blank">Sin posiciones activas</p> :
      <table>
        <thead><tr>
          {['Activo', 'Cantidad', 'Invertido', 'Valor actual', 'Resultado no realizado', 'Resultado realizado'].map(h => <th key={h} scope="col">{h}</th>)}
        </tr></thead>
        <tbody>{ranking.map(a => <tr key={a.assetId}>
          <th scope="row">{a.assetName}
            {a.unrealizedGainPct === bestRate && <small>Mejor</small>}
            {a.unrealizedGainPct === worstRate && <small>Peor</small>}
          </th>
          <td data-label="Cantidad">{formatQuantity(a.quantity)}</td>
          <td data-label="Invertido">{formatCurrency(a.invested, currency)}</td>
          <td data-label="Valor actual"><strong>{formatCurrency(a.currentValue, currency)}</strong></td>
          <td data-label="Resultado no realizado"><Result gain={a.unrealizedGain} cost={a.invested} currency={currency} /></td>
          <td data-label="Resultado realizado" className={tone(a.realizedGain)}>{signed(a.realizedGain, formatCurrency(a.realizedGain, currency))}</td>
        </tr>)}</tbody>
      </table>}
  </section>;
}

export default function InvestmentDashboardPage() {
  const navigate = useNavigate();
  const [revision, setRevision] = useState(0);
  const { data, error, retry } = useLiquidity(revision, { portfolio: true });
  const { board = [], operations = [] } = data || {};
  const [selectedCurrency, setCurrency] = useState(null);
  const onlyUSD = board.length && board.every(row => row.currency === 'USD');
  const currency = selectedCurrency || (onlyUSD ? 'USD' : 'ARS');

  const currencyBoard = useMemo(() => portfolioInCurrency(board, currency), [board, currency]);
  const totalInvested      = currencyBoard.reduce((s, g) => s + Number(g.invested || 0), 0);
  const totalCurrent       = currencyBoard.reduce((s, g) => s + Number(g.currentValue || 0), 0);
  const totalUnrealized    = totalCurrent - totalInvested;
  const totalUnrealizedPct = totalInvested > 0 ? (totalUnrealized / totalInvested) * 100 : 0;
  const totalRealized      = currencyBoard.reduce((s, g) => s + Number(g.realizedGain || 0), 0);
  const totalReturnPct     = totalInvested > 0 ? ((totalUnrealized + totalRealized) / totalInvested) * 100 : 0;
  const activePositions    = currencyBoard.filter(g => g.quantity > 0).length;

  // ── Posiciones agrupadas por activo (sumando todas las cuentas) ──
  const byAsset = useMemo(() => {
    const map = new Map();
    for (const g of currencyBoard) {
      if (!map.has(g.assetId)) map.set(g.assetId, { assetId: g.assetId, assetName: g.assetName, currency: g.currency, invested: 0, currentValue: 0, realizedGain: 0, quantity: 0 });
      const a = map.get(g.assetId);
      a.invested      += Number(g.invested || 0);
      a.currentValue  += Number(g.currentValue || 0);
      a.realizedGain  += Number(g.realizedGain || 0);
      a.quantity      += Number(g.quantity || 0);
    }
    return [...map.values()].map(a => {
      const unrealizedGain = a.currentValue - a.invested;
      return { ...a, unrealizedGain, unrealizedGainPct: a.invested > 0 ? (unrealizedGain / a.invested) * 100 : 0 };
    }).sort((a, b) => b.currentValue - a.currentValue);
  }, [currencyBoard]);

  const ranking = useMemo(() => [...byAsset].filter(a => a.quantity > 0).sort((a, b) => b.unrealizedGainPct - a.unrealizedGainPct), [byAsset]);
  const differentReturns = ranking.length > 1 && ranking[0].unrealizedGainPct !== ranking.at(-1).unrealizedGainPct;
  const bestRate = differentReturns ? ranking[0].unrealizedGainPct : null;
  const worstRate = differentReturns ? ranking.at(-1).unrealizedGainPct : null;

  // ── Distribución por cuenta ──
  const byAccount = useMemo(() => {
    const map = new Map();
    for (const g of currencyBoard) {
      const key = g.accountId || 'none';
      if (!map.has(key)) map.set(key, { accountId: g.accountId, accountName: g.accountName, invested: 0, currentValue: 0, realizedGain: 0, assetCount: 0 });
      const a = map.get(key);
      a.invested     += Number(g.invested || 0);
      a.currentValue += Number(g.currentValue || 0);
      a.realizedGain += Number(g.realizedGain || 0);
      if (g.quantity > 0) a.assetCount += 1;
    }
    return [...map.values()].sort((a, b) => b.currentValue - a.currentValue);
  }, [currencyBoard]);

  // ── Distribución por moneda ──
  const byCurrency = useMemo(() => {
    const map = new Map();
    for (const g of board) {
      if (!map.has(g.currency)) map.set(g.currency, { currency: g.currency, invested: 0, currentValue: 0 });
      const c = map.get(g.currency);
      c.invested     += Number(g.invested || 0);
      c.currentValue += Number(g.currentValue || 0);
    }
    return [...map.values()];
  }, [board]);

  const assetPieData = byAsset.filter(asset => asset.currentValue > 0).map(asset => ({
    id: asset.assetId, name: asset.assetName, value: asset.currentValue,
    percentage: totalCurrent > 0 ? round2(asset.currentValue / totalCurrent * 100) : 0,
  }));
  const topHolding      = assetPieData[0];

  // ── Actividad mensual + capital neto y ganancia realizada acumulados (por moneda) ──
  const opsInCurrency = useMemo(
    () => operations.filter(o => o.currency === currency).slice().sort((a, b) => new Date(a.date) - new Date(b.date)),
    [operations, currency]
  );
  const sells   = opsInCurrency.filter(o => o.realizedGain != null);
  const wins    = sells.filter(o => o.realizedGain > 0).length;
  const winRate = sells.length > 0 ? round2((wins / sells.length) * 100) : null;

  const monthlySeries = useMemo(() => {
    const map = new Map();
    for (const o of opsInCurrency) {
      const key = monthKey(o.date);
      if (!map.has(key)) map.set(key, { month: key, buy: 0, sell: 0, realizedGain: 0 });
      const m = map.get(key);
      if (o.type === 'BUY') m.buy += o.total; else m.sell += o.total;
      if (o.realizedGain != null) m.realizedGain += o.realizedGain;
    }
    const sorted = [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
    let cumNet = 0, cumRealized = 0;
    return sorted.map(m => {
      cumNet += m.buy - m.sell;
      cumRealized += m.realizedGain;
      return { ...m, netCapital: round2(cumNet), cumRealized: round2(cumRealized) };
    });
  }, [opsInCurrency]);

  if (error) return <section className="card finance-panel">
    <p role="alert">No se pudieron cargar las inversiones.</p>
    <button className="btn-secondary" onClick={retry}>Reintentar</button>
  </section>;
  if (!data) return <LoadingStatus>Cargando inversiones…</LoadingStatus>;

  const money = amount => formatCurrency(amount, currency);
  const hasHistory = board.length > 0 || operations.length > 0;
  const hasCurrency = currencyBoard.length > 0 || opsInCurrency.length > 0;
  return (
    <div className="portfolio-page">
      <header>
        <button onClick={() => navigate('/investments')} className="investment-back">
          <Icon name="left" size={16} />Volver a Inversiones
        </button>
        <div className="portfolio-heading">
          <h1>Resumen de inversiones</h1>
          <select aria-label="Moneda de inversiones" className="input" value={currency} onChange={e => setCurrency(e.target.value)}>
            <option value="ARS">$ ARS</option>
            <option value="USD">US$ USD</option>
          </select>
        </div>
        <p>Posiciones y operaciones al {formatDate(data.today)}</p>
      </header>
      <QuoteStatus onRefresh={setRevision} />

      {!hasCurrency ? (
        <section className="portfolio-panel portfolio-blank">
          <Icon name="chart" size={36} />
          <h2>{hasHistory ? 'Sin inversiones en ' + currency : 'Sin datos para analizar'}</h2>
          <p>{hasHistory ? 'Seleccioná otra moneda para consultar tu cartera.' : 'Registrá una compra en Inversiones para ver cómo evoluciona tu cartera.'}</p>
        </section>
      ) : <>
        <section className="portfolio-overview" aria-label="Resultado de la cartera hoy">
          <div className="portfolio-value">
            <h2>Valor actual de la cartera · {currency}</h2>
            <strong>{money(totalCurrent)}</strong>
            <div>Retorno total <b>{totalInvested > 0 ? signed(totalReturnPct, pct(totalReturnPct)) : 'Sin base invertida'}</b></div>
          </div>
          <dl className="portfolio-gains">
            <div><dt>Capital invertido</dt><dd>{money(totalInvested)}</dd></div>
            <div><dt>Resultado no realizado</dt><dd className={tone(totalUnrealized)}>
              {signed(totalUnrealized, money(totalUnrealized))}
              {totalInvested > 0 && <small>{signed(totalUnrealizedPct, pct(totalUnrealizedPct))}</small>}
            </dd></div>
            <div><dt>Resultado realizado</dt><dd className={tone(totalRealized)}>{signed(totalRealized, money(totalRealized))}</dd></div>
          </dl>
        </section>
        <div className="portfolio-visuals">
          <div className="portfolio-column">
            <Activity monthlySeries={monthlySeries} currency={currency} />
            <dl className="portfolio-facts">
              <div><dt>Mayor concentración</dt><dd>{topHolding ? pct(topHolding.percentage) : 'Sin posiciones'}<small>{topHolding?.name}</small></dd></div>
              <div><dt>Efectividad en ventas</dt><dd>{winRate == null ? 'Sin ventas' : pct(winRate)}
                {sells.length > 0 && <small>{wins} de {sells.length} ventas con ganancia</small>}</dd></div>
            </dl>
          </div>
          <Allocation rows={assetPieData} activePositions={activePositions} currency={currency} />
        </div>
        <Positions ranking={ranking} bestRate={bestRate} worstRate={worstRate} currency={currency} />
        <div className="portfolio-split">
          <section className="portfolio-panel portfolio-accounts">
            <h2>Distribución por cuenta</h2>
            {byAccount.map(a => {
              const share = totalCurrent > 0 ? a.currentValue / totalCurrent * 100 : 0;
              return <div key={a.accountId || 'none'} className="portfolio-account">
                <div><strong>{a.accountName}</strong><span>{a.assetCount} {a.assetCount === 1 ? 'activo' : 'activos'}</span></div>
                <div><strong>{money(a.currentValue)}</strong><span>{pct(share)}</span></div>
                <div className="portfolio-track"><span style={{ width: share + '%' }} /></div>
                <div><span>Invertido {money(a.invested)}</span><Result gain={a.currentValue - a.invested} cost={a.invested} currency={currency} /></div>
              </div>;
            })}
            {!byAccount.length && <p>Sin posiciones activas</p>}
          </section>
          {byCurrency.length > 1 && <section className="portfolio-panel portfolio-currencies">
            <h2>Distribución por moneda</h2>
            {byCurrency.map(c => <div key={c.currency}>
              <strong>{c.currency}</strong>
              <div><strong>{formatCurrency(c.currentValue, c.currency)}</strong>
                <small>Invertido {formatCurrency(c.invested, c.currency)}</small></div>
            </div>)}
          </section>}
        </div>
      </>}
      <WealthPanel currency={currency} data={data} />
    </div>
  );
}
