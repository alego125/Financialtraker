import { useState, useEffect } from 'react';
import api from '../../services/api';
import { formatCurrency } from '../../utils/format';
export default function Classification({ form, set }) {
  const [{ names, expenses }, options] = useState({ names: {}, expenses: [] });
  const [error, report] = useState('');
  useEffect(() => {
    const c = new AbortController();
    api
      .get('/transactions/quality/options', { signal: c.signal })
      .then((r) => options(r.data))
      .catch(() => {
        if (!c.signal.aborted) report('No se pudieron cargar los conceptos');
      });
    return () => c.abort();
  }, []);
  const m = form.meta || {},
    patch = (v) => set('meta', { ...m, ...v }),
    parts = m.parts || [];
  const choices = (label, items, value, change) => (
    <label className="block">
      {label}
      <select className="input" value={value || ''} onChange={(e) => change(e.target.value)}>
        <option value="">Sin clasificar</option>
        {items.map((i) => (
          <option key={i}>{i}</option>
        ))}
      </select>
    </label>
  );
  const concept = (p, change) => (
    <div className="grid gap-2 sm:grid-cols-2">
      {choices('Concepto', names[form.type] || [], p.classification, (classification) =>
        change({ classification }),
      )}
      {choices('Frecuencia', ['Recurrente', 'Ocasional', 'Extraordinaria'], p.frequency, (frequency) =>
        change({ frequency }),
      )}
    </div>
  );
  return (
    <div className="space-y-2 text-sm">
      {error}
      {form.isReimbursement && (
        <label>
          Gasto original
          <select
            className="input"
            value={form.originalId || ''}
            onChange={(e) => set('originalId', e.target.value)}
          >
            <option value="">Pendiente de vinculación</option>
            {expenses
              .filter((t) => t.currency === form.currency)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.date.slice(0, 10)} · {t.comment || t.category.name} ·{' '}
                  {formatCurrency(t.amount, t.currency)}
                </option>
              ))}
          </select>
        </label>
      )}
      <details open={!!m.plan || parts.length > 0}>
        <summary className="cursor-pointer">Clasificación, cotización y cuotas</summary>
        {!form.isReimbursement && (
          <>
            {!parts.length && concept(m, patch)}
            {parts.map((p, i) => {
              const change = (v) => patch({ parts: parts.map((x, j) => (j === i ? { ...x, ...v } : x)) });
              return (
                <div className="my-2" key={i}>
                  {concept(p, change)}
                  <input
                    required
                    className="input"
                    placeholder="Importe parcial"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={p.amount}
                    onChange={(e) => change({ amount: e.target.value })}
                  />
                  <button type="button" onClick={() => patch({ parts: parts.filter((_, j) => j !== i) })}>
                    Quitar concepto
                  </button>
                </div>
              );
            })}
            <button
              className="btn-secondary my-2"
              type="button"
              onClick={() => patch({ parts: [...parts, { amount: '' }] })}
            >
              + Desglosar importe
            </button>
          </>
        )}
        {form.type === 'EXPENSE' &&
          choices('Comportamiento', ['Fijo', 'Variable'], m.behavior, (behavior) => patch({ behavior }))}
        <label>
          Subcategoría
          <input
            className="input"
            value={m.subcategory || ''}
            onChange={(e) => patch({ subcategory: e.target.value })}
          />
        </label>
        <label>
          Cotización efectiva (ARS por USD)
          <input
            className="input"
            type="number"
            min="0.000001"
            step="0.000001"
            value={m.rate || ''}
            onChange={(e) => patch({ rate: e.target.value })}
          />
        </label>
        {form.type === 'EXPENSE' && (
          <>
            <label>
              <input
                type="checkbox"
                checked={!!m.plan}
                onChange={(e) => patch({ plan: e.target.checked ? { n: 2, paid: 0, interest: 0 } : null })}
              />{' '}
              Compra en cuotas con tarjeta
            </label>
            {m.plan && (
              <>
                <p>
                  Ingresá arriba el importe total financiado, con intereses. Registrá el pago en Cuentas.
                  Marcar cuotas pagadas solo actualiza el calendario.
                </p>
                {Object.entries({
                  n: 'Cantidad de cuotas',
                  due: 'Primer vencimiento',
                  close: 'Primer cierre',
                  interest: 'Intereses incluidos',charges:'Otros costos financieros incluidos',
                  paid: 'Cuotas pagadas',
                }).map(([k, l]) => (
                  <label className="block" key={k}>
                    {l}
                    <input
                      className="input"
                      type={['due', 'close'].includes(k) ? 'date' : 'number'}
                      min={k === 'n' ? 1 : 0}
                      required={!['close','charges'].includes(k)}
                      step={['interest','charges'].includes(k) ? 0.01 : 1}
                      value={m.plan[k] ?? ''}
                      onChange={(e) => patch({ plan: { ...m.plan, [k]: e.target.value } })}
                    />
                  </label>
                ))}
              </>
            )}
          </>
        )}
      </details>
    </div>
  );
}
