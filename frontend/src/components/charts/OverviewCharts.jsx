import LoadingIndicator from '../ui/LoadingIndicator';
import { useEffect, useId, useState } from 'react';
import { AreaChart, Area, PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../../services/api';
import { formatCurrency, formatRate } from '../../utils/format';

const compact = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });
const monthName = new Intl.DateTimeFormat('es-AR', { month: 'short', timeZone: 'UTC' });
const share = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 });

function ChartTooltip({ active, payload, label, currency, rate }) {
  if (!active || !payload?.length) return null;
  return <div className="overview-tooltip">
    {label && <strong>{label}</strong>}
    {payload.map(item => <p key={item.name}>{item.name} <b>{rate ? formatRate(item.value) : formatCurrency(item.value,currency)}</b></p>)}
  </div>;
}

export function OverviewCharts({filters,charts,kpis}) {
  const gradient=useId().replace(/:/g,'');
  const [range,setRange]=useState(0);
  const [mode,setMode]=useState('cumulative');
  const [unit,setUnit]=useState('ARS');
  const currency=filters.currency||unit,s=currency==='USD'?'USD':'';
  const [history,setHistory]=useState(null);
  const end=charts.monthly.at(-1)?.month;
  useEffect(()=>{
    if(!range||!end)return;
    const start=new Date(end+'-01T00:00Z'),last=new Date(start);
    start.setUTCMonth(start.getUTCMonth()-range+1);
    last.setUTCMonth(last.getUTCMonth()+1); last.setUTCDate(0);
    const params={...filters,month:undefined,year:undefined,dateFrom:start.toISOString().slice(0,10),dateTo:filters.dateTo||last.toISOString().slice(0,10)};
    const controller=new AbortController();
    api.get('/dashboard',{params,signal:controller.signal}).then(({data})=>{
      if(!controller.signal.aborted)setHistory({charts,range,rows:data.charts.monthly});
    }).catch(()=>{if(!controller.signal.aborted)setHistory({charts,range,error:true});});
    return ()=>controller.abort();
  },[range,filters,charts,end]);
  const current=history?.charts===charts&&history.range===range;
  const rows=!range?charts.monthly:current?history.rows:null;
  const slices=charts['categoryExpense'+s],expense=kpis['totalExpense'+s];
  const modes={cumulative:'Ahorro acumulado',balance:'Ahorro mensual',cashFlow:'Flujo de caja',flow:'Ingresos y gastos brutos',netExpense:'Gastos netos',reimbursement:'Reembolsos',savingsRate:'Tasa de ahorro'};
  const labels=modes[mode];
  const axis = { stroke: 'var(--muted)', tickLine: false, axisLine: false, fontSize: 11 };
  const chartAnimation = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return <div className="overview-grid">
    <section className="card overview-panel">
      <div className="overview-panel-head">
        <div><h2>{labels}</h2><p>{range?'Período independiente':'Período filtrado'} · {currency} · {rows?.[0]?.month} — {rows?.at(-1)?.month}</p></div>
        <div className="overview-controls" style={{flexWrap:'wrap'}}>
          {!filters.currency&&<select className="input" aria-label="Moneda del gráfico" value={unit} onChange={e=>setUnit(e.target.value)}><option>ARS</option><option>USD</option></select>}
          <select className="input" aria-label="Tipo de gráfico" value={mode} onChange={e=>setMode(e.target.value)}>
            {Object.entries(modes).map(([key,name])=><option key={key} value={key}>{name}</option>)}
          </select>
          <select className="input" aria-label="Rango del gráfico" value={range} onChange={e=>setRange(Number(e.target.value))}>
            <option value={0}>Filtros</option><option value={3}>3 meses</option><option value={6}>6 meses</option>
          </select>
        </div>
      </div>
      {rows ? <div className="overview-chart" role="img" aria-label={labels}>
        <ResponsiveContainer width="100%" height="100%">
          {mode !== 'flow'
            ? <AreaChart data={rows}>
                <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-blue)" stopOpacity="var(--chart-area-opacity)" />
                  <stop offset="100%" stopColor="var(--chart-blue)" stopOpacity={0} />
                </linearGradient></defs>
                <CartesianGrid vertical={false} stroke="var(--chart-rule)" />
                <XAxis dataKey="month" {...axis} /><YAxis width={60} tickFormatter={value => compact.format(value)} {...axis} />
                <Tooltip content={<ChartTooltip currency={currency} rate={mode==='savingsRate'} />} />
                <Area type="monotone" name={labels} dataKey={mode+s} stroke="var(--chart-blue)" strokeWidth={2} fill={`url(#${gradient})`} isAnimationActive={chartAnimation} />
              </AreaChart>
            : <BarChart data={rows}>
                <CartesianGrid vertical={false} stroke="var(--chart-rule)" />
                <XAxis dataKey="month" {...axis} /><YAxis width={60} tickFormatter={value => compact.format(value)} {...axis} />
                <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ fill: 'var(--surface3)' }} />
                <Bar dataKey={'income'+s} name="Ingresos" fill="var(--chart-green)" radius={[2, 2, 0, 0]} maxBarSize={24} isAnimationActive={chartAnimation} />
                <Bar dataKey={'expense'+s} name="Gastos" fill="var(--chart-red)" radius={[2, 2, 0, 0]} maxBarSize={24} isAnimationActive={chartAnimation} />
              </BarChart>}
        </ResponsiveContainer>
      </div> : <div className="overview-chart overview-empty" role={current && history.error ? 'alert' : 'status'}>
        {current && history.error ? 'No se pudo cargar el historial.' : 'Cargando historial…'}
      </div>}
    </section>
    <section className="card overview-panel">
      <div className="overview-panel-head"><div><h2>Gastos por categoría</h2><p>Distribución del período en {currency}</p></div></div>
      {expense > 0 ? <>
        <div className="overview-donut" role="img" aria-label="Distribución de gastos por categoría">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart><Pie data={slices} dataKey="value" nameKey="name" innerRadius="77%" outerRadius="92%" stroke="var(--surface2)" strokeWidth={2} isAnimationActive={chartAnimation}>
              {slices.map((row, index) => <Cell key={row.name} fill={fill(tones[index % tones.length])} />)}
            </Pie><Tooltip content={<ChartTooltip currency={currency} />} /></PieChart>
          </ResponsiveContainer>
          <div className="overview-donut-total"><span>Total</span><strong>{formatCurrency(expense,currency)}</strong></div>
        </div>
        <ul className="overview-legend">
          {slices.map((row, index) => <li key={row.name}>
            <span aria-hidden="true" style={{ background: fill(tones[index % tones.length]) }} />
            <span>{row.name}</span><strong>{formatCurrency(row.value,currency)}</strong>
          </li>)}
        </ul>
      </> : <p className="overview-empty">Todavía no hay gastos en {currency} para este período.</p>}
    </section>
  </div>;
}

