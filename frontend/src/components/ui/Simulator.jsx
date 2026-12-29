import { useState, useRef } from 'react';
import { LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../../services/api';
import { formatCurrency, formatRate } from '../../utils/format';

const fields = {
  name: 'Nombre de la meta',
  base: 'Mes base (cerrado)',
  due: 'Fecha objetivo',
  target: 'Importe objetivo',
  initial: 'Capital inicial',
  contribution: 'Aporte mensual adicional',
  costs: 'Costos',
  reserve: 'Reserva de emergencia',
  salary: 'Sueldo mensual ARS',
  expense: 'Gastos mensuales ARS',
  usdExpense: 'Gastos mensuales USD',
  inflation: 'Inflación mensual %',
  fx: 'ARS por USD inicial',
  fx12: 'ARS por USD al mes 12',
  devaluation: 'Devaluación mensual % sin valor al mes 12',
  yield: 'Rendimiento mensual %',
  payDay: 'Día de cobro',
  expenseDay: 'Día de gastos',
  saveDay: 'Día de aporte',
  low: 'Aumento % conservador',
  middle: 'Aumento % intermedio',
  high: 'Aumento % optimista',
  raise: 'Aumento % personalizado',
};
const blank = { currency: 'ARS', events: [], changes: [] };
const colors = ['#d97706', '#0d9488', '#6366f1', '#db2777'];
export default function Simulator({ saved, refresh, initial }) {
  const [p, set] = useState(()=>({...blank,...initial})),
    [result, show] = useState(),
    [error, report] = useState(''),
    version = useRef(0);
  const patch = (v) => {
    version.current++;
    set({ ...p, ...v });
    show(null);
    report('');
  };
  function field(k, label, obj = p, update = patch) {
    const type = { name: 'text', base: 'month', due: 'date', date: 'date', month: 'month' }[k] || 'number';
    return (
      <label key={k}>
        {label}
        <input
          className="input"
          required={['name', 'base', 'due', 'target', 'date', 'month', 'value'].includes(k)}
          type={type}
          step={type === 'number' ? 'any' : undefined}
          value={obj[k] ?? ''}
          onChange={(e) => update({ [k]: e.target.value })}
        />
      </label>
    );
  }
  function select(k, items, obj = p, update = patch) {
    return (
      <select
        className="input"
        aria-label={k === 'kind' ? 'Tipo de evento' : 'Moneda'}
        value={obj[k]}
        onChange={(e) => update({ [k]: e.target.value })}
      >
        {items.map((i) => (
          <option key={i}>{i}</option>
        ))}
      </select>
    );
  }
  async function submit(e) {
    e.preventDefault();
    const run = ++version.current;
    try {
      const { data } = await api.post('/planning/simulate', p);
      if (run !== version.current) return;
      report('');
      show(data);
      if (e.nativeEvent.submitter?.value === 'save') {
        await api.post('/planning/entries', { kind: 'scenario', data: p });
        refresh();
      }
    } catch (err) {
      if (run === version.current) report(err.response?.data?.error || 'Revisá los parámetros');
    }
  }
  return (
    <details open className="card p-4 space-y-3 text-sm">
      <summary className="font-semibold cursor-pointer">Simulador de objetivos</summary>
      {saved.map((v) => (
        <button className="btn-secondary" key={v.name} onClick={() => patch(v)}>
          {v.name}
        </button>
      ))}
      <p>
        Capital, aportes, reserva y costos en la moneda objetivo. El ahorro del sueldo se suma al aporte
        adicional. Los días vacíos se liquidan a fin de mes. Los aumentos rigen desde el primer mes
        proyectado.
      </p>
      {saved.some((v) => v.name !== p.name && v.currency === p.currency && +v.initial > 0) &&
        +p.initial > 0 && (
          <p role="alert">
            Otra meta usa capital inicial en esta moneda. Verificá que no hayas reservado los mismos fondos
            dos veces.
          </p>
        )}
      <form className="space-y-3" onSubmit={submit}>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label>Moneda objetivo{select('currency', ['ARS', 'USD'])}</label>
          {Object.entries(fields).map(([k, l]) => field(k, l))}
        </div>
        {['events', 'changes'].map((key) => (
          <div key={key}>
            {p[key].map((v, i) => {
              const update = (delta) =>
                patch({ [key]: p[key].map((a, j) => (i === j ? { ...a, ...delta } : a)) });
              return (
                <div key={i} className="grid sm:grid-cols-3 gap-2 my-2">
                  {key === 'events' ? (
                    <>
                      {field('date', 'Fecha', v, update)}
                      <label>
                        Concepto
                        {select('kind', ['Ingreso', 'Bono', 'Aguinaldo', 'Venta', 'Gasto'], v, update)}
                      </label>
                      {!['Aguinaldo', 'Bono'].includes(v.kind) && (
                        <label>Moneda{select('currency', ['ARS', 'USD'], v, update)}</label>
                      )}
                      {field(
                        'value',
                        ['Aguinaldo', 'Bono'].includes(v.kind) ? '% del sueldo' : 'Importe neto',
                        v,
                        update,
                      )}
                    </>
                  ) : (
                    <>
                      {field('month', 'Mes', v, update)}
                      {field('raise', 'Aumento % para todos', v, update)}
                      {field('inflation', 'Inflación %', v, update)}
                      {field('devaluation', 'Devaluación %', v, update)}
                    </>
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => patch({ [key]: p[key].filter((_, j) => i !== j) })}
                  >
                    Quitar
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="btn-secondary"
              onClick={() => patch({ [key]: [...p[key], { kind: 'Ingreso', currency: p.currency }] })}
            >
              {key === 'events' ? '+ Cobro, venta o gasto puntual' : '+ Cambiar tasas de un mes'}
            </button>
          </div>
        ))}
        <button className="btn-primary">Comparar</button>{' '}
        <button className="btn-secondary" value="save">
          Guardar y comparar
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <p>
            Variación mensual del dólar {result.growth}% · Objetivo con costos y reserva al {p.due}
          </p>
          <div style={{ height: 220 }}>
            <ResponsiveContainer>
              <LineChart
                data={result.scenarios[0].series.map((row, i) => ({
                  month: row.month,
                  ...Object.fromEntries(result.scenarios.map((s) => [s.name, s.series[i].capital])),
                }))}
              >
                <XAxis dataKey="month" />
                <YAxis width={75} tickFormatter={(v) => v.toLocaleString('es-AR', { notation: 'compact' })} />
                <Tooltip formatter={(v) => formatCurrency(v, p.currency)} />
                {result.scenarios.map((s, i) => (
                  <Line key={s.name} dataKey={s.name} stroke={colors[i]} strokeWidth={2} dot={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {result.scenarios.map((s, i) => {
              const fmt = (v) => (v == null ? 'No calculable' : formatCurrency(v, p.currency));
              return (
                <details className="bg-surface3 rounded-xl p-3" key={s.name}>
                  <summary style={{ borderLeft: '4px solid ' + colors[i], paddingLeft: 8 }}>
                    {s.name} · {fmt(s.capital)} · {formatRate(s.percent)}
                  </summary>
                  <p>
                    Faltante {fmt(s.gap)} · Primer cierre con fondos suficientes{' '}
                    {s.reached || 'fuera del horizonte'}
                  </p>
                  <p>
                    Aporte mensual necesario {fmt(s.required)}. Recorte o ingreso adicional mensual{' '}
                    {fmt(s.extra)}.
                  </p>
                  <p>
                    Sin ventas {fmt(s.withoutSale)} · Impacto de ventas {fmt(s.sale)}
                  </p>
                  {s.series.map((r) => (
                    <p key={r.month}>
                      {r.cutoff} · {fmt(r.capital)} · USD a {r.rate ?? '—'} · IPC acumulado {r.inflation}%
                    </p>
                  ))}
                </details>
              );
            })}
          </div>
        </>
      )}
    </details>
  );
}
