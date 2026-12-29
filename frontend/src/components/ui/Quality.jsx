import { useEffect, useState } from 'react';
import api from '../../services/api';
import { formatCurrency } from '../../utils/format';
export default function Quality({ edit, version, expanded=false }) {
  const [open, toggle] = useState(expanded),
    [data, set] = useState(),
    [error, report] = useState(''),
    [tick, reload] = useState(0),
    [months, range] = useState(6);
  useEffect(() => {
    if (!open) return;
    const c = new AbortController();
    set(null);
    api
      .get('/transactions/quality', { signal: c.signal })
      .then((r) => set(r.data))
      .catch(() => {
        if (!c.signal.aborted) report('No se pudo cargar la revisión');
      });
    return () => c.abort();
  }, [open, version, tick]);
  async function decide(a, action, link) {
    try {
      await api.post('/transactions/quality', { ...a, action, link });
      report('');
      reload((n) => n + 1);
    } catch (e) {
      report(e.response?.data?.error || 'No se pudo revisar');
    }
  }
  const rows = new Map(data?.transactions.map((t) => [t.id, t]));
  const label = (t) =>
    t
      ? [t.date.slice(0, 10), t.comment || t.category.name, formatCurrency(t.amount, t.currency)].join(' · ')
      : 'Movimiento eliminado';
  const until = new Date();
  until.setUTCDate(1);
  until.setUTCMonth(until.getUTCMonth() + months);
  return (
    <details open={open}
      className="card p-4 text-sm space-y-3"
      onToggle={(e) => {
        if (e.target === e.currentTarget) toggle(e.target.open);
      }}
    >
      <summary className="cursor-pointer font-semibold">Calidad de datos y calendario de cuotas</summary>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <h3>{data.alerts.length} advertencias pendientes</h3>
          {data.alerts.map((a) => (
            <div className="border-b border-[var(--border)] py-2 space-y-2" key={a.key}>
              <b>{a.reason}</b>
              <p>{label(rows.get(a.id))}</p>
              {a.other && <p>Comparar con {label(rows.get(a.other))}</p>}
              <div className="flex gap-2 flex-wrap">
                <button className="btn-primary" onClick={() => edit(rows.get(a.id))}>
                  Editar
                </button>
                {['Correcto', 'Descartar', 'Duplicado'].map((action) => (
                  <button className="btn-secondary" key={action} onClick={() => decide(a, action)}>
                    {action}
                  </button>
                ))}
              </div>
              <select className="input" value="" onChange={(e) => decide(a, 'Vincular', e.target.value)}>
                <option value="">Vincular para revisión…</option>
                {data.transactions
                  .filter((t) => t.id !== a.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {label(t)}
                    </option>
                  ))}
              </select>
            </div>
          ))}
          <details>
            <summary>Historial de revisiones y ediciones</summary>
            {data.history.map((h) => (
              <p key={h.id}>
                {h.createdAt.slice(0, 10)} · {h.data.action || 'Edición'} ·{' '}
                {h.data.reason || label(h.data.before)} {h.data.link && label(rows.get(h.data.link))}
                {h.kind === 'review' ? (
                  <button className="btn-secondary" onClick={() => decide(h.data, 'Reabrir')}>
                    Reabrir
                  </button>
                ) : (
                  rows.has(h.key) && (
                    <button className="btn-secondary" onClick={() => edit(h.data.before)}>
                      Revisar y restaurar
                    </button>
                  )
                )}
              </p>
            ))}
          </details>
          <label>
            Vencimientos, incluidos los atrasados
            <select value={months} className="input" onChange={(e) => range(+e.target.value)}>
              {[3, 6, 12].map((n) => (
                <option key={n} value={n}>
                  {n} meses
                </option>
              ))}
            </select>
          </label>
          {data.plans.map((p) => {
            const t = rows.get(p.id);
            return (
              <div key={p.id}>
                <button className="btn-secondary" onClick={() => edit(t)}>
                  {label(t)} · {p.status}
                </button>
                <p>
                  Capital pendiente {formatCurrency(p.pending, t.currency)} · {t.meta.plan.paid}/
                  {t.meta.plan.n} pagadas · Costo financiero total {formatCurrency(p.cost,t.currency)}
                </p>
                {p.rows
                  .filter((r) => !r.paid && r.date < until.toISOString().slice(0, 10))
                  .map((r) => (
                    <p key={r.number}>
                      {r.closing&&'Cierre '+r.closing+' · '}Vence {r.date} · Cuota {r.number} · {formatCurrency(r.amount, t.currency)}
                    </p>
                  ))}
              </div>
            );
          })}
        </>
      )}
    </details>
  );
}
