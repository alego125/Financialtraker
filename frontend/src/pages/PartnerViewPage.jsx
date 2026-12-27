import LoadingIndicator from '../components/ui/LoadingIndicator';
import TransactionLedger from '../components/ui/TransactionLedger';
import Icon from '../components/ui/Icon';
import {formatRate} from '../utils/format';
import useRequestScope from '../hooks/useRequestScope';
import { isCanceled } from '../utils/requestScope';
import { getCompleteResponse } from '../utils/pagination';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api';
import { formatCurrency } from '../utils/format';
import KpiCard from '../components/ui/KpiCard';
import { MonthlyLineChart, CategoryBarChart, ExpensePieChart, StackedBarChart } from '../components/charts/Charts';

const INFINITE_LIMIT = 20;

const fmtARS = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(v||0);
const fmtUSD = v => new Intl.NumberFormat('es-AR',{style:'currency',currency:'USD'}).format(v||0);
const currentMonth = () => { const d = new Date(); return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`; };
const fmtMonthLabel = (val) => { const [y,m] = val.split('-'); return new Date(parseInt(y),parseInt(m)-1,1).toLocaleDateString('es-AR',{month:'long',year:'numeric'}); };

export default function PartnerViewPage() {
  const { partnerId } = useParams();
  const [dashData, setDashData]           = useState(null);
  const [transactions, setTxs]            = useState([]);
  const [txPage, setTxPage]               = useState(1);
  const [hasMore, setHasMore]             = useState(true);
  const [loadingMore, setLoadingMore]     = useState(false);
  const [partnerAccounts, setPartnerAcc]  = useState([]);
  const [loading, setLoading]             = useState(true);
  const [txLoading, setTxLoading]         = useState(false);
  const [error, setError]                 = useState('');
  const requestScope = useRequestScope();
  const requestRef = useRef(null);
  const loaderRef = useRef(null);

  // Filter state
  const [filterMode, setFilterMode]   = useState('month');
  const [filters, setFilters]         = useState({ month: currentMonth() });
  const [showMore, setShowMore]       = useState(false);
  const [availMonths, setAvailMonths] = useState([]);
  const [availYears, setAvailYears]   = useState([]);
  const [categories, setCategories]   = useState([]);

  // Cargar meses/años/categorías disponibles
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    getCompleteResponse(api, `/partnerships/partner/${partnerId}/transactions?page=1&limit=500`, { signal: controller.signal })
      .then(r => {
        if (!active) return;
        const txs = r.data.data || [];
        const months = new Set(), years = new Set();
        const cats = new Map();
        txs.forEach(tx => {
          const d = new Date(tx.date);
          const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`;
          months.add(key);
          years.add(String(d.getUTCFullYear()));
          if (tx.category) cats.set(tx.category.id, tx.category);
        });
        setAvailMonths([...months].sort((a,b)=>b.localeCompare(a)));
        setAvailYears([...years].sort((a,b)=>b.localeCompare(a)));
        setCategories([...cats.values()]);
      }).catch(err => { if (active && !isCanceled(err)) setError('No se pudieron cargar los filtros'); });
    return () => { active = false; controller.abort(); };
  }, [partnerId]);

  const buildFilterParams = useCallback((f) => {
    const params = new URLSearchParams();
    if (f.month)      params.set('month', f.month);
    else if (f.year)  params.set('year', f.year);
    else {
      if (f.dateFrom) params.set('dateFrom', f.dateFrom);
      if (f.dateTo)   params.set('dateTo', f.dateTo);
    }
    if (f.type)       params.set('type', f.type);
    if (f.categoryId) params.set('categoryId', f.categoryId);
    if (f.currency)   params.set('currency', f.currency);
    return params;
  }, []);

  const buildTxParams = useCallback((page, f) => {
    const params = buildFilterParams(f);
    params.set('includeTransfers','false');params.set('page', page);
    params.set('limit', INFINITE_LIMIT);
    return params;
  }, [buildFilterParams]);

  const fetchTx = useCallback(async (page = 1, f = filters, request = requestRef.current) => {
    if (!request) return;
    if (page === 1) setTxLoading(true);
    try {
      const { data } = await api.get(`/partnerships/partner/${partnerId}/transactions?${buildTxParams(page, f)}`, { signal: request.signal });
      request.check();
      const incoming = data.data || [];
      setTxs(prev => page === 1 ? incoming : [...prev, ...incoming]);
      setHasMore(page < (data.pagination?.pages || 1));
      setTxPage(page);
    } catch (err) { if ((!request || request.current()) && !isCanceled(err)) setError(err.response?.data?.error || 'No se pudieron cargar los movimientos'); }
    finally { if (page === 1 && request.current()) setTxLoading(false); }
  }, [partnerId, filters, buildTxParams]);

  useEffect(() => {
    const request = requestScope.start();
    requestRef.current = request;
    setLoading(true); setDashData(null);setTxs([]);setError(''); setHasMore(false);
    Promise.all([
      api.get(`/partnerships/partner/${partnerId}/solo?${buildFilterParams(filters)}`, { signal: request.signal }),
      api.get(`/partnerships/partner/${partnerId}/accounts`, { signal: request.signal }),
      fetchTx(1, filters, request),
    ]).then(([dashRes, accRes]) => {
      request.check(); setDashData(dashRes.data); setPartnerAcc(accRes.data || []);
    }).catch(err => { if ((!request || request.current()) && !isCanceled(err)) setError(err.response?.data?.error || 'No se pudo cargar'); })
      .finally(() => { if (request.current()) setLoading(false); });
    return () => requestScope.cancel();
  }, [partnerId, filters]);

  // IntersectionObserver — scroll infinito
  useEffect(() => {
    if (!loaderRef.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMore && !loadingMore && !txLoading) {
        setLoadingMore(true);
        const request = requestRef.current;
        fetchTx(txPage + 1, filters, request).finally(() => { if (request?.current()) setLoadingMore(false); });
      }
    }, { threshold: 0.1 });
    observer.observe(loaderRef.current);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, txLoading, txPage, fetchTx]);

  const applyFilters = (newFilters) => { setFilters(newFilters); };
  const clearFilters = () => {
    setFilterMode('month'); setShowMore(false); setFilters({ month: currentMonth() });
  };

  const handleModeChange = (v) => {
    setFilterMode(v);
    if (v === 'month') {
      const m = filters.month || availMonths[0] || currentMonth();
      applyFilters({ month: m });
    } else if (v === 'year') {
      const y = filters.year || availYears[0] || String(new Date().getFullYear());
      applyFilters({ year: y });
    } else {
      applyFilters({ ...filters, month: undefined, year: undefined });
    }
  };

  const activeExtraFilters = ['type', 'categoryId', 'currency'].filter(key => filters[key]).length;

  if (loading) return <LoadingIndicator variant="page" label="Cargando finanzas…" />;
  if (error) return (
    <div className="partner-finances p-4 sm:p-8">
      <div className="card p-8 text-center max-w-sm mx-auto">
        <div className="mx-auto mb-3 grid size-11 place-items-center border border-[var(--text)] bg-surface3"><Icon name="key" /></div>
        <div className="text-[var(--text)] font-display font-bold mb-1">Sin acceso</div>
        <div className="text-[var(--muted)] text-sm mb-5">{error}</div>
        <Link to="/partnerships" className="btn-primary gap-2 text-sm"><Icon name="users" size={17} /> Ver vínculos</Link>
      </div>
    </div>
  );

  if (!dashData) return null;

  const partner   = dashData.partner || {};
  const kpis      = dashData.kpis    || { totalIncome:0, totalExpense:0, balance:0, savingsRate:0 };
  const chartsRaw = dashData.charts  || { monthly:[], categoryExpense:[], pie:[] };
  const charts = {
    ...chartsRaw,
    categoryExpense: (chartsRaw.categoryExpense||[]).map(c => ({
      ...c,
      value: c.value ?? c.amount ?? 0,
    })),
  };

  return (
    <div className="partner-finances min-w-0 max-w-full [overflow-wrap:anywhere] p-4 sm:p-6 lg:p-8 space-y-6">

      {/* Header */}
      <header className="flex items-end justify-between gap-3 flex-wrap border-b border-[var(--text)] pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-2 text-xs flex-wrap">
            <Link to="/" className="inline-flex min-h-11 items-center gap-1 text-[var(--muted)] hover:underline"><Icon name="left" size={15} /> Dashboard</Link>
            <span aria-hidden="true" className="text-[var(--subtle)]">/</span>
            <span className="font-semibold text-[var(--text)]">Solo sus finanzas</span>
          </div>
          <div className="flex items-center gap-3">
            <div aria-hidden="true" className="grid size-11 shrink-0 place-items-center border border-[var(--text)] bg-[var(--primary)] text-lg font-bold text-[var(--on-primary)]">
              {(partner.name||'?').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl sm:text-3xl font-display font-bold text-[var(--text)]">Finanzas de {partner.name}</h1>
              <p className="text-[var(--muted)] text-xs font-mono truncate">{partner.email}</p>
            </div>
          </div>
        </div>
        <span className="inline-flex min-h-9 items-center gap-2 border border-[var(--border2)] bg-surface2 px-3 text-xs font-semibold"><Icon name="eye" size={16} /> Solo lectura</span>
      </header>

      {/* Filtros globales */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="partner-period-switch" role="group" aria-label="Período">
            {[['month', 'Mes', 'calendar'], ['year', 'Año', 'layers'], ['range', 'Rango', 'transactions']].map(([value, label, icon]) => (
              <button key={value} type="button" aria-pressed={filterMode === value} onClick={() => handleModeChange(value)}>
                <Icon name={icon} size={16} /> {label}
              </button>
            ))}
          </div>

          {filterMode === 'month' && (
            <select className="input text-xs py-2 max-w-[200px]" aria-label="Mes" value={filters.month || currentMonth()}
              onChange={e => applyFilters({ month: e.target.value })}>
              {availMonths.length === 0 && <option value={currentMonth()}>{fmtMonthLabel(currentMonth())}</option>}
              {availMonths.map(m => <option key={m} value={m}>{fmtMonthLabel(m)}</option>)}
            </select>
          )}

          {filterMode === 'year' && (
            <select className="input text-xs py-2 w-24" aria-label="Año" value={filters.year || String(new Date().getFullYear())}
              onChange={e => applyFilters({ year: e.target.value })}>
              {availYears.length === 0 && <option value={String(new Date().getFullYear())}>{new Date().getFullYear()}</option>}
              {availYears.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}

          {filterMode === 'range' && (
            <div className="grid w-full min-w-0 gap-2 min-[400px]:grid-cols-2 sm:w-auto">
              <input type="date" className="input min-w-0 text-xs py-2 sm:w-36" aria-label="Fecha desde" value={filters.dateFrom||''}
                onChange={e => applyFilters({...filters, dateFrom:e.target.value, month:undefined, year:undefined})} />
              <input type="date" className="input min-w-0 text-xs py-2 sm:w-36" aria-label="Fecha hasta" value={filters.dateTo||''}
                onChange={e => applyFilters({...filters, dateTo:e.target.value, month:undefined, year:undefined})} />
            </div>
          )}

          <button type="button" aria-expanded={showMore} onClick={() => setShowMore(o => !o)} className="btn-secondary gap-2 text-xs py-2 px-3">
            <Icon name="filter" size={16} /> {showMore ? 'Ocultar filtros' : 'Más filtros'}{activeExtraFilters > 0 ? ` (${activeExtraFilters})` : ''}
          </button>
          <button type="button" onClick={clearFilters} className="btn-secondary gap-2 text-xs py-2 px-3"><Icon name="close" size={16} /> Limpiar</button>
        </div>

        {showMore && (
          <div className="card p-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Tipo</label>
              <select className="input text-xs" aria-label="Tipo" value={filters.type||''}
                onChange={e => applyFilters({...filters, type: e.target.value||undefined})}>
                <option value="">Todos</option>
                <option value="INCOME">Ingresos</option>
                <option value="EXPENSE">Gastos</option>
              </select>
            </div>
            <div>
              <label className="label">Categoría</label>
              <select className="input text-xs" aria-label="Categoría" value={filters.categoryId||''}
                onChange={e => applyFilters({...filters, categoryId: e.target.value||undefined})}>
                <option value="">Todas</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Moneda</label>
              <select className="input text-xs" aria-label="Moneda" value={filters.currency||''}
                onChange={e => applyFilters({...filters, currency: e.target.value||undefined})}>
                <option value="">Todas</option>
                <option value="ARS">$ ARS</option>
                <option value="USD">U$D USD</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Ingresos ARS" sub={formatCurrency(kpis.totalIncomeUSD, 'USD')} value={formatCurrency(kpis.totalIncome)} color="income" icon="trend" />
        <KpiCard label="Gastos ARS" sub={formatCurrency(kpis.totalExpenseUSD, 'USD')} value={formatCurrency(kpis.totalExpense)} color="expense" icon="chart" />
        <KpiCard label="Balance ARS" sub={formatCurrency(kpis.balanceUSD, 'USD')} value={formatCurrency(kpis.balance)}      color={kpis.balance>=0?'income':'expense'} icon="" />
        <KpiCard label="Tasa Ahorro ARS" sub={`USD: ${formatRate(kpis.savingsRateUSD)}`} value={`${formatRate(kpis.savingsRate)}`}            color="accent"  icon="" />
      </div>

      {/* Cuentas del partner */}
      {partnerAccounts.length > 0 && (
        <div>
          <h2 className="mb-3 flex items-center gap-2 text-base text-[var(--text)]"><Icon name="wallet" size={18} /> Cuentas de {partner.name}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {partnerAccounts.map(a => (
              <div key={a.id} className="card p-4 border-[var(--border)]">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="grid size-9 shrink-0 place-items-center border border-[var(--border2)] bg-surface3 text-[var(--text)]">
                      <Icon name={a.accountType === 'INVESTMENT' ? 'trend' : 'wallet'} size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-display font-semibold text-[var(--text)] truncate">{a.name}</div>
                      {a.accountType && a.accountType !== 'REGULAR' && (
                        <div className="text-xs text-[var(--subtle)]">{a.accountType === 'INVESTMENT' ? 'Inversión' : 'Crédito'}</div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--muted)] text-xs">ARS</span>
                    <span className={`font-mono font-bold text-sm ${(a.currentBalance||0)>=0?'text-income':'text-expense'}`}>{fmtARS(a.currentBalance)}</span>
                  </div>
                  {(a.currentBalanceUSD||0) !== 0 && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--muted)] text-xs">USD</span>
                      <span className={`font-mono font-bold text-sm ${(a.currentBalanceUSD||0)>=0?'text-accent-light':'text-expense'}`}>{fmtUSD(a.currentBalanceUSD)}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="section-summary mt-3 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">Total ARS</span>
              <span className="font-mono font-bold text-sm">{fmtARS(partnerAccounts.reduce((s,a)=>s+(a.currentBalance||0),0))}</span>
            </div>
          </div>
        </div>
      )}

      {/* Charts */}
      {charts.monthly?.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card min-w-0 p-4 sm:p-5"><h2 className="mb-4 flex items-center gap-2 text-sm"><Icon name="trend" size={17} /> Evolución mensual</h2><MonthlyLineChart data={charts.monthly} /></div>
          <div className="card min-w-0 p-4 sm:p-5"><h2 className="mb-4 flex items-center gap-2 text-sm"><Icon name="chart" size={17} /> Apilado</h2><StackedBarChart data={charts.monthly} /></div>
        </div>
      )}
      {charts.categoryExpense?.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card min-w-0 p-4 sm:p-5"><h2 className="mb-4 flex items-center gap-2 text-sm"><Icon name="category" size={17} /> Por categoría</h2><CategoryBarChart data={charts.categoryExpense} /></div>
          <div className="card min-w-0 p-4 sm:p-5"><h2 className="mb-4 flex items-center gap-2 text-sm"><Icon name="layers" size={17} /> Distribución</h2><ExpensePieChart data={charts.pie} /></div>
        </div>
      )}

      {/* Transacciones con scroll infinito */}
      <div>
        {txLoading && transactions.length === 0 ? (
          <LoadingIndicator label="Cargando movimientos…" />
        ) : (
          <TransactionLedger title={`Transacciones de ${partner.name}`} data={transactions}
            emptyMessage="Sin transacciones para el período seleccionado" />
        )}

        {/* Sentinel scroll infinito — fuera del card */}
        <div ref={loaderRef} className="py-4 text-center text-xs text-[var(--subtle)]">
          {loadingMore && <LoadingIndicator variant="inline" label="Cargando más movimientos…" />}
          {!hasMore && transactions.length > 0 && 'No hay más transacciones'}
        </div>
      </div>
    </div>
  );
}
