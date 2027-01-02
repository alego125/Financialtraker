import { budgetAlerts } from '../utils/budgets';
import { formatCurrency, formatMonth } from '../utils/format';

export default function BudgetAlerts({ month, items, period }) {
  const active = items.filter(item => item.category);
  const alerts = period?.charts ? budgetAlerts(active) : [];
  const missing = active.filter(item => item.spent === null);
  let notice = '';
  if (!active.length) notice = 'No hay presupuestos activos para este mes.';
  else if (period?.error) notice = 'No se pudieron consultar los gastos del mes.';
  else if (!period?.charts) notice = 'Consultando gastos…';
  else if (!alerts.length && !missing.length) notice = 'Todas las categorías están por debajo del 80 %.';

  return <section className="card overview-panel space-y-3" aria-labelledby="budget-alerts">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="budget-alerts" className="font-semibold">Alertas de presupuesto</h2>
      <span className="text-muted text-sm">{formatMonth(month)}</span>
    </div>
    <div aria-live="polite" className="space-y-2">
      {notice && <p className="text-muted text-sm">{notice}</p>}
      {alerts.length > 0 && <ul className="space-y-2">
        {alerts.map(({ categoryId, name, remaining, percent }) => (
          <li key={categoryId} className="budget-alert" data-level={remaining > 0 ? 'near' : 'limit'}>
            <div>
              <strong>{name}</strong>
              <p>{remaining < 0 ? 'Exceso de ' + formatCurrency(-remaining)
                : remaining === 0 ? 'Límite alcanzado' : 'Cerca del límite · Quedan ' + formatCurrency(remaining)}</p>
            </div>
            <strong>{percent.toLocaleString('es-AR', { maximumFractionDigits: 2 })} %</strong>
          </li>
        ))}
      </ul>}
      {period?.charts && missing.length > 0 && <p className="text-sm text-muted">
        Ingresá la cotización del dólar para evaluar {missing.map(item => item.name).join(', ')}.
      </p>}
    </div>
  </section>;
}
