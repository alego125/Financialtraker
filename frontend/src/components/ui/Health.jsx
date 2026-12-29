import { useState, useEffect } from 'react';
import { LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency, formatRate } from '../../utils/format';
import api from '../../services/api';
import Simulator from './Simulator';
const defaults = { source: 'Manual', currency: 'ARS', side: 'Activo' };
export default function Health({ month, onChange, simulate, seed }) {
  const [v, set] = useState(defaults),
    [kind, choose] = useState('fx'),
    [currency, unit] = useState('ARS'),
    [data, load] = useState(),
    [error, report] = useState(''),
    [tick, reload] = useState(0),
    [fxSource, source] = useState('Manual');
  const refresh = () => reload((n) => n + 1);
  useEffect(() => {
    const c = new AbortController(),
      date = new Date(month + '-01T00:00Z');
    if (isNaN(date)) return;
    const dateTo = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
      .toISOString()
      .slice(0, 10);
    date.setUTCMonth(date.getUTCMonth() - 11);
    load(null);
    api
      .get('/planning/health', {
        params: { dateFrom: date.toISOString().slice(0, 10), dateTo, fxSource },
        signal: c.signal,
      })
      .then((r) => {
        if (!c.signal.aborted) load(r.data);
      })
      .catch(() => {
        if (!c.signal.aborted) report('No se pudo consultar el patrimonio');
      });
    return () => c.abort();
  }, [month, tick, fxSource]);
  async function save(e) {
    e.preventDefault();
    try {
      await api.post('/planning/entries', { kind, data: v });
      report('');
      refresh();
      onChange();
      set(defaults);
    } catch (err) {
      report(err.response?.data?.error || 'Revisá la valuación');
    }
  }
  const w = data?.position[currency],
    fmt = (n) => (n == null ? 'No calculable' : formatCurrency(n, currency));
  const saved = new Map(data?.entries.filter((e) => e.kind === 'scenario').map((e) => [e.key, e.data]));
  const rates = ['Manual', 'MEP', 'Oficial'].map((k) => <option key={k}>{k}</option>);
  if(simulate)return <Simulator initial={seed} saved={[...saved.values()]} refresh={refresh} />;
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <details className="card p-4 space-y-3 text-sm">
        <summary className="font-semibold cursor-pointer">Cotizaciones, inflación y valuaciones</summary>
        <p>
          Registrá solo bienes y deudas fuera de tus cuentas. Repetí nombre, tipo y moneda para actualizar una
          valuación. Para dar de baja un bien, registrá valor cero y desglosá el cobro en Transacciones.
        </p>
        <form className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" onSubmit={save}>
          <label>
            Registro
            <select
              className="input"
              value={kind}
              onChange={(e) => {
                choose(e.target.value);
                set(defaults);
              }}
            >
              <option value="fx">Cotización ARS por USD</option>
              <option value="ipc">Inflación mensual %</option>
              <option value="asset">Bien o deuda</option>
            </select>
          </label>
          <label>
            Fecha
            <input
              className="input"
              type="date"
              required
              value={v.date || ''}
              onChange={(e) => set({ ...v, date: e.target.value })}
            />
          </label>
          <label>
            Valor
            <input
              type="number"
              className="input"
              step="any"
              required
              value={v.value ?? ''}
              onChange={(e) => set({ ...v, value: e.target.value })}
            />
          </label>
          <label>
            Fuente
            {kind === 'fx' ? (
              <select
                className="input"
                value={v.source}
                onChange={(e) => set({ ...v, source: e.target.value })}
              >
                {rates}
              </select>
            ) : (
              <input
                required
                className="input"
                value={v.source}
                onChange={(e) => set({ ...v, source: e.target.value })}
              />
            )}
          </label>
          {kind === 'asset' && (
            <>
              <label>
                Nombre
                <input
                  className="input"
                  required
                  value={v.name || ''}
                  onChange={(e) => set({ ...v, name: e.target.value })}
                />
              </label>
              <label>
                Tipo
                <select
                  className="input"
                  value={v.side}
                  onChange={(e) => set({ ...v, side: e.target.value })}
                >
                  <option>Activo</option>
                  <option>Pasivo</option>
                </select>
              </label>
              <label>
                Moneda
                <select
                  className="input"
                  value={v.currency}
                  onChange={(e) => set({ ...v, currency: e.target.value })}
                >
                  <option>ARS</option>
                  <option>USD</option>
                </select>
              </label>
            </>
          )}
          {kind === 'ipc' && (
            <label>
              <input
                type="checkbox"
                checked={!!v.projected}
                onChange={(e) => set({ ...v, projected: e.target.checked })}
              />{' '}
              Proyectada
            </label>
          )}
          <button className="btn-primary">Registrar</button>
        </form>
        {data?.entries
          .filter((e) => e.kind === kind)
          .reverse()
          .map(({ id, data: r }) => (
            <p key={id}>
              {r.date} · {r.name || r.source} · {r.value} {r.currency || ''} {r.projected ? 'proyectada' : ''}
            </p>
          ))}
      </details>
      {w && (
        <details className="card p-4 text-sm space-y-3">
          <summary className="font-semibold cursor-pointer">Patrimonio personal y poder adquisitivo</summary>
          <p>
            Posición al {data.now} en cuentas personales. Se excluyen cuentas compartidas. Las inversiones
            vinculadas suman solo su resultado no realizado. Historial al costo, con valuación de mercado en
            el mes actual.
          </p>
          <div className="flex gap-2">
            <select
              className="input"
              aria-label="Moneda patrimonial"
              value={currency}
              onChange={(e) => unit(e.target.value)}
            >
              <option>ARS</option>
              <option>USD</option>
            </select>
            <select
              className="input"
              aria-label="Cotización actual"
              value={fxSource}
              onChange={(e) => source(e.target.value)}
            >
              {rates}
            </select>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Object.entries({
              assets: 'Activos',
              cash: 'Liquidez',
              debt: 'Deuda',
              net: 'Patrimonio neto',
              gain: 'Resultado no realizado',
              future: 'Cuotas futuras registradas',
            }).map(([k, l]) => (
              <p key={k}>
                {l}
                <br />
                <strong>{fmt(w[k])}</strong>
              </p>
            ))}
          </div>
          <p>
            {data.valued
              ? 'Patrimonio consolidado ' + fmt(data.valued[currency]) + ' a ' + data.fx
              : 'Falta la cotización de hoy para consolidar.'}
          </p>
          <p>
            Doce meses hasta {month} · Deuda / ingresos {formatRate(w.debtRatio)} · Cobertura de gastos
            esenciales en meses {w.coverage ?? 'No calculable'}.
          </p>
          <p>
            Flujo efectivo {fmt(w.effective)} · Pagos de tarjetas {fmt(w.paid)}. Se incluyen compras propias
            en tarjetas compartidas y se sustituyen los consumos a crédito por los pagos realizados.
          </p>
          <div style={{ height: 220 }}>
            <ResponsiveContainer>
              <LineChart data={w.history}>
                <XAxis dataKey="month" />
                <YAxis width={70} tickFormatter={(v) => v.toLocaleString('es-AR', { notation: 'compact' })} />
                <Tooltip formatter={fmt} />
                <Line dataKey="net" name="Patrimonio" stroke="#0d9488" />
                <Line dataKey="debt" name="Deuda" stroke="#e45c54" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {w.history.map((r) => (
            <p key={r.month}>
              {r.month} · {fmt(r.net)} · Variación {fmt(r.delta)}
            </p>
          ))}
          <h3>Pesos constantes al inicio de {data.monthly[0]?.month}</h3>
          {data.monthly.map((r) => (
            <p key={r.month}>
              {r.month} ·{' '}
              {r.missing
                ? 'Serie de IPC incompleta'
                : `IPC acumulado ${r.inflation}% · Ingreso real ${formatCurrency(r.realIncome)} · Gasto nominal ${formatCurrency(r.netExpense)} / real ${formatCurrency(r.realExpense)} · Ahorro real ${formatCurrency(r.realSavings)} · Poder de compra ${formatRate(r.purchasing)} · Salario real (variación) ${formatRate(r.wage)}`}
            </p>
          ))}
        </details>
      )}
    </>
  );
}
