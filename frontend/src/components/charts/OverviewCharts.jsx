import LoadingStatus from '../ui/LoadingStatus';
import { useEffect, useId, useState } from 'react';
import { AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../../services/api';
import { formatCurrency, formatMonth } from '../../utils/format';
import { chartRows, historyQuery } from '../../utils/overview';

const compact = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });
const tone = index => `var(--chart-category-${index + 1})`;

function ChartTooltip({ active, payload, label, currency }) {
  if (!active || !payload?.length) return null;
  return <div className="overview-tooltip">
    {label && <strong>{formatMonth(label)}</strong>}
    {payload.map(item => <p key={item.name}>{item.name} <b>{formatCurrency(item.value, currency)}</b></p>)}
  </div>;
}

export function OverviewCharts({ filters, charts, currency, local = false }) {
  const gradient = useId().replace(/:/g, '');
  const [range, setRange] = useState(6);
  const [mode, setMode] = useState('balance');
  const [history, setHistory] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (local || !filters.month) return;
    const controller = new AbortController();
    api.get('/dashboard', { params: historyQuery(filters), signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setHistory({ charts, monthly: data.charts.monthly });
      }).catch(() => {
        if (!controller.signal.aborted) setHistory({ charts, error: true });
      });
    return () => controller.abort();
  }, [filters, charts, attempt, local]);

  const monthly = local || !filters.month ? charts.monthly : history?.charts === charts && history.monthly;
  const rows = monthly && chartRows(monthly, filters, range, currency);
  const categories = (currency === 'USD' ? charts.categoryExpenseUSD : charts.categoryExpense) || [];
  const slices = categories.slice(0, 5);
  const remainder = categories.slice(5).reduce((sum, row) => sum + Number(row.value), 0);
  if (remainder) slices.push({ name: 'Resto de categorías', value: remainder });
  const expense = slices.reduce((sum, row) => sum + Number(row.value), 0);
  const axis = { stroke: 'var(--muted)', tickLine: false, axisLine: false, fontSize: 11 };
  const balance = mode === 'balance';
  const title = balance ? 'Flujo neto acumulado' : 'Ingresos y gastos';
  const period = filters.month ? `${range} meses hasta ${formatMonth(filters.month)}` : 'Período seleccionado';
  const Chart = balance ? AreaChart : BarChart;

  return <div className="overview-grid">
    <section className="card overview-panel">
      <div className="overview-panel-head">
        <div><h2>{title}</h2><p>{period} · {currency}</p></div>
        <div className="overview-controls">
          <select className="input" aria-label="Tipo de gráfico" value={mode} onChange={event => setMode(event.target.value)}>
            <option value="balance">Acumulado</option><option value="flow">Comparación</option>
          </select>
          {filters.month && <select className="input" aria-label="Rango del gráfico" value={range} onChange={event => setRange(Number(event.target.value))}>
            <option value={3}>3 meses</option><option value={6}>6 meses</option>
          </select>}
        </div>
      </div>
      {rows?.length ? <>
        <div className="overview-chart" role="img" aria-label={title + ' en ' + currency}>
          <ResponsiveContainer width="100%" height="100%">
            <Chart data={rows} margin={{ top: 10, right: 20, bottom: 0, left: 0 }}>
              <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-blue)" stopOpacity=".27" />
                <stop offset="100%" stopColor="var(--chart-blue)" stopOpacity=".015" />
              </linearGradient></defs>
              <CartesianGrid vertical={false} stroke="var(--chart-rule)" strokeDasharray="4 4" />
              <XAxis dataKey="month" {...axis} tickMargin={8} tickFormatter={key => rows.length > 12 ? formatMonth(key) : formatMonth(key).slice(0,3)} />
              <YAxis width={54} tickFormatter={value => compact.format(value)} {...axis} />
              <Tooltip content={<ChartTooltip currency={currency} />} />
              {balance && <Area type="monotone" name={title} dataKey="net" stroke="var(--chart-blue)" strokeWidth={3}
                dot={rows.length <= 12 ? { fill: 'var(--surface2)', strokeWidth: 2, r: 4 } : false}
                fill={`url(#${gradient})`} isAnimationActive={false} />}
              {!balance && <Bar dataKey="income" name="Ingresos" fill="var(--chart-green)" radius={[4,4,0,0]} maxBarSize={30} isAnimationActive={false} />}
              {!balance && <Bar dataKey="expense" name="Gastos" fill="var(--chart-red)" radius={[4,4,0,0]} maxBarSize={30} isAnimationActive={false} />}
            </Chart>
          </ResponsiveContainer>
        </div>
        <div className="chart-caption">{balance
          ? <>Incluye reembolsos <strong>{formatCurrency(rows.at(-1).net, currency)}</strong></>
          : <><span className="text-income">● Ingresos</span><span className="text-expense">● Gastos</span></>}
        </div>
      </> : <div className="overview-chart overview-empty">
        {history?.charts === charts && history?.error
          ? <><p role="alert">No se pudo cargar el historial.</p><button type="button" className="text-accent-light" onClick={() => { setHistory(null); setAttempt(v => v + 1); }}>Reintentar</button></>
          : rows ? <p role="status">Sin movimientos en este período.</p> : <LoadingStatus variant="compact">Cargando historial…</LoadingStatus>}
      </div>}
    </section>
    <section className="card overview-panel">
      <div className="overview-panel-head"><div><h2>Gastos por categoría</h2><p>Período seleccionado · {currency}</p></div></div>
      {expense > 0 ? <>
        <div className="overview-donut" role="img" aria-label="Distribución de gastos por categoría">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart><Pie data={slices} dataKey="value" nameKey="name" innerRadius="76%" outerRadius="96%" stroke="var(--surface2)" strokeWidth={3} isAnimationActive={false}>
              {slices.map((row, index) => <Cell key={index} fill={tone(index)} />)}
            </Pie><Tooltip content={<ChartTooltip currency={currency} />} /></PieChart>
          </ResponsiveContainer>
          <div className="overview-donut-total"><span>Total</span><strong>{formatCurrency(expense, currency)}</strong></div>
        </div>
        <ul className="overview-legend">
          {slices.map((row, index) => <li key={index}>
            <span aria-hidden="true" style={{ background: tone(index) }} />
            <span>{row.name}</span><strong>{formatCurrency(row.value, currency)}</strong>
          </li>)}
        </ul>
      </> : <p className="overview-empty">No hay gastos en {currency} para este período.</p>}
    </section>
  </div>;
}