export function OverviewSpending({ categories = [] }) {
  const top = categories.slice(0, 5);
  const remainder = categories.slice(5).reduce((sum, row) => sum + Number(row.value), 0);
  const slices = remainder ? [...top, { name: 'Resto de categorías', value: remainder }] : top;
  const expense = slices.reduce((sum, row) => sum + Number(row.value), 0);

  return <section className="card overview-panel overview-spending">
    <div className="overview-panel-head">
      <div><h2>Gastos por categoría</h2><p>Distribución del período en ARS</p></div>
    </div>
    {expense > 0 ? <>
      <div className="spending-total"><span>Total del período</span><strong>{formatCurrency(expense)}</strong></div>
      <div className="overview-spending-bar" aria-hidden="true">
        {slices.map((row, index) => <span key={index} style={{ flexBasis: `${Number(row.value) / expense * 100}%` }} />)}
      </div>
      <ol className="overview-spending-list">
        {slices.map((row, index) => <li key={index}>
          <span className="overview-spending-key" aria-hidden="true" />
          <span className="overview-spending-category">{row.name}</span>
          <strong>{formatCurrency(row.value)}</strong>
          <small>{share.format(Number(row.value) / expense)}</small>
        </li>)}
      </ol>
    </> : <p className="overview-empty">Todavía no hay gastos en ARS para este período.</p>}
  </section>;
}
const tones = ['--chart-category-1', '--chart-category-2', '--chart-category-3', '--chart-category-4', '--chart-category-5'];
const fill = token => `var(${token})`;
