import { Link } from 'react-router-dom';
import { useDaily } from '../layout/daily';
import { formatCurrency, formatDate } from '../../utils/format';

export default function DailySummary() {
  const { daily, prefs } = useDaily();
  if (!daily || (prefs.noDues && prefs.noGoals)) return null;
  return (
    <div className="daily-split">
      {!prefs.noDues && (
        <section className="card p-4">
          <Link to="/planning?tab=dues" className="font-semibold">
            Cuotas pendientes →
          </Link>
          {daily.dues.slice(0, 3).map((d) => (
            <div key={d.id + d.number} className="daily-line">
              <span>
                {d.name} · Cuota {d.number}
                <br />
                <small className={d.date < daily.today ? 'text-expense' : ''}>
                  {d.date < daily.today ? 'Vencida · ' : ''}
                  {formatDate(d.date)}
                </small>
              </span>
              <strong>{formatCurrency(d.amount, d.currency)}</strong>
            </div>
          ))}
          {!daily.dues.length && <p className="text-sm text-muted mt-2">Sin cuotas pendientes.</p>}
        </section>
      )}
      {!prefs.noGoals && (
        <section className="card p-4">
          <Link to="/planning?tab=goals" className="font-semibold">
            Metas de ahorro →
          </Link>
          {daily.goals.slice(0, 3).map((g) => (
            <div className="mt-3 text-sm" key={g.id}>
              <strong>{g.name}</strong>
              {g.saved == null ? (
                ' · Revisá la cuenta vinculada'
              ) : (
                <>
                  <p>
                    {formatCurrency(g.saved, g.currency)} de {formatCurrency(g.target, g.currency)}
                  </p>
                  <progress
                    className="w-full"
                    aria-label={g.name}
                    value={Math.min(+g.saved, +g.target)}
                    max={g.target}
                  />
                </>
              )}
            </div>
          ))}
          {!daily.goals.length && (
            <p className="text-sm text-muted mt-2">Creá una meta para seguir tu avance.</p>
          )}
        </section>
      )}
    </div>
  );
}
