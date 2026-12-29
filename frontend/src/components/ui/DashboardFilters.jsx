import {useDaily,today} from '../layout/daily';
import PeriodButtons from './PeriodButtons';
import AccountMultiSelect from './AccountMultiSelect';
import CategoryMultiSelect from './CategoryMultiSelect';
import useYears from '../../hooks/useYears';
import { useState, useEffect } from 'react';
import api from '../../services/api';

const currentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
};
const currentYear = () => String(new Date().getFullYear());

export default function DashboardFilters({ filters, onChange, showAccountFilter = false }) {
  const yearOptions = useYears();
  const {prefs,save}=useDaily();
  const date=today(),monday=new Date(date+'T12:00:00Z');
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  const quick=from=>onChange({...filters,month:undefined,year:undefined,dateFrom:from,dateTo:date});
  const saved=prefs.filters||[];
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts]     = useState([]);
  const [sharedAccounts, setShared] = useState([]);
  const [open, setOpen]             = useState(false);
  const mode = filters.year ? 'year' : filters.month ? 'month' : 'range';

  useEffect(() => {
    api.get('/categories').then(r => setCategories(r.data)).catch(() => {});
    if (showAccountFilter) {
      api.get('/accounts').then(r => setAccounts(r.data)).catch(() => {});
      api.get('/shared-accounts').then(r => setShared(r.data)).catch(() => {});
    }
  }, [showAccountFilter]);

  const set = (key, val) => onChange({ ...filters, [key]: val });

  const setMonthFilter = (m) => {
    onChange({ ...filters, month: m, year: undefined, dateFrom: undefined, dateTo: undefined });
  };
  const setYearFilter = (y) => {
    onChange({ ...filters, year: y, month: undefined, dateFrom: undefined, dateTo: undefined });
  };
  const setRangeFilter = (key, val) => {
    onChange({ ...filters, [key]: val, month: undefined, year: undefined });
  };

  // Al cambiar de tab a 'year', aplicar filtro anual de inmediato
  const handleModeChange = (v) => {
    if (v === 'year') {
      const y = filters.year || currentYear();
      onChange({ ...filters, year: y, month: undefined, dateFrom: undefined, dateTo: undefined });
    } else if (v === 'month') {
      const m = filters.month || currentMonth();
      onChange({ ...filters, month: m, year: undefined, dateFrom: undefined, dateTo: undefined });
    } else if (v === 'range') {
      onChange({ ...filters, month: undefined, year: undefined });
    }
  };

  const clearFilters = () => {
    onChange({ month: currentMonth() });
    setOpen(false);
  };

  const activeCount = Object.values(filters).filter(Boolean).length;

  const monthOptions = [];
  const now = new Date();
  for (let i = 0; i < Math.max(24,(now.getFullYear()-Number(yearOptions.at(-1))+1)*12); i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const val = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    const label = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
    monthOptions.push({ val, label });
  }


  return (
    <div className="dashboard-filter-panel space-y-2">
      <div className="flex flex-wrap gap-2 text-xs">
        <button className="btn-secondary" onClick={()=>quick(date)}>Hoy</button>
        <button className="btn-secondary" onClick={()=>quick(monday.toISOString().slice(0,10))}>Esta semana</button>
        <button className="btn-secondary" onClick={()=>setMonthFilter(date.slice(0,7))}>Este mes</button>
        <button className="btn-secondary" onClick={()=>{const name=prompt('Nombre del filtro en este dispositivo')?.trim();if(name)save({filters:[...saved.filter(f=>f.name!==name),{name,filters}]})}}>Guardar filtro</button>
        {saved.map(f=><span className="inline-flex" key={f.name}><button className="btn-secondary" onClick={()=>onChange(f.filters)}>{f.name}</button><button className="px-2" aria-label={'Quitar '+f.name} onClick={()=>save({filters:saved.filter(x=>x!==f)})}>×</button></span>)}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <PeriodButtons value={mode} onChange={handleModeChange} />

        {mode === 'month' && (
          <select className="input max-w-xs text-xs py-2"
            value={filters.month || currentMonth()}
            onChange={e => setMonthFilter(e.target.value)}>
            {monthOptions.map(o => <option key={o.val} value={o.val}>{o.label}</option>)}
          </select>
        )}

        {mode === 'year' && (
          <select className="input w-28 text-xs py-2"
            value={filters.year || currentYear()}
            onChange={e => setYearFilter(e.target.value)}>
            {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        )}

        {mode === 'range' && (
          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2 items-center w-full sm:w-auto">
            <input type="date" className="input text-xs py-2 w-full sm:w-36"
              value={filters.dateFrom || ''}
              onChange={e => setRangeFilter('dateFrom', e.target.value)} />
            <span className="hidden" aria-hidden="true">—</span>
            <input type="date" className="input text-xs py-2 w-full sm:w-36"
              value={filters.dateTo || ''}
              onChange={e => setRangeFilter('dateTo', e.target.value)} />
          </div>
        )}

        <button onClick={() => setOpen(o => !o)}
          className={`btn-secondary text-xs py-2 px-3 ${open ? 'border-accent/40 text-accent-light' : ''}`}>
           {open ? 'Ocultar' : 'Más filtros'} {activeCount > 1 ? `(${activeCount})` : ''}
        </button>
        {activeCount > 0 && (
          <button onClick={clearFilters} className="text-xs text-[var(--subtle)] hover:text-[var(--text2)] transition-colors">
            ✕ Limpiar
          </button>
        )}
      </div>

      {open && (
        <div className="card p-4 border-accent/20 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <div>
            <label className="label">Tipo</label>
            <select className="input text-xs" value={filters.type||''} onChange={e => set('type', e.target.value)}>
              <option value="">Todos</option>
              <option value="INCOME">Ingresos</option>
              <option value="EXPENSE">Gastos</option>
            </select>
          </div>
          <div>
            <label className="label">Categoría</label>
            <CategoryMultiSelect categories={categories} selected={filters.categoryIds?.split(',')||[]} onChange={ids=>set('categoryIds',ids.join(','))}/>
          </div>
          <div>
            <label className="label">Moneda</label>
            <select className="input text-xs" value={filters.currency||''} onChange={e => set('currency', e.target.value)}>
              <option value="">Todas</option>
              <option value="ARS">ARS $</option>
              <option value="USD">USD $</option>
            </select>
          </div>
          <div><label className="label">Medio de pago</label><select className="input text-xs" value={filters.paymentType||''} onChange={e=>set('paymentType',e.target.value)}>
            <option value="">Todos</option>{['EFECTIVO','DEBITO','CREDITO','TRANSFERENCIA'].map(v=><option key={v}>{v}</option>)}</select></div>
          {showAccountFilter && (
            <div>
              <label className="label">Cuenta</label>
              <AccountMultiSelect accounts={[...accounts,...sharedAccounts.map(a=>({...a,name:a.name+' · Compartida'}))]} selected={filters.accountIds?.split(',')||[]} onChange={ids=>set('accountIds',ids.join(','))}/>
            </div>
          )}
          <div>
            <label className="label">Monto mín.</label>
            <input type="number" className="input text-xs" placeholder="0" value={filters.amountMin||''} onChange={e => set('amountMin', e.target.value)} />
          </div>
          <div>
            <label className="label">Monto máx.</label>
            <input type="number" className="input text-xs" placeholder="∞" value={filters.amountMax||''} onChange={e => set('amountMax', e.target.value)} />
          </div>
        </div>
      )}
    </div>
  );
}
