import { reportingDay } from '../../utils/reporting';
import { useEffect, useState } from 'react';
import api from '../../services/api';
import Icon from './Icon';

export const currentMonth = (date = new Date()) => reportingDay(date).slice(0, 7);

const extraKeys = ['type','categoryId','currency','accountId','sharedAccountId','amountMin','amountMax','comment'];

export default function DashboardFilters({ filters, onChange, accounts }) {
  const [categories, setCategories] = useState([]);
  const [sharedAccounts, setShared] = useState([]);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const mode = filters.month ? 'month' : filters.year ? 'year' : 'range';
  const [year, month] = currentMonth().split('-').map(Number);
  const count = extraKeys.filter(key => filters[key]).length;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const config = { signal: controller.signal };
    setFailed(false);
    Promise.all([api.get('/categories', config), api.get('/shared-accounts', config)])
      .then(([personal, shared]) => {
        if (!controller.signal.aborted) { setCategories(personal.data); setShared(shared.data); }
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open]);

  const set = key => event => onChange({ ...filters, [key]: event.target.value });
  const switchMode = value => {
    if (value === mode) return;
    const next = { ...filters, month: undefined, year: undefined, dateFrom: undefined, dateTo: undefined };
    if (value === 'month') next.month = currentMonth();
    if (value === 'year') next.year = String(year);
    if (value === 'range') {
      next.dateFrom = filters.year ? filters.year + '-01-01' : filters.month + '-01';
      const end = new Date(next.dateFrom + 'T00:00:00Z');
      end.setUTCMonth(filters.year ? 12 : end.getUTCMonth() + 1, 0);
      next.dateTo = end.toISOString().slice(0,10);
    }
    onChange(next);
  };

  return <div className="dashboard-filter-panel space-y-3">
    <div className="flex gap-2 flex-wrap items-center">
      <div className="period-tabs">
        {[['month','Mes'],['year','Año'],['range','Rango']].map(([value,label]) =>
          <button type="button" key={value} onClick={() => switchMode(value)} aria-pressed={mode === value}>{label}</button>)}
      </div>
      {mode === 'month' && <select className="input" aria-label="Mes" value={filters.month} onChange={set('month')}>
        {Array.from({ length: 36 }, (_, i) => {
          const date = new Date(Date.UTC(year, month - 1 - i, 1, 12));
          return <option key={i} value={currentMonth(date)}>{date.toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</option>;
        })}
      </select>}
      {mode === 'year' && <select className="input" aria-label="Año" value={filters.year} onChange={set('year')}>
        {Array.from({ length: Math.max(6, year - 2022) }, (_, i) => <option key={i}>{year - i}</option>)}
      </select>}
      {mode === 'range' && <div className="filter-dates">
        <input aria-label="Desde" type="date" className="input" value={filters.dateFrom || ''} onChange={set('dateFrom')} />
        <input aria-label="Hasta" type="date" className="input" value={filters.dateTo || ''} onChange={set('dateTo')} />
      </div>}
      <button type="button" className="btn-secondary" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <Icon name="filter" size={16} />Filtros{count ? ` (${count})` : ''}
      </button>
      {(count > 0 || filters.month !== currentMonth()) &&
        <button className="text-accent-light text-sm" onClick={() => { onChange({ month: currentMonth() }); setOpen(false); }}>Limpiar</button>}
    </div>
    {open && <div className="card p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      {failed && <p role="alert" className="col-span-full">No se pudieron cargar las opciones. Cerrá y volvé a abrir los filtros.</p>}
      <label>Tipo<select className="input" value={filters.type || ''} onChange={set('type')}>
        <option value="">Todos</option><option value="INCOME">Ingresos</option><option value="EXPENSE">Gastos</option>
      </select></label>
      <label>Categoría<select className="input" value={filters.categoryId || ''} onChange={set('categoryId')}>
        <option value="">Todas</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label>Moneda<select className="input" value={filters.currency || ''} onChange={set('currency')}>
        <option value="">Todas</option><option>ARS</option><option>USD</option>
      </select></label>
      <label>Cuenta<select className="input" value={filters.accountId ? 'personal::' + filters.accountId : filters.sharedAccountId ? 'shared::' + filters.sharedAccountId : ''}
        onChange={event => {
          const [kind, id] = event.target.value.split('::');
          onChange({ ...filters, accountId: kind === 'personal' ? id : undefined, sharedAccountId: kind === 'shared' ? id : undefined });
        }}>
        <option value="">Todas</option>
        <optgroup label="Personales">{accounts.map(a => <option key={a.id} value={'personal::' + a.id}>{a.name}</option>)}</optgroup>
        <optgroup label="Compartidas">{sharedAccounts.map(a => <option key={a.id} value={'shared::' + a.id}>{a.name}</option>)}</optgroup>
      </select></label>
      <label>Monto mín.<input className="input" type="number" min="0" step=".01" value={filters.amountMin || ''} onChange={set('amountMin')} /></label>
      <label>Monto máx.<input className="input" type="number" min="0" step=".01" value={filters.amountMax || ''} onChange={set('amountMax')} /></label>
      <label className="sm:col-span-2">Comentario<input className="input" type="search" placeholder="Buscar movimientos" value={filters.comment || ''} onChange={set('comment')} /></label>
    </div>}
  </div>;
}
