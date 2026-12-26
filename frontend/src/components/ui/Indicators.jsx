import { LineChart, Line, Tooltip, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { useState, useEffect } from 'react';
import { formatCurrency, formatRate } from '../../utils/format';
import { generateExcel } from '../../utils/excelExport';
import api from '../../services/api';

const methods = {
  calendar: 'Calendario',
  active: 'Meses activos',
  complete: 'Meses completos',
  moving3: 'Últimos 3 completos',
  moving6: 'Últimos 6 completos',
  moving12: 'Últimos 12 completos',
  median: 'Mediana calendario',
};
const metrics = {
  totalReimbursement: ['Reembolsos', 'Ingresos marcados como reintegro'],
  netExpense: ['Gastos netos', 'Gastos brutos menos reembolsos'],
  savingsRate: ['Tasa de ahorro', 'Ahorro neto / ingresos reales × 100'],
  capacity: ['Capacidad recurrente', 'Ingresos recurrentes menos gastos netos'],
  totalIncome: ['Ingresos reales', 'Entradas ordinarias y extraordinarias sin reintegros ni capital'],
  totalExpense: ['Gastos brutos', 'Consumos antes de descontar reembolsos'],
  balance: ['Ahorro acumulado', 'Ingresos reales menos gastos netos'],
  recurring: ['Ingreso recurrente', 'Conceptos con frecuencia recurrente'],
  essential: ['Esenciales', 'Importes clasificados como esenciales'],
  discretionary: ['Discrecionales', 'Gastos clasificados como discrecionales'],
  extraExpense: ['Extraordinarios', 'Gastos con frecuencia extraordinaria'],
  expenseRatio: ['Gastos / ingresos', 'Gastos netos / ingresos reales × 100'],
  averageRate: ['Tasa media', 'Media simple de tasas calculables en meses completos'],
};
export default function Indicators({ filters, report }) {
  const [target, unit] = useState(''),
    [fxSource, source] = useState('Manual'),
    [basis, period] = useState('cash'),
    [data, set] = useState(),
    [error, fail] = useState(''),
    [key, pick] = useState(''),
    [method, choose] = useState('calendar');
  useEffect(() => {
    set(null);
    fail('');
    if (!target && !key && basis === 'cash') return;
    const controller = new AbortController();
    const params = Object.fromEntries(
      Object.entries({ ...filters, target, fxSource, basis, metric: key }).filter(([, v]) => v),
    );
    api
      .get('/dashboard/snapshot', { params, signal: controller.signal })
      .then((r) => {
        if (controller.signal.aborted) return;
        if (basis === 'cash' && r.data.kpis.version !== report.kpis.version)
          fail('Hay movimientos nuevos. Actualizá el tablero.');
        else set(r.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('No se pudo conciliar el detalle');
      });
    return () => controller.abort();
  }, [target, fxSource, basis, filters, report, key]);
  const view = target ? data?.consolidated : basis === 'cash' ? report : data;
  const currencies = target ? [target] : filters.currency ? [filters.currency] : ['ARS', 'USD'];
  const rows = view?.charts.monthly || [];
  return (
    <section className="card p-4 space-y-3 text-sm">
      <h2 className="font-semibold">Salud financiera</h2>
      <div className="grid gap-2 sm:grid-cols-3">
        <select
          aria-label="Moneda de indicadores"
          className="input"
          value={target}
          onChange={(e) => unit(e.target.value)}
        >
          <option value="">Monedas originales</option>
          <option value="ARS">Consolidado ARS</option>
          <option value="USD">Consolidado USD</option>
        </select>
        {target && (
          <select
            aria-label="Cotización histórica"
            className="input"
            value={fxSource}
            onChange={(e) => source(e.target.value)}
          >
            {['Manual', 'Oficial', 'MEP'].map((k) => (
              <option key={k} value={k}>
                {k} histórica
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Período del reintegro"
          className="input"
          value={basis}
          onChange={(e) => period(e.target.value)}
        >
          <option value="cash">Reintegro al cobro</option>
          <option value="economic">Reintegro al mes del gasto</option>
        </select>
        <select
          aria-label="Promedio"
          className="input"
          value={method}
          onChange={(e) => choose(e.target.value)}
        >
          {Object.keys(methods).map((k) => (
            <option value={k} key={k}>
              {methods[k]}
            </option>
          ))}
        </select>
      </div>
      {target && <p>Se prioriza la cotización efectiva. Si falta, se busca la del día en Planificación.</p>}
      {error && <p role="alert">{error}</p>}
      {!!view?.missing?.length && (
        <details className="text-expense">
          <summary>Consolidación parcial · {view.missing.length} sin cotización</summary>
          {view.missing.map((t) => (
            <p className="break-all" key={t.id}>
              {t.day} · {t.id}
            </p>
          ))}
        </details>
      )}
      {rows.some((m) => !m.complete) && (
        <p>
          Hay meses incompletos o futuros. Los promedios excluyen meses futuros. Un mes sin registros puede
          tener información incompleta.
        </p>
      )}
      {view
        ? currencies.map((c) => {
            const s = c === 'USD' ? 'USD' : '',
              k = view.kpis;
            const fmt = (id, v) =>
              v == null
                ? 'No calculable'
                : ['savingsRate', 'averageRate', 'expenseRatio'].includes(id)
                  ? formatRate(v)
                  : formatCurrency(v, c);
            return (
              <div key={c} className="space-y-2">
                <strong>
                  {c} · {rows[0]?.month} — {rows.at(-1)?.month}
                </strong>
                {k['smallBase' + s] && (
                  <p className="text-expense">
                    Tasa poco representativa. Los ingresos son inferiores al 1 % del gasto bruto.
                  </p>
                )}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  {Object.entries(metrics).map(([id, [label, formula]], i) => (
                    <button
                      className={
                        'text-left bg-surface3 rounded-xl p-3 min-w-0 break-words ' + (i > 3 ? 'hidden' : '')
                      }
                      key={id}
                      title={formula}
                      onClick={() => pick(key === id ? '' : id)}
                    >
                      <span>{label}</span>
                      <br />
                      <strong>{fmt(id, k[id + s])}</strong>
                    </button>
                  ))}
                </div>
                <details>
                  <summary className="cursor-pointer">Más indicadores y promedios</summary>
                  {Object.entries(metrics)
                    .slice(4)
                    .map(([id, [label, formula]]) => (
                      <button
                        className="block text-left py-1"
                        key={id}
                        title={formula}
                        onClick={() => pick(id)}
                      >
                        {label} · {fmt(id, k[id + s])}
                      </button>
                    ))}
                  <p>
                    {methods[method]} · {rows.filter((m) => !m.future).length} meses calendario,{' '}
                    {rows.filter((m) => !m.future && m['count' + s]).length} activos,{' '}
                    {rows.filter((m) => m.complete).length} completos.
                  </p>
                  {Object.entries({
                    income: 'Ingresos',
                    recurring: 'Ingresos recurrentes',
                    expense: 'Gastos brutos',
                    netExpense: 'Gastos netos',
                    balance: 'Ahorro',
                  }).map(([id, label]) => (
                    <p key={id}>
                      {label} · {fmt(id, k['stats' + s][id][method])}
                    </p>
                  ))}
                </details>
                {key && (
                  <div className="space-y-1">
                    <button className="btn-secondary" onClick={() => pick('')}>
                      Cerrar detalle
                    </button>
                    <p>{metrics[key].join(' · ')}</p>
                    {!target && basis === 'cash' && report.previous && (
                      <p>Período anterior · {fmt(key, report.previous[key + s])}</p>
                    )}
                    <p>Fuente · Movimientos filtrados, por mes</p>
                    <div style={{ height: 165 }}>
                      <ResponsiveContainer>
                        <LineChart data={rows}>
                          <XAxis dataKey="month" />
                          <YAxis
                            width={60}
                            tickFormatter={(v) => v.toLocaleString('es-AR', { notation: 'compact' })}
                          />
                          <Tooltip formatter={(v) => fmt(key, v)} />
                          <Line
                            dataKey={
                              ({
                                totalReimbursement: 'reimbursement',
                                totalIncome: 'income',
                                totalExpense: 'expense',
                                balance: 'cumulative',
                                averageRate: 'savingsRate',
                              }[key] || key) + s
                            }
                            name={metrics[key][0]}
                            stroke="var(--chart-blue)"
                            strokeWidth={2}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    <details>
                      <summary>Movimientos que intervienen (importe original completo)</summary>
                      {data?.transactions
                        .filter((t) => t.contributes && (target ? t.equivalent != null : t.currency === c))
                        .map((t) => (
                          <p key={t.id}>
                            {t.date.slice(0, 10)} · {t.comment || t.category.name} ·{' '}
                            {formatCurrency(t.amount, t.currency)}{' '}
                            {t.rateUsed && ' · TC ' + t.rateUsed + ' → ' + formatCurrency(t.equivalent, c)}
                          </p>
                        ))}
                    </details>
                  </div>
                )}
              </div>
            );
          })
        : !error && 'Cargando indicadores…'}
      {data && target && (
        <button
          className="btn-secondary"
          onClick={() =>
            generateExcel({ ...data, filters: { ...filters, target, fxSource, basis, metric: key } })
          }
        >
          CSV con equivalencias
        </button>
      )}
    </section>
  );
}
