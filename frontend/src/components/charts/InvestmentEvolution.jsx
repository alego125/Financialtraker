import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Icon from '../ui/Icon';
import { investmentEvolution, withAssetAverage } from '../../utils/investmentEvolution';
import { formatCurrency, formatDate } from '../../utils/format';

const lines = Array.from({ length: 6 }, (_, index) => `var(--chart-category-${index + 1})`);
const dashes = [undefined, '6 3', '2 3', '8 3 2 3'];
const axis = { stroke: 'var(--muted)', tickLine: false, axisLine: false, fontSize: 11 };
const compact = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('es-AR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const averageSeries = { id: 'asset-average', name: 'Promedio de activos visibles', color: 'var(--text)', dash: '7 4', average: true };

function addLineStyles(series) {
  return series.map((item, index) => ({ ...item, color: lines[index % lines.length], dash: dashes[Math.floor(index / lines.length) % dashes.length] }));
}

function EvolutionTooltip({ active, label, payload, currency }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="overview-tooltip max-h-52 max-w-[70vw] overflow-auto">
      <strong>{formatDate(label)} · {currency}</strong>
      {payload.map(item => <p key={item.name}>{item.name} <b className="tabular-nums">{formatCurrency(item.value, currency)}</b></p>)}
    </div>
  );
}

function EvolutionChart({ rows, series, currency, title, empty }) {
  const hasData = series.length > 0 && rows.length > 0;
  if (!hasData) return <p className="overview-empty">{empty}</p>;
  const axisDate = (rows.at(-1).time - rows[0].time) / 86_400_000 > 120 ? longDate : shortDate;
  return (
    <>
      <ul aria-label="Series visibles" className="flex max-h-24 flex-wrap gap-x-4 gap-y-2 overflow-y-auto text-xs text-[var(--muted)]">
        {series.map(item => <li key={item.id} className="inline-flex min-w-0 items-center gap-1.5">
          <span aria-hidden="true" className="w-4 shrink-0 border-t-2" style={{ borderColor: item.color, borderStyle: item.dash ? 'dashed' : 'solid' }} />
          <span className="break-words">{item.name}</span>
        </li>)}
      </ul>
      <div className="mt-4 h-64 min-w-0 sm:h-72" role="img" aria-label={`${title} en ${currency}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 10, right: 20, bottom: 4, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-rule)" />
            <XAxis dataKey="time" type="number" domain={['dataMin', 'dataMax']} tickCount={5}
              ticks={rows.length === 1 ? [rows[0].time] : undefined} minTickGap={24}
              tickFormatter={value => axisDate.format(value)} {...axis} />
            <YAxis width={52} tickFormatter={value => compact.format(value)} {...axis} />
            <Tooltip content={<EvolutionTooltip currency={currency} />} />
            {series.map(item => {
              const value = row => item.average ? row.average : row.values.get(item.id);
              const points = rows.filter(row => value(row) != null).length;
              return (
                <Line key={item.id} name={item.name} dataKey={value} stroke={item.color}
                  strokeWidth={item.average ? 2.5 : 2} strokeDasharray={item.dash} isAnimationActive={false}
                  dot={points === 1 ? { r: 3, fill: item.color } : false} activeDot={{ r: 4 }} />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

export default function InvestmentEvolution({ operations, assets, currency }) {
  const [hiddenAssets, setHiddenAssets] = useState([]);
  const history = useMemo(() => investmentEvolution(operations, assets, currency), [operations, assets, currency]);
  const availableAssets = addLineStyles(history.assets);
  const visibleAssets = availableAssets.filter(asset => !hiddenAssets.includes(asset.id));
  const averageRows = withAssetAverage(history.assetRows, visibleAssets.map(asset => asset.id));
  const clearFilter = () => {
    const ids = new Set(availableAssets.map(asset => asset.id));
    setHiddenAssets(current => current.filter(id => !ids.has(id)));
  };

  return (
    <div className="grid min-w-0 gap-5">
      <section className="card overview-panel min-w-0" aria-label="Evolución de activos">
        <header className="overview-panel-head">
          <div>
            <h2>Evolución de activos</h2>
            <p>Valor estimado de cada activo sumado entre todas sus cuentas · {currency}</p>
          </div>
          {availableAssets.length > 0 && (
            <details className="max-w-full">
              <summary className="btn-secondary min-h-11 cursor-pointer list-none gap-2 px-3 text-sm [&::-webkit-details-marker]:hidden">
                <Icon name="filter" size={16} /> Activos visibles ({visibleAssets.length}/{availableAssets.length})
              </summary>
              <fieldset className="mt-2 max-h-56 w-full min-w-0 space-y-1 overflow-y-auto border border-[var(--border)] bg-surface2 p-3">
                <legend className="sr-only">Activos visibles en el gráfico</legend>
                <button type="button" className="min-h-9 text-sm font-semibold underline" onClick={clearFilter}>Mostrar todos</button>
                {availableAssets.map(asset => (
                  <label key={asset.id} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={!hiddenAssets.includes(asset.id)}
                      className="accent-[var(--primary)]"
                      onChange={event => {
                        const { checked } = event.target;
                        setHiddenAssets(current => checked ? current.filter(id => id !== asset.id) : [...current, asset.id]);
                      }} />
                    {asset.name}
                  </label>
                ))}
              </fieldset>
            </details>
          )}
        </header>
        <EvolutionChart rows={averageRows} series={visibleAssets.length ? [...visibleAssets, averageSeries] : []}
          currency={currency} title="Evolución de activos"
          empty={availableAssets.length ? 'Seleccioná al menos un activo para ver su evolución.' : `No hay operaciones registradas en ${currency}.`} />
        {availableAssets.length > 0 && <p className="mt-3 text-xs text-[var(--muted)]">
          Promedio simple por fecha de los activos visibles con datos. Los cierres mensuales estiman el valor con el último precio de operación registrado hasta esa fecha. Hoy se usa el precio de referencia si está informado.
        </p>}
      </section>
      <section className="card overview-panel min-w-0" aria-label="Evolución de cuentas de inversión">
        <header className="overview-panel-head">
          <div>
            <h2>Evolución de cuentas de inversión</h2>
            <p>Valor estimado de las posiciones vinculadas a cada cuenta · {currency}</p>
          </div>
        </header>
        <EvolutionChart rows={history.accountRows} series={addLineStyles(history.accounts)} currency={currency}
          title="Evolución de cuentas de inversión" empty={`No hay operaciones vinculadas a cuentas en ${currency}.`} />
        {history.accounts.length > 0 && <p className="mt-3 text-xs text-[var(--muted)]">
          Incluye el valor de los activos en cada cuenta. El efectivo y los movimientos sin cuenta quedan fuera de este gráfico.
        </p>}
      </section>
    </div>
  );
}
